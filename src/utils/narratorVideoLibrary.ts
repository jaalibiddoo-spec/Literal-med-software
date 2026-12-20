import * as Mp4Muxer from 'mp4-muxer';
import oromoMalePortrait from '../assets/images/oromo_narrator_male_1797688921561.jpg';
import oromoFemalePortrait from '../assets/images/oromo_narrator_female_1797688921194.jpg';
import type {
  ExportSettings,
  GeminiVoiceName,
  NarratorPersonaId,
  NarratorVideoMeta,
  SupportedLanguage,
} from '../types/studio';
import {
  formatAudioClock,
  renderGeminiTtsAudio,
  renderOfflineFormantAudio,
  streamRenderedAudioFloat32Chunks,
  type RenderedAudioResult,
  type SegmentTiming,
} from './audioEngine';
import { createProjectFromRawText } from './docxParser';
import { saveExportedFileToLocalStore } from './localArchive';
import { buildNativeOromoSpeechStyle, DEFAULT_OROMO_TONE_PRESET } from './oromoReaderProfile';
import {
  buildNativeSpeakerSpeechStyle,
  getDefaultNativeSpeaker,
  type NativeSpeakerProfile,
} from './nativeSpeakers';
import { generateSrtSubtitles, generateVttSubtitles } from './videoEngine';

const DB_NAME = 'qubee_fidel_narrator_videos_db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

export interface NarratorPersonaConfig {
  id: NarratorPersonaId;
  name: string;
  studioLabel: string;
  description: string;
  portraitUrl: string;
  defaultVoice: GeminiVoiceName;
  accentHex: string;
}

export const NARRATOR_PERSONAS: Record<NarratorPersonaId, NarratorPersonaConfig> = {
  'male-odaa': {
    id: 'male-odaa',
    name: 'Boonaa',
    studioLabel: 'Odaa Studio · Afaan Oromoo Narrator',
    description: 'Warm, resonant male narrator suited for epics, philosophy, and deep storytelling.',
    portraitUrl: oromoMalePortrait,
    defaultVoice: 'Charon',
    accentHex: '#2dd4bf',
  },
  'female-birraa': {
    id: 'female-birraa',
    name: 'Caaltuu',
    studioLabel: 'Birraa Studio · Afaan Oromoo Narrator',
    description: 'Clear, expressive female narrator ideal for personal development and literary prose.',
    portraitUrl: oromoFemalePortrait,
    defaultVoice: 'Kore',
    accentHex: '#fbbf24',
  },
};

export const DEFAULT_OROMO_NARRATOR_TITLE = 'Baga Nagaan Gara Qubee & Fidel Studio Dhuftan';

export const DEFAULT_OROMO_NARRATOR_SCRIPT = [
  'Baga nagaan gara Qubee fi Fidel Studio dhuftan. Kun sagalee seenaa, beekumsa gadi fagoo, fi kalaqa barreeffama Afaan Oromooti.',
  'Beekumsi qulqulluun yeroo akka gaariitti qindaa’u, sammuu namaa bal’isa; egeree hawaasaatis ni ijaara. Kitaabni gaariin akka ifa barii, karaa dukkana keessaa nu agarsiisa.',
  'Har’as seenaa ajaa’ibsiisaa dubbifachuuf, yaada haarawa qorachuuf, fi aadaa keenya bifa ammayyaatiin qooddachuuf qophiidha. Mee jalqabnee haa dhaggeeffannu.',
].join('\n\n');

interface StoredNarratorVideoRow {
  meta: NarratorVideoMeta;
  videoBlob: Blob;
}

function openNarratorDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'meta.id' });
        store.createIndex('updatedAt', 'meta.updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open narrator video library.'));
  });
}

export function ensureSafeVideoFileName(fileName: string | undefined, mimeType?: string): string {
  const ext = (mimeType || '').toLowerCase().includes('webm') ? 'webm' : 'mp4';
  const raw = (fileName || '').trim();
  if (!raw) return `afaan-oromoo-narrator.${ext}`;
  const cleaned = raw.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').trim();
  if (/\.(mp4|webm)$/i.test(cleaned)) return cleaned;
  return `${cleaned}.${ext}`;
}

export async function saveNarratorVideoToLibrary(
  meta: NarratorVideoMeta,
  videoBlob: Blob
): Promise<NarratorVideoMeta> {
  if (!videoBlob || videoBlob.size === 0) {
    throw new Error('Rendered narrator video file is empty.');
  }
  const db = await openNarratorDb();
  const safeMime = videoBlob.type || meta.mimeType || 'video/mp4';
  const safeFileName = ensureSafeVideoFileName(meta.fileName, safeMime);
  const typedBlob =
    videoBlob.type === safeMime ? videoBlob : new Blob([videoBlob], { type: safeMime });
  const savedMeta: NarratorVideoMeta = {
    ...meta,
    mimeType: safeMime,
    fileName: safeFileName,
    sizeBytes: typedBlob.size,
    hasLocalBlob: true,
    updatedAt: meta.updatedAt || new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      meta: savedMeta,
      videoBlob: typedBlob,
    } satisfies StoredNarratorVideoRow);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save narrator video.'));
  });
  db.close();
  return savedMeta;
}

export async function listNarratorVideosFromLibrary(): Promise<NarratorVideoMeta[]> {
  try {
    const db = await openNarratorDb();
    const rows = await new Promise<StoredNarratorVideoRow[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredNarratorVideoRow[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read narrator video library.'));
    });
    db.close();
    return rows
      .map((r) => {
        const raw = r.videoBlob as unknown;
        const hasBytes =
          (raw instanceof Blob && raw.size > 0) ||
          (raw instanceof ArrayBuffer && raw.byteLength > 0) ||
          (ArrayBuffer.isView(raw) && raw.byteLength > 0);
        return {
          ...r.meta,
          fileName: ensureSafeVideoFileName(r.meta.fileName, r.meta.mimeType),
          hasLocalBlob: hasBytes,
        };
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  } catch {
    return [];
  }
}

export async function getNarratorVideoBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openNarratorDb();
    const row = await new Promise<StoredNarratorVideoRow | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredNarratorVideoRow | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row?.videoBlob) return null;
    const raw = row.videoBlob as unknown;
    const safeMime = row.meta?.mimeType || 'video/mp4';
    if (raw instanceof Blob) {
      if (raw.size === 0) return null;
      return raw.type ? raw : new Blob([raw], { type: safeMime });
    }
    if (raw instanceof ArrayBuffer && raw.byteLength > 0) {
      return new Blob([raw], { type: safeMime });
    }
    if (ArrayBuffer.isView(raw) && raw.byteLength > 0) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
      return new Blob([copy], { type: safeMime });
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteNarratorVideoFromLibrary(id: string): Promise<void> {
  const db = await openNarratorDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete narrator video.'));
  });
  db.close();
}

function sanitizeFileSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'afaan-oromoo-narrator'
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load narrator studio portrait.'));
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  return lines;
}

function findActiveCaption(
  timings: SegmentTiming[],
  segments: Array<{ id: string; text: string }>,
  timeSec: number
): { segmentText: string; activeWordIdx: number; segmentWords: string[] } | null {
  for (let i = 0; i < timings.length; i++) {
    const t = timings[i];
    if (timeSec >= t.startSec - 0.15 && timeSec <= t.endSec + 0.35) {
      const seg = segments.find((s) => s.id === t.segmentId) ?? segments[i];
      const text = seg?.text?.trim() || '';
      const words = text.split(/\s+/).filter(Boolean);
      let activeWordIdx = -1;
      if (Array.isArray(t.wordTimings) && t.wordTimings.length > 0) {
        for (let w = 0; w < t.wordTimings.length; w++) {
          const wt = t.wordTimings[w];
          if (timeSec >= wt.startSec && timeSec <= wt.endSec + 0.08) {
            activeWordIdx = w;
            break;
          }
          if (timeSec > wt.endSec) activeWordIdx = w;
        }
      } else if (words.length > 0 && t.endSec > t.startSec) {
        const frac = Math.max(0, Math.min(0.999, (timeSec - t.startSec) / (t.endSec - t.startSec)));
        activeWordIdx = Math.floor(frac * words.length);
      }
      return { segmentText: text, activeWordIdx, segmentWords: words };
    }
  }
  return null;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4',
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

function computeEnergyEnvelope(
  floatChunks: Float32Array[],
  sampleRate: number,
  fps: number,
  durationSec: number
): Float32Array {
  const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
  const envelope = new Float32Array(totalFrames);
  const samplesPerFrame = Math.max(1, Math.floor(sampleRate / fps));
  let frameIdx = 0;
  let sampleCounter = 0;
  let sumSq = 0;
  let peak = 0.05;

  for (const chunk of floatChunks) {
    for (let i = 0; i < chunk.length; i++) {
      const v = chunk[i];
      sumSq += v * v;
      sampleCounter++;
      if (sampleCounter >= samplesPerFrame) {
        if (frameIdx < totalFrames) {
          const rms = Math.sqrt(sumSq / sampleCounter);
          envelope[frameIdx] = rms;
          if (rms > peak) peak = rms;
          frameIdx++;
        }
        sampleCounter = 0;
        sumSq = 0;
      }
    }
  }
  if (sampleCounter > 0 && frameIdx < totalFrames) {
    const rms = Math.sqrt(sumSq / sampleCounter);
    envelope[frameIdx] = rms;
    if (rms > peak) peak = rms;
  }

  for (let i = 0; i < totalFrames; i++) {
    envelope[i] = Math.min(1, envelope[i] / Math.max(0.08, peak * 0.9));
  }
  return envelope;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawNarratorStudioFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  portrait: HTMLImageElement;
  persona: NarratorPersonaConfig;
  title: string;
  timeSec: number;
  durationSec: number;
  energy: number;
  caption: ReturnType<typeof findActiveCaption>;
  isPortraitLayout: boolean;
}) {
  const {
    ctx,
    width,
    height,
    portrait,
    persona,
    title,
    timeSec,
    durationSec,
    energy,
    caption,
    isPortraitLayout,
  } = params;

  const progress = Math.max(0, Math.min(1, durationSec > 0 ? timeSec / durationSec : 0));

  // Base dark obsidian background
  ctx.fillStyle = '#071316';
  ctx.fillRect(0, 0, width, height);

  // Subtle Ken Burns motion on the studio portrait
  const zoom = 1.02 + Math.sin(timeSec * 0.32) * 0.02 + progress * 0.03;
  const panX = Math.sin(timeSec * 0.21) * (isPortraitLayout ? 10 : 18);
  const imgRatio = portrait.naturalWidth / Math.max(1, portrait.naturalHeight);
  const canvasRatio = width / height;
  let drawW = width * zoom;
  let drawH = drawW / imgRatio;
  if (drawH < height * zoom) {
    drawH = height * zoom;
    drawW = drawH * imgRatio;
  }
  // Slightly center face horizontally (and higher vertically for vertical 9:16)
  const drawX = (width - drawW) / 2 + panX;
  const drawY = isPortraitLayout
    ? (height - drawH) * 0.22
    : (height - drawH) * (canvasRatio > 1.2 ? 0.28 : 0.35);

  ctx.save();
  ctx.drawImage(portrait, drawX, drawY, drawW, drawH);
  ctx.restore();

  // Warm emerald-and-obsidian broadcast vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.38,
    Math.min(width, height) * 0.16,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  vignette.addColorStop(0, 'rgba(4, 18, 22, 0.04)');
  vignette.addColorStop(0.65, 'rgba(4, 16, 20, 0.42)');
  vignette.addColorStop(1, 'rgba(2, 9, 12, 0.86)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Bottom legibility gradient for subtitle card
  const bottomGrad = ctx.createLinearGradient(0, height * 0.54, 0, height);
  bottomGrad.addColorStop(0, 'rgba(3, 12, 16, 0)');
  bottomGrad.addColorStop(0.55, 'rgba(3, 12, 16, 0.62)');
  bottomGrad.addColorStop(1, 'rgba(2, 8, 12, 0.94)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, height * 0.54, width, height * 0.46);

  // Reactive speaking aura pulse behind upper frame edge
  const auraAlpha = 0.12 + energy * 0.28;
  const auraGrad = ctx.createRadialGradient(
    width * 0.5,
    height * (isPortraitLayout ? 0.32 : 0.36),
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * (isPortraitLayout ? 0.32 : 0.36),
    Math.min(width, height) * (0.36 + energy * 0.09)
  );
  auraGrad.addColorStop(0, persona.id === 'male-odaa' ? `rgba(45, 212, 191, ${auraAlpha})` : `rgba(251, 191, 36, ${auraAlpha})`);
  auraGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, width, height);

  // Top studio header bar
  const padX = isPortraitLayout ? 36 : 48;
  const topY = isPortraitLayout ? 38 : 30;
  ctx.save();
  drawRoundedRect(ctx, padX, topY, isPortraitLayout ? 300 : 320, 44, 22);
  ctx.fillStyle = 'rgba(4, 15, 19, 0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Live indicator dot pulsing with voice energy
  ctx.beginPath();
  ctx.arc(padX + 22, topY + 22, 5.5 + energy * 2.5, 0, Math.PI * 2);
  ctx.fillStyle = energy > 0.12 ? persona.accentHex : 'rgba(148, 163, 184, 0.7)';
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = `600 ${isPortraitLayout ? 18 : 17}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`${persona.name} · Afaan Oromoo`, padX + 40, topY + 22);

  // Right-side brand & timer badge
  const clockLabel = `${formatAudioClock(timeSec)} / ${formatAudioClock(durationSec)}`;
  ctx.font = `600 ${isPortraitLayout ? 16 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const clockW = ctx.measureText(clockLabel).width + 32;
  drawRoundedRect(ctx, width - padX - clockW, topY, clockW, 44, 22);
  ctx.fillStyle = 'rgba(4, 15, 19, 0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(clockLabel, width - padX - clockW + 16, topY + 22);
  ctx.restore();

  // Bottom translucent subtitle card + live waveform bars
  const cardW = width - padX * 2;
  const cardH = isPortraitLayout ? 290 : 176;
  const cardY = height - cardH - (isPortraitLayout ? 48 : 34);

  // Audio equalizer waveform just above subtitle card
  const barCount = isPortraitLayout ? 22 : 30;
  const barGap = isPortraitLayout ? 8 : 10;
  const barW = isPortraitLayout ? 8 : 9;
  const totalWaveW = barCount * barW + (barCount - 1) * barGap;
  const waveStartX = (width - totalWaveW) / 2;
  const waveBaseY = cardY - 22;

  for (let b = 0; b < barCount; b++) {
    const centerDist = Math.abs(b - (barCount - 1) / 2) / ((barCount - 1) / 2);
    const waveMod = Math.abs(Math.sin(timeSec * 8.5 + b * 0.55));
    const amp = Math.max(0.08, energy * (1 - centerDist * 0.52) * (0.45 + 0.55 * waveMod));
    const bh = 6 + amp * (isPortraitLayout ? 46 : 38);
    drawRoundedRect(ctx, waveStartX + b * (barW + barGap), waveBaseY - bh, barW, bh, barW / 2);
    ctx.fillStyle = b % 2 === 0 ? persona.accentHex : 'rgba(248, 250, 252, 0.85)';
    ctx.globalAlpha = 0.35 + amp * 0.65;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Subtitle card background
  ctx.save();
  drawRoundedRect(ctx, padX, cardY, cardW, cardH, 20);
  ctx.fillStyle = 'rgba(4, 15, 20, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle accent bar at top of subtitle card
  drawRoundedRect(ctx, padX + 24, cardY + 18, Math.max(36, (cardW - 48) * progress), 4, 2);
  ctx.fillStyle = persona.accentHex;
  ctx.fill();

  const innerX = padX + 32;
  const innerW = cardW - 64;
  ctx.textBaseline = 'top';

  if (caption && caption.segmentWords.length > 0) {
    // Show a rolling window around the active word so long paragraphs stay crisp
    const maxWordsWindow = isPortraitLayout ? 24 : 28;
    const activeIdx = Math.max(0, caption.activeWordIdx);
    const chunkStart =
      caption.segmentWords.length > maxWordsWindow
        ? Math.floor(activeIdx / maxWordsWindow) * maxWordsWindow
        : 0;
    const windowWords = caption.segmentWords.slice(chunkStart, chunkStart + maxWordsWindow);
    const localActiveIdx = activeIdx - chunkStart;

    const fontSize = isPortraitLayout ? 34 : 30;
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const lineHeight = fontSize * 1.42;

    // Word-by-word karaoke draw with wrapping
    const spaceW = ctx.measureText(' ').width;
    let cursorX = innerX;
    let cursorY = cardY + 42;
    const maxLines = isPortraitLayout ? 4 : 3;
    let lineCount = 1;

    for (let wi = 0; wi < windowWords.length; wi++) {
      const word = windowWords[wi];
      const wWidth = ctx.measureText(word).width;
      if (cursorX + wWidth > innerX + innerW && cursorX > innerX) {
        if (lineCount >= maxLines) break;
        cursorX = innerX;
        cursorY += lineHeight;
        lineCount++;
      }
      if (wi === localActiveIdx) {
        ctx.fillStyle = persona.accentHex;
      } else if (wi < localActiveIdx) {
        ctx.fillStyle = '#f8fafc';
      } else {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      }
      ctx.fillText(word, cursorX, cursorY);
      cursorX += wWidth + spaceW;
    }

    // Studio caption footer
    ctx.font = `500 15px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.fillText(persona.studioLabel, innerX, cardY + cardH - 32);
  } else {
    // Opening/title state
    ctx.font = `700 ${isPortraitLayout ? 36 : 32}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#f8fafc';
    const titleLines = wrapText(ctx, title, innerW, 2);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, innerX, cardY + 44 + i * (isPortraitLayout ? 48 : 42));
    });
    ctx.font = `500 16px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = persona.accentHex;
    ctx.fillText(
      `Qubee & Fidel Studio · ${persona.studioLabel}`,
      innerX,
      cardY + cardH - 34
    );
  }
  ctx.restore();

  // Opening title fade overlay (first 1.8s)
  if (timeSec < 1.8) {
    const fadeOut = Math.max(0, 1 - timeSec / 1.8);
    ctx.save();
    ctx.globalAlpha = fadeOut * 0.92;
    ctx.fillStyle = 'rgba(4, 15, 20, 0.86)';
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = fadeOut;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = persona.accentHex;
    ctx.font = `600 ${isPortraitLayout ? 20 : 18}px system-ui, -apple-system, sans-serif`;
    ctx.fillText('QUBEE & FIDEL STUDIO · AFAAN OROMOO', width / 2, height * 0.41);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${isPortraitLayout ? 48 : 46}px system-ui, -apple-system, sans-serif`;
    const introLines = wrapText(ctx, title, width - padX * 3, 3);
    const introStep = isPortraitLayout ? 60 : 58;
    const startY = height * 0.5 - ((introLines.length - 1) * introStep) / 2;
    introLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, startY + i * introStep);
    });

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = `500 ${isPortraitLayout ? 22 : 20}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(persona.studioLabel, width / 2, startY + introLines.length * introStep + 24);
    ctx.restore();
  }
}

export interface RenderNarratorVideoOptions {
  overrideId?: string;
  title: string;
  scriptText: string;
  personaId: NarratorPersonaId;
  voiceName: GeminiVoiceName;
  nativeSpeaker?: NativeSpeakerProfile;
  aspectRatio: '16:9' | '9:16';
  preferOfflineVoice?: boolean;
  language?: SupportedLanguage;
  sourceBookId?: string;
  sourceBookTitle?: string;
  chapterNumber?: number;
  baseSettings?: ExportSettings;
  onProgress?: (pct: number, label: string) => void;
  abortSignal?: AbortSignal;
}

export async function renderAndSaveOromoNarratorVideo(
  opts: RenderNarratorVideoOptions
): Promise<{ meta: NarratorVideoMeta; videoBlob: Blob }> {
  const {
    overrideId,
    title,
    scriptText,
    personaId,
    voiceName,
    nativeSpeaker,
    aspectRatio,
    preferOfflineVoice = false,
    language = 'om',
    sourceBookId,
    sourceBookTitle,
    chapterNumber,
    baseSettings,
    onProgress,
    abortSignal,
  } = opts;

  const cleanScript = scriptText.trim();
  if (!cleanScript) {
    throw new Error('Please enter Afaan Oromoo script text to narrate.');
  }
  const cleanTitle = title.trim() || DEFAULT_OROMO_NARRATOR_TITLE;
  const persona = NARRATOR_PERSONAS[personaId] ?? NARRATOR_PERSONAS['male-odaa'];
  const resolvedSpeaker = nativeSpeaker ?? getDefaultNativeSpeaker(language);

  const isPortraitLayout = aspectRatio === '9:16';
  const width = isPortraitLayout ? 720 : 1280;
  const height = isPortraitLayout ? 1280 : 720;

  const project = createProjectFromRawText(
    cleanTitle,
    cleanScript,
    language,
    baseSettings?.speechRate ?? 1.0
  );
  if (!project.segments.length) {
    throw new Error('Script does not contain readable sentences.');
  }

  const renderSettings: ExportSettings = {
    audioMode: preferOfflineVoice
      ? 'offline-formant'
      : language === 'om'
        ? 'afaan-oromoo-native'
        : 'gemini-tts',
    geminiVoiceName: nativeSpeaker?.voiceName || voiceName || persona.defaultVoice,
    geminiNarrationStyle: nativeSpeaker
      ? buildNativeSpeakerSpeechStyle(nativeSpeaker)
      : buildNativeOromoSpeechStyle(DEFAULT_OROMO_TONE_PRESET, resolvedSpeaker.stylePrompt),
    oromoTonePreset: DEFAULT_OROMO_TONE_PRESET,
    localServerUrl: baseSettings?.localServerUrl ?? 'http://localhost:5002/api/tts',
    speechRate: baseSettings?.speechRate ?? 1.0,
    speechPitch: baseSettings?.speechPitch ?? 1.0,
    pauseBetweenSegmentsMs: 450,
    videoTheme: 'obsidian-slate',
    videoResolution: isPortraitLayout ? '1080x1920' : '1280x720',
    showPhoneticsOnVideo: false,
    showWaveform: true,
    includeTitleCard: true,
    enableCharacterVoices: false,
  };

  onProgress?.(6, 'Loading studio narrator portrait...');
  const portrait = await loadImage(persona.portraitUrl);

  if (abortSignal?.aborted) {
    throw new DOMException('Narrator video aborted', 'AbortError');
  }

  onProgress?.(
    14,
    preferOfflineVoice
      ? 'Synthesizing offline Afaan Oromoo voice...'
      : `Generating ${persona.name} neural Afaan Oromoo voice...`
  );

  let audioResult: RenderedAudioResult;
  if (preferOfflineVoice) {
    audioResult = await renderOfflineFormantAudio(
      project.segments,
      renderSettings,
      (pct, lbl) => onProgress?.(14 + Math.round(pct * 0.36), lbl)
    );
  } else {
    try {
      audioResult = await renderGeminiTtsAudio(
        project.segments,
        renderSettings,
        (pct, lbl) => onProgress?.(14 + Math.round(pct * 0.36), lbl),
        abortSignal
      );
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      onProgress?.(44, 'Switching to built-in offline Afaan Oromoo voice...');
      audioResult = await renderOfflineFormantAudio(project.segments, renderSettings);
    }
  }

  if (abortSignal?.aborted) {
    throw new DOMException('Narrator video aborted', 'AbortError');
  }

  const durationSec = Math.max(2, audioResult.durationSec);
  const fps = 24;
  const sampleRate = 48000;

  onProgress?.(54, 'Analyzing narrator voice rhythm...');
  const pcmChunks: Float32Array[] = [];
  await streamRenderedAudioFloat32Chunks(audioResult, sampleRate, async (chunk) => {
    pcmChunks.push(chunk.slice());
  });
  const energyEnvelope = computeEnergyEnvelope(pcmChunks, sampleRate, fps, durationSec);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video canvas.');
  }

  // Generate poster thumbnail cleanly at ~2.5s (after intro fade)
  const posterTime = Math.min(durationSec * 0.35, 2.5);
  const posterFrameIdx = Math.min(
    energyEnvelope.length - 1,
    Math.floor(posterTime * fps)
  );
  drawNarratorStudioFrame({
    ctx,
    width,
    height,
    portrait,
    persona,
    title: cleanTitle,
    timeSec: posterTime,
    durationSec,
    energy: energyEnvelope[posterFrameIdx] ?? 0.35,
    caption: findActiveCaption(audioResult.segmentTimings, project.segments, posterTime),
    isPortraitLayout,
  });
  const posterDataUrl = canvas.toDataURL('image/jpeg', 0.82);

  let videoBlob: Blob | null = null;
  let mimeType = 'video/mp4';
  let ext = 'mp4';

  // Primary path: fast deterministic WebCodecs MP4 (mp4-muxer)
  const supportsWebCodecs =
    typeof window !== 'undefined' &&
    'VideoEncoder' in window &&
    'AudioEncoder' in window &&
    'VideoFrame' in window &&
    'AudioData' in window;

  if (supportsWebCodecs) {
    try {
      const videoConfig: VideoEncoderConfig = {
        codec: 'avc1.42001f',
        width,
        height,
        bitrate: isPortraitLayout ? 2_200_000 : 3_200_000,
        framerate: fps,
      };
      const audioConfig: AudioEncoderConfig = {
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: 1,
        bitrate: 128_000,
      };
      const [vSup, aSup] = await Promise.all([
        VideoEncoder.isConfigSupported(videoConfig),
        AudioEncoder.isConfigSupported(audioConfig),
      ]);

      if (vSup.supported && aSup.supported) {
        onProgress?.(60, 'Encoding HD MP4 studio narrator video...');
        const muxer = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(),
          video: {
            codec: 'avc',
            width,
            height,
          },
          audio: {
            codec: 'aac',
            numberOfChannels: 1,
            sampleRate,
          },
          fastStart: 'in-memory',
        });

        let encodeErr: Error | null = null;
        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        videoEncoder.configure(videoConfig);

        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        audioEncoder.configure(audioConfig);

        // Encode audio PCM chunks
        let audioTimestampUs = 0;
        const frameSize = 1024;
        for (const chunk of pcmChunks) {
          for (let offset = 0; offset < chunk.length; offset += frameSize) {
            const slice = chunk.subarray(offset, Math.min(chunk.length, offset + frameSize));
            const audioBufCopy = new Float32Array(slice.length);
            audioBufCopy.set(slice);
            const audioData = new AudioData({
              format: 'f32-planar',
              sampleRate,
              numberOfFrames: audioBufCopy.length,
              numberOfChannels: 1,
              timestamp: audioTimestampUs,
              data: audioBufCopy,
            });
            audioEncoder.encode(audioData);
            audioData.close();
            audioTimestampUs += Math.round((slice.length / sampleRate) * 1_000_000);
          }
        }
        await audioEncoder.flush();

        // Encode deterministic video frames
        const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
        for (let f = 0; f < totalFrames; f++) {
          if (abortSignal?.aborted) {
            videoEncoder.close();
            audioEncoder.close();
            throw new DOMException('Narrator video aborted', 'AbortError');
          }
          if (encodeErr) throw encodeErr;

          const timeSec = f / fps;
          const energy = energyEnvelope[Math.min(energyEnvelope.length - 1, f)] ?? 0;
          const caption = findActiveCaption(
            audioResult.segmentTimings,
            project.segments,
            timeSec
          );
          drawNarratorStudioFrame({
            ctx,
            width,
            height,
            portrait,
            persona,
            title: cleanTitle,
            timeSec,
            durationSec,
            energy,
            caption,
            isPortraitLayout,
          });

          const frame = new VideoFrame(canvas, {
            timestamp: Math.round(timeSec * 1_000_000),
            duration: Math.round(1_000_000 / fps),
          });
          videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
          frame.close();

          if (f % 12 === 0 || f === totalFrames - 1) {
            const p = 60 + Math.round(((f + 1) / totalFrames) * 35);
            onProgress?.(p, `Rendering studio frames (${f + 1}/${totalFrames})...`);
            // Yield lightly so the UI stays smooth
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        await videoEncoder.flush();
        videoEncoder.close();
        audioEncoder.close();
        muxer.finalize();

        const buf = muxer.target.buffer;
        if (buf.byteLength > 0) {
          videoBlob = new Blob([buf], { type: 'video/mp4' });
          mimeType = 'video/mp4';
          ext = 'mp4';
        }
      }
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      // Fall through cleanly to MediaRecorder WebM
      videoBlob = null;
    }
  }

  // Fallback path: real-time MediaRecorder with live canvas + Web Audio
  if (!videoBlob) {
    const recMime = pickSupportedRecorderMime();
    if (!recMime || typeof canvas.captureStream !== 'function') {
      throw new Error('This browser cannot encode MP4 or WebM video.');
    }
    onProgress?.(62, 'Recording narrator video stream (WebM)...');

    const audioCtx = new AudioContext({ sampleRate });
    let totalSamples = 0;
    for (const c of pcmChunks) totalSamples += c.length;
    const audioBuf = audioCtx.createBuffer(1, Math.max(1, totalSamples), sampleRate);
    const chan = audioBuf.getChannelData(0);
    let writePos = 0;
    for (const c of pcmChunks) {
      chan.set(c, writePos);
      writePos += c.length;
    }

    const source = audioCtx.createBufferSource();
    source.buffer = audioBuf;
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);

    const canvasStream = canvas.captureStream(fps);
    const combined = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(combined, {
      mimeType: recMime,
      videoBitsPerSecond: isPortraitLayout ? 2_000_000 : 2_800_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('MediaRecorder failed during narrator recording.'));
    });

    // Draw initial frame before captureStream starts so recorders never produce blank/0-byte chunks
    drawNarratorStudioFrame({
      ctx,
      width,
      height,
      portrait,
      persona,
      title: cleanTitle,
      timeSec: 0,
      durationSec,
      energy: energyEnvelope[0] ?? 0,
      caption: findActiveCaption(audioResult.segmentTimings, project.segments, 0),
      isPortraitLayout,
    });
    await audioCtx.resume().catch(() => {});

    recorder.start(250);
    const startedAt = performance.now();
    source.start();

    let rafId = 0;
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (abortSignal?.aborted) {
          cancelAnimationFrame(rafId);
          try {
            source.stop();
          } catch {
            // ignore
          }
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new DOMException('Narrator video aborted', 'AbortError'));
          return;
        }
        const elapsed = (performance.now() - startedAt) / 1000;
        const clamped = Math.min(durationSec, elapsed);
        const idx = Math.min(energyEnvelope.length - 1, Math.floor(clamped * fps));
        drawNarratorStudioFrame({
          ctx,
          width,
          height,
          portrait,
          persona,
          title: cleanTitle,
          timeSec: clamped,
          durationSec,
          energy: energyEnvelope[idx] ?? 0,
          caption: findActiveCaption(audioResult.segmentTimings, project.segments, clamped),
          isPortraitLayout,
        });
        onProgress?.(
          62 + Math.round((clamped / durationSec) * 33),
          `Recording narrator video (${formatAudioClock(clamped)} / ${formatAudioClock(durationSec)})...`
        );
        if (elapsed >= durationSec + 0.15) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    await donePromise;
    await audioCtx.close();

    mimeType = recMime.split(';')[0] || 'video/webm';
    ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    videoBlob = new Blob(chunks, { type: mimeType });
  }

  if (!videoBlob || videoBlob.size === 0) {
    throw new Error('Could not generate a downloadable video file in this browser.');
  }

  onProgress?.(96, 'Saving video to your Narrator Video Library...');
  const srtText = generateSrtSubtitles(project, audioResult.segmentTimings);
  const vttText = generateVttSubtitles(project, audioResult.segmentTimings);
  const now = new Date().toISOString();
  const id =
    overrideId && overrideId.trim()
      ? overrideId.trim()
      : `nv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const fileName = ensureSafeVideoFileName(
    `${sanitizeFileSlug(cleanTitle)}-${persona.id}.${ext}`,
    mimeType
  );

  const meta: NarratorVideoMeta = {
    id,
    title: cleanTitle,
    scriptPreview: cleanScript.slice(0, 1200),
    narratorPersona: persona.id,
    voiceName: voiceName || persona.defaultVoice,
    language,
    aspectRatio,
    mimeType,
    fileName,
    sizeBytes: videoBlob.size,
    durationSec: Math.round(durationSec * 10) / 10,
    sourceBookId,
    sourceBookTitle,
    chapterNumber,
    posterDataUrl,
    srtText,
    vttText,
    hasLocalBlob: true,
    cloudSynced: false,
    createdAt: now,
    updatedAt: now,
  };

  const savedMeta = await saveNarratorVideoToLibrary(meta, videoBlob);

  // Mirror a copy into Saved Exports so the video is also downloadable there
  try {
    await saveExportedFileToLocalStore({
      title: `${cleanTitle} (Afaan Oromoo Narrator)`,
      fileName: savedMeta.fileName,
      kind: 'video',
      mimeType: savedMeta.mimeType,
      blob: videoBlob,
      durationSec: savedMeta.durationSec,
    });
  } catch {
    // Non-fatal: video is already safely stored in the dedicated Narrator Video Library
  }

  onProgress?.(100, 'Saved to Narrator Video Library — ready to download!');
  return { meta: savedMeta, videoBlob };
}
