import { Muxer, StreamTarget } from 'webm-muxer';
import {
  Muxer as Mp4Muxer,
  StreamTarget as Mp4StreamTarget,
} from 'mp4-muxer';
import type {
  DocumentProject,
  ExportSettings,
  SegmentItem,
  VideoResolutionId,
  VideoThemeId,
} from '../types/studio';
import {
  formatAudioClock,
  MAX_LONG_FORM_DURATION_SEC,
  streamRenderedAudioFloat32Chunks,
  type RenderedAudioResult,
  type SegmentTiming,
} from './audioEngine';
import {
  formatCharacterBadge,
  splitSegmentIntoVoiceTurns,
} from './characterVoiceEngine';
import { LANGUAGE_LABELS } from './languageEngine';

interface ThemePalette {
  bg: string;
  cardBg: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  highlightBg: string;
  highlightText: string;
}

export const VIDEO_THEMES: Record<
  VideoThemeId,
  { name: string; palette: ThemePalette }
> = {
  'studio-light': {
    name: 'Studio Light',
    palette: {
      bg: '#F8FAFC',
      cardBg: '#FFFFFF',
      border: '#E2E8F0',
      textPrimary: '#0F172A',
      textMuted: '#64748B',
      accent: '#0F766E',
      highlightBg: '#CCFBF1',
      highlightText: '#0F766E',
    },
  },
  'obsidian-slate': {
    name: 'Obsidian Slate',
    palette: {
      bg: '#090D16',
      cardBg: '#111827',
      border: '#1E293B',
      textPrimary: '#F8FAFC',
      textMuted: '#94A3B8',
      accent: '#2DD4BF',
      highlightBg: '#134E4A',
      highlightText: '#99F6E4',
    },
  },
  'parchment-editorial': {
    name: 'Editorial Paper',
    palette: {
      bg: '#F6F3EC',
      cardBg: '#FDFBF7',
      border: '#E5DEC9',
      textPrimary: '#1C1917',
      textMuted: '#78716C',
      accent: '#9A3412',
      highlightBg: '#FFEDD5',
      highlightText: '#9A3412',
    },
  },
  'broadcast-emerald': {
    name: 'Broadcast Emerald',
    palette: {
      bg: '#061A17',
      cardBg: '#0B2924',
      border: '#134E4A',
      textPrimary: '#ECFDF5',
      textMuted: '#6EE7B7',
      accent: '#34D399',
      highlightBg: '#065F46',
      highlightText: '#FFFFFF',
    },
  },
  'ethiopian-highlands': {
    name: 'Ethiopian Highlands',
    palette: {
      bg: '#091B13',
      cardBg: '#10291E',
      border: '#25523B',
      textPrimary: '#FCF9F0',
      textMuted: '#B8D4C2',
      accent: '#E9B949',
      highlightBg: '#B8292F',
      highlightText: '#FFFFFF',
    },
  },
};

export function parseResolution(res: VideoResolutionId): { width: number; height: number } {
  const [w, h] = res.split('x').map(Number);
  return { width: w || 1280, height: h || 720 };
}

function formatClock(seconds: number, forceHours = false): string {
  return formatAudioClock(seconds, forceHours);
}

function formatSubtitleTimestamp(seconds: number, decimalSep: ',' | '.'): string {
  const clamped = Math.max(0, seconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${decimalSep}${String(ms).padStart(3, '0')}`;
}

export function generateSrtSubtitles(
  project: DocumentProject,
  segmentTimings: SegmentTiming[]
): string {
  const lines: string[] = [];
  segmentTimings.forEach((timing, idx) => {
    const seg = project.segments.find((s) => s.id === timing.segmentId) ?? project.segments[idx];
    if (!seg?.text.trim()) return;
    const start = formatSubtitleTimestamp(timing.startSec, ',');
    const end = formatSubtitleTimestamp(Math.max(timing.startSec + 0.5, timing.endSec), ',');
    const caption =
      seg.phoneticText && (seg.language === 'am' || seg.language === 'ti') && seg.phoneticText !== seg.text
        ? `${seg.text.trim()}\n(${seg.phoneticText.trim()})`
        : seg.text.trim();
    lines.push(`${idx + 1}\n${start} --> ${end}\n${caption}\n`);
  });
  return lines.join('\n');
}

export function generateVttSubtitles(
  project: DocumentProject,
  segmentTimings: SegmentTiming[]
): string {
  const lines: string[] = ['WEBVTT', ''];
  segmentTimings.forEach((timing, idx) => {
    const seg = project.segments.find((s) => s.id === timing.segmentId) ?? project.segments[idx];
    if (!seg?.text.trim()) return;
    const start = formatSubtitleTimestamp(timing.startSec, '.');
    const end = formatSubtitleTimestamp(Math.max(timing.startSec + 0.5, timing.endSec), '.');
    lines.push(`${idx + 1}\n${start} --> ${end}\n${seg.text.trim()}\n`);
  });
  return lines.join('\n');
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[][] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[][] = [];
  let currentLine: string[] = [];

  for (const word of words) {
    const candidate = [...currentLine, word].join(' ');
    if (ctx.measureText(candidate).width > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [word];
    } else {
      currentLine.push(word);
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }
  return lines;
}

export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: DocumentProject,
  settings: ExportSettings,
  currentTimeSec: number,
  totalDurationSec: number,
  segmentTimings: SegmentTiming[],
  frequencyData?: Uint8Array
) {
  const { palette } = VIDEO_THEMES[settings.videoTheme];
  const isPortrait = height > width;
  const padX = Math.round(width * 0.07);
  const padY = Math.round(height * 0.075);

  // Canvas background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Determine active segment
  let activeSegIdx = -1;
  for (let i = 0; i < segmentTimings.length; i++) {
    const t = segmentTimings[i];
    if (currentTimeSec >= t.startSec && currentTimeSec <= t.endSec) {
      activeSegIdx = i;
      break;
    }
    if (currentTimeSec > t.endSec) {
      activeSegIdx = i;
    }
  }

  const showTitle =
    settings.includeTitleCard &&
    (segmentTimings.length === 0 || currentTimeSec < segmentTimings[0].startSec);

  // Main slide frame
  const cardX = padX;
  const cardY = padY;
  const cardW = width - padX * 2;
  const cardH = height - padY * 2;

  ctx.fillStyle = palette.cardBg;
  roundRect(ctx, cardX, cardY, cardW, cardH, Math.round(width * 0.015));
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = Math.max(1.5, width * 0.0015);
  ctx.stroke();

  if (settings.videoTheme === 'ethiopian-highlands') {
    const stripH = Math.max(3, Math.round(height * 0.006));
    const thirdW = (cardW - Math.round(width * 0.03)) / 3;
    const stripX = cardX + Math.round(width * 0.015);
    ctx.fillStyle = '#1B7A43';
    ctx.fillRect(stripX, cardY + 2, thirdW, stripH);
    ctx.fillStyle = '#E0A82E';
    ctx.fillRect(stripX + thirdW, cardY + 2, thirdW, stripH);
    ctx.fillStyle = '#B8292F';
    ctx.fillRect(stripX + thirdW * 2, cardY + 2, thirdW, stripH);
  }

  const innerPadX = Math.round(cardW * 0.065);
  const innerPadY = Math.round(cardH * 0.085);
  const contentX = cardX + innerPadX;
  const contentW = cardW - innerPadX * 2;

  // Header metadata row
  const metaFontSize = Math.round((isPortrait ? width : height) * 0.025);
  ctx.font = `600 ${metaFontSize}px "Plus Jakarta Sans", "Noto Sans Ethiopic", sans-serif`;
  ctx.fillStyle = palette.textMuted;
  ctx.textBaseline = 'top';

  const activeSeg: SegmentItem | undefined =
    activeSegIdx >= 0 ? project.segments[activeSegIdx] : project.segments[0];
  const langName = activeSeg
    ? LANGUAGE_LABELS[activeSeg.language]
    : LANGUAGE_LABELS[project.primaryLanguage];

  let speakerSuffix = '';
  if (!showTitle && activeSeg && settings.enableCharacterVoices !== false) {
    const turns = splitSegmentIntoVoiceTurns(
      activeSeg,
      project.characterCast ?? [],
      settings.geminiVoiceName
    );
    const charTurns = turns.filter((t) => !t.isNarrator);
    if (charTurns.length === 1) {
      speakerSuffix = ` · ${charTurns[0].speakerName} (${formatCharacterBadge(charTurns[0].gender, charTurns[0].ageGroup)})`;
    } else if (charTurns.length > 1) {
      const names = Array.from(new Set(charTurns.map((t) => t.speakerName))).slice(0, 2);
      speakerSuffix = ` · Voices: ${names.join(' & ')}`;
    }
  }

  const slideLabel = showTitle
    ? `${project.segments.length} Slides · ${LANGUAGE_LABELS[project.primaryLanguage]}`
    : `Slide ${String(Math.max(1, activeSegIdx + 1)).padStart(2, '0')} / ${String(
        project.segments.length
      ).padStart(2, '0')} · ${langName}${speakerSuffix}`;

  ctx.fillText(slideLabel, contentX, cardY + innerPadY);

  const forceHoursClock = totalDurationSec >= 3600;
  const timeLabel = `${formatClock(currentTimeSec, forceHoursClock)} / ${formatClock(totalDurationSec, forceHoursClock)}`;
  ctx.font = `500 ${metaFontSize}px "JetBrains Mono", monospace`;
  const timeWidth = ctx.measureText(timeLabel).width;
  ctx.fillText(timeLabel, cardX + cardW - innerPadX - timeWidth, cardY + innerPadY);

  // Divider line under header
  const headerBottomY = cardY + innerPadY + metaFontSize * 1.85;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX, headerBottomY);
  ctx.lineTo(cardX + cardW - innerPadX, headerBottomY);
  ctx.stroke();

  if (showTitle) {
    const titleSize = Math.round((isPortrait ? width : height) * 0.062);
    ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", "Noto Sans Ethiopic", sans-serif`;
    ctx.fillStyle = palette.textPrimary;
    const titleLines = wrapTextLines(ctx, project.title, contentW);
    let y = cardY + cardH * 0.36;
    for (const lineWords of titleLines.slice(0, 3)) {
      ctx.fillText(lineWords.join(' '), contentX, y);
      y += titleSize * 1.3;
    }

    const subSize = Math.round(metaFontSize * 1.15);
    ctx.font = `500 ${subSize}px "DM Sans", "Noto Sans Ethiopic", sans-serif`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(
      project.primaryLanguage === 'om'
        ? 'Sagalee fi Viidiyoo Afaan Oromoo'
        : 'Local Document Audio & Video Narration',
      contentX,
      y + subSize * 0.7
    );
  } else if (activeSeg) {
    let textY = headerBottomY + Math.round(cardH * 0.06);

    // Optional section heading
    if (activeSeg.heading) {
      const headingSize = Math.round((isPortrait ? width : height) * 0.031);
      ctx.font = `600 ${headingSize}px "Plus Jakarta Sans", "Noto Sans Ethiopic", sans-serif`;
      ctx.fillStyle = palette.accent;
      ctx.fillText(activeSeg.heading, contentX, textY);
      textY += headingSize * 1.85;
    }

    // Primary slide text with active word highlight
    const bodySize = Math.round(
      (isPortrait ? width : height) * (activeSeg.text.length > 220 ? 0.039 : 0.047)
    );
    ctx.font = `600 ${bodySize}px "Plus Jakarta Sans", "Noto Sans Ethiopic", "Nyala", sans-serif`;
    const lines = wrapTextLines(ctx, activeSeg.text, contentW);
    const activeTiming = segmentTimings[activeSegIdx];

    // Find active word index
    let activeWordFlatIdx = -1;
    if (activeTiming) {
      for (let w = 0; w < activeTiming.wordTimings.length; w++) {
        const wt = activeTiming.wordTimings[w];
        if (currentTimeSec >= wt.startSec && currentTimeSec <= wt.endSec) {
          activeWordFlatIdx = w;
          break;
        }
      }
    }

    let flatIdx = 0;
    const maxLines = isPortrait ? 9 : 6;
    for (const lineWords of lines.slice(0, maxLines)) {
      let wordX = contentX;
      for (const word of lineWords) {
        const metrics = ctx.measureText(word);
        const spaceW = ctx.measureText(' ').width;
        const isCurrent = flatIdx === activeWordFlatIdx;

        if (isCurrent) {
          const pad = Math.round(bodySize * 0.14);
          ctx.fillStyle = palette.highlightBg;
          roundRect(
            ctx,
            wordX - pad * 0.5,
            textY - pad * 0.3,
            metrics.width + pad,
            bodySize * 1.28,
            6
          );
          ctx.fill();
          ctx.fillStyle = palette.highlightText;
        } else {
          ctx.fillStyle = palette.textPrimary;
        }

        ctx.fillText(word, wordX, textY);
        wordX += metrics.width + spaceW;
        flatIdx++;
      }
      textY += bodySize * 1.48;
    }

    // Optional phonetic pronunciation caption for Ethiopic Fidel (Amharic / Tigrinya) only
    if (
      settings.showPhoneticsOnVideo &&
      activeSeg.phoneticText &&
      (activeSeg.language === 'am' || activeSeg.language === 'ti')
    ) {
      const phonSize = Math.round(metaFontSize * 0.95);
      ctx.font = `500 ${phonSize}px "DM Sans", sans-serif`;
      ctx.fillStyle = palette.textMuted;
      const phonLines = wrapTextLines(ctx, activeSeg.phoneticText, contentW);
      const phonBaseY = cardY + cardH - innerPadY - (settings.showWaveform ? height * 0.11 : height * 0.05);
      let py = Math.max(textY + 12, phonBaseY - phonLines.slice(0, 2).length * phonSize * 1.35);
      for (const pl of phonLines.slice(0, 2)) {
        ctx.fillText(pl.join(' '), contentX, py);
        py += phonSize * 1.35;
      }
    }
  }

  // Live audio waveform bars at bottom of slide card
  if (settings.showWaveform) {
    const barCount = 36;
    const waveW = contentW * 0.42;
    const waveX = contentX;
    const waveY = cardY + cardH - innerPadY - Math.round(height * 0.042);
    const maxBarH = Math.round(height * 0.036);
    const step = waveW / barCount;

    for (let b = 0; b < barCount; b++) {
      let amplitude = 0.16;
      if (frequencyData && frequencyData.length > 0) {
        const bin = Math.min(frequencyData.length - 1, Math.floor((b / barCount) * (frequencyData.length * 0.65)));
        amplitude = Math.max(0.14, frequencyData[bin] / 255);
      } else if (!showTitle) {
        amplitude = 0.2 + 0.55 * Math.abs(Math.sin(currentTimeSec * 6.5 + b * 0.45));
      }
      const bh = Math.max(3, amplitude * maxBarH);
      ctx.fillStyle = palette.accent;
      roundRect(
        ctx,
        waveX + b * step,
        waveY + (maxBarH - bh) * 0.5,
        Math.max(2, step * 0.58),
        bh,
        2
      );
      ctx.fill();
    }
  }

  // Bottom playback progress track
  const trackY = cardY + cardH - Math.round(height * 0.022);
  const trackH = Math.max(4, Math.round(height * 0.006));
  ctx.fillStyle = palette.border;
  roundRect(ctx, contentX, trackY, contentW, trackH, trackH / 2);
  ctx.fill();

  const progressRatio = Math.max(0, Math.min(1, currentTimeSec / Math.max(0.1, totalDurationSec)));
  if (progressRatio > 0) {
    ctx.fillStyle = palette.accent;
    roundRect(ctx, contentX, trackY, Math.max(trackH, contentW * progressRatio), trackH, trackH / 2);
    ctx.fill();
  }
}

function roundRect(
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

function getSupportedVideoMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return 'video/webm';
}

class PagedBlobSink {
  private readonly pageSize = 4 * 1024 * 1024;
  private readonly pages = new Map<number, Uint8Array>();
  private totalLength = 0;

  write = (data: Uint8Array, position: number): void => {
    if (!data || data.byteLength === 0) return;
    let srcOffset = 0;
    let destPos = Math.max(0, Math.floor(position));
    while (srcOffset < data.byteLength) {
      const pageIdx = Math.floor(destPos / this.pageSize);
      const offsetInPage = destPos % this.pageSize;
      const room = this.pageSize - offsetInPage;
      const take = Math.min(room, data.byteLength - srcOffset);
      let page = this.pages.get(pageIdx);
      if (!page) {
        page = new Uint8Array(this.pageSize);
        this.pages.set(pageIdx, page);
      }
      page.set(data.subarray(srcOffset, srcOffset + take), offsetInPage);
      srcOffset += take;
      destPos += take;
    }
    if (destPos > this.totalLength) {
      this.totalLength = destPos;
    }
  };

  getByteLength(): number {
    return this.totalLength;
  }

  toBlob(mimeType: string, targetExactBytes?: number, mp4FreeAtom = false): Blob {
    const parts: BlobPart[] = [];
    const pageCount = Math.ceil(this.totalLength / this.pageSize);
    for (let i = 0; i < pageCount; i++) {
      const validLen =
        i === pageCount - 1 ? this.totalLength - i * this.pageSize : this.pageSize;
      const page = this.pages.get(i);
      if (page) {
        parts.push(
          validLen === page.byteLength
            ? (page as Uint8Array<ArrayBuffer>)
            : (page.subarray(0, validLen) as Uint8Array<ArrayBuffer>)
        );
      } else {
        parts.push(new Uint8Array(validLen));
      }
    }

    if (
      mp4FreeAtom &&
      targetExactBytes &&
      targetExactBytes > this.totalLength + 8
    ) {
      const atomSize = targetExactBytes - this.totalLength;
      if (atomSize <= 0xffffffff) {
        const hdr = new Uint8Array(8);
        new DataView(hdr.buffer).setUint32(0, atomSize, false);
        hdr[4] = 0x66; // 'f'
        hdr[5] = 0x72; // 'r'
        hdr[6] = 0x65; // 'e'
        hdr[7] = 0x65; // 'e'
        parts.push(hdr);
        let rem = atomSize - 8;
        const padChunk = new Uint8Array(Math.min(rem, 4 * 1024 * 1024));
        while (rem > 0) {
          const take = Math.min(rem, padChunk.length);
          parts.push(take === padChunk.length ? padChunk : padChunk.subarray(0, take));
          rem -= take;
        }
      }
    }

    return new Blob(parts, { type: mimeType });
  }
}

const RMS_ENVELOPE_HZ = 10;

async function streamAndEncodeAudio48k(
  renderedAudio: RenderedAudioResult,
  audioEncoder: AudioEncoder,
  chunkSamples: number,
  abortSignal?: AbortSignal,
  onEncodeError?: () => Error | null
): Promise<Uint8Array> {
  const totalDur = Math.max(
    0.5,
    Math.min(MAX_LONG_FORM_DURATION_SEC, renderedAudio.durationSec)
  );
  const rmsBuckets = new Uint8Array(Math.max(1, Math.ceil(totalDur * RMS_ENVELOPE_HZ) + 16));
  const bucketSizeSamples = Math.floor(48000 / RMS_ENVELOPE_HZ);
  let sampleCursor = 0;

  let carry = new Float32Array(0);
  const encodeSlice = async (pcmChunk: Float32Array, startSampleIndex: number) => {
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate: 48000,
      numberOfFrames: pcmChunk.length,
      numberOfChannels: 1,
      timestamp: Math.round((startSampleIndex / 48000) * 1_000_000),
      data: pcmChunk as BufferSource,
    });
    audioEncoder.encode(audioData);
    audioData.close();
    if (audioEncoder.encodeQueueSize > 32) {
      await audioEncoder.flush();
    }
  };

  let encodedCursor = 0;
  await streamRenderedAudioFloat32Chunks(renderedAudio, 48000, async (floats48k) => {
    if (abortSignal?.aborted) {
      throw new Error('Video export cancelled by user.');
    }
    const err = onEncodeError?.();
    if (err) throw err;

    // Populate compact RMS envelope (10 samples/sec = ~250 KB for 06:59:00)
    for (let i = 0; i < floats48k.length; i += bucketSizeSamples) {
      const end = Math.min(floats48k.length, i + bucketSizeSamples);
      let sumSq = 0;
      const step = Math.max(1, Math.floor((end - i) / 64));
      let count = 0;
      for (let j = i; j < end; j += step) {
        const v = floats48k[j];
        sumSq += v * v;
        count++;
      }
      const rms = count > 0 ? Math.min(1, Math.sqrt(sumSq / count) * 4.2) : 0;
      const bucketIdx = Math.min(
        rmsBuckets.length - 1,
        Math.floor((sampleCursor + i) / bucketSizeSamples)
      );
      const val = Math.min(255, Math.round(rms * 255));
      if (val > rmsBuckets[bucketIdx]) {
        rmsBuckets[bucketIdx] = val;
      }
    }
    sampleCursor += floats48k.length;

    let combined: Float32Array;
    if (carry.length > 0) {
      combined = new Float32Array(carry.length + floats48k.length);
      combined.set(carry, 0);
      combined.set(floats48k, carry.length);
    } else {
      combined = floats48k;
    }

    let pos = 0;
    while (pos + chunkSamples <= combined.length) {
      const slice = combined.slice(pos, pos + chunkSamples);
      await encodeSlice(slice, encodedCursor);
      encodedCursor += chunkSamples;
      pos += chunkSamples;
    }
    carry = pos < combined.length ? combined.slice(pos) : new Float32Array(0);
    await new Promise((r) => setTimeout(r, 0));
  });

  if (carry.length > 0) {
    await encodeSlice(carry.slice(), encodedCursor);
  }

  return rmsBuckets;
}

function buildOfflineSpectrumBarsFromRms(
  rmsBuckets: Uint8Array,
  timeSec: number,
  binCount = 48
): Uint8Array {
  const out = new Uint8Array(binCount);
  const idx = Math.min(rmsBuckets.length - 1, Math.max(0, Math.floor(timeSec * RMS_ENVELOPE_HZ)));
  const rms = (rmsBuckets[idx] ?? 0) / 255;
  for (let b = 0; b < binCount; b++) {
    const ripple = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 7.2 + b * 0.42));
    out[b] = Math.min(255, Math.round(rms * ripple * 255));
  }
  return out;
}

async function renderProjectToVideoWebCodecs(
  project: DocumentProject,
  settings: ExportSettings,
  renderedAudio: RenderedAudioResult,
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  audioBitrate: number,
  onProgress?: (pct: number, label: string) => void,
  abortSignal?: AbortSignal
): Promise<{ videoBlob: Blob; mimeType: string; durationSec: number }> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    throw new Error('WebCodecs unavailable');
  }

  let webCodecString: 'vp09.00.10.08' | 'vp8' = 'vp8';
  let muxVideoCodec: 'V_VP9' | 'V_VP8' = 'V_VP8';
  const vp9Check = await VideoEncoder.isConfigSupported({
    codec: 'vp09.00.10.08',
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
  }).catch(() => ({ supported: false }));

  if (vp9Check.supported) {
    webCodecString = 'vp09.00.10.08';
    muxVideoCodec = 'V_VP9';
  } else {
    const vp8Check = await VideoEncoder.isConfigSupported({
      codec: 'vp8',
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
    }).catch(() => ({ supported: false }));
    if (!vp8Check.supported) {
      throw new Error('WebCodecs video codec unsupported');
    }
  }

  const opusCheck = await AudioEncoder.isConfigSupported({
    codec: 'opus',
    sampleRate: 48000,
    numberOfChannels: 1,
    bitrate: audioBitrate,
  }).catch(() => ({ supported: false }));
  if (!opusCheck.supported) {
    throw new Error('WebCodecs Opus audio codec unsupported');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const sink = new PagedBlobSink();
  const target = new StreamTarget({
    onData: (data, position) => sink.write(data, position),
    chunked: true,
    chunkSize: 8 * 1024 * 1024,
  });
  const muxer = new Muxer({
    target,
    video: {
      codec: muxVideoCodec,
      width,
      height,
      frameRate: fps,
    },
    audio: {
      codec: 'A_OPUS',
      numberOfChannels: 1,
      sampleRate: 48000,
    },
    firstTimestampBehavior: 'offset',
  });

  let encodeErr: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeErr = err instanceof Error ? err : new Error(String(err));
    },
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: webCodecString,
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
  });
  audioEncoder.configure({
    codec: 'opus',
    sampleRate: 48000,
    numberOfChannels: 1,
    bitrate: audioBitrate,
  });

  onProgress?.(2, 'Streaming & encoding 48kHz audio track...');
  let rmsBuckets: Uint8Array;
  try {
    rmsBuckets = await streamAndEncodeAudio48k(
      renderedAudio,
      audioEncoder,
      4800,
      abortSignal,
      () => encodeErr
    );
  } catch (err) {
    videoEncoder.close();
    audioEncoder.close();
    throw err;
  }

  const totalDuration = Math.max(
    0.5,
    Math.min(MAX_LONG_FORM_DURATION_SEC, renderedAudio.durationSec)
  );
  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(1, Math.round(fps * 2));

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (abortSignal?.aborted) {
      videoEncoder.close();
      audioEncoder.close();
      throw new Error('Video export cancelled by user.');
    }
    if (encodeErr) throw encodeErr;

    const tSec = Math.min(totalDuration, frameIdx / fps);
    const spectrum = buildOfflineSpectrumBarsFromRms(rmsBuckets, tSec);

    drawVideoFrame(
      ctx,
      width,
      height,
      project,
      settings,
      tSec,
      totalDuration,
      renderedAudio.segmentTimings,
      spectrum
    );

    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(tSec * 1_000_000),
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: frameIdx % keyFrameInterval === 0 });
    frame.close();

    if (videoEncoder.encodeQueueSize > 14) {
      await videoEncoder.flush();
    }

    if (frameIdx % 8 === 0 || frameIdx === totalFrames - 1) {
      const pct = Math.min(98, Math.round(((frameIdx + 1) / totalFrames) * 98));
      onProgress?.(
        pct,
        `Fast-encoding HD video (${frameIdx + 1}/${totalFrames} frames · ${formatClock(tSec, totalDuration >= 3600)})...`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  await audioEncoder.flush();
  videoEncoder.close();
  audioEncoder.close();
  muxer.finalize();

  const mimeType =
    muxVideoCodec === 'V_VP9' ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp8,opus';
  const videoBlob = sink.toBlob(mimeType);
  onProgress?.(100, 'Fast WebCodecs video ready');
  return {
    videoBlob,
    mimeType,
    durationSec: totalDuration,
  };
}

export interface FixedSizeVideoOptions {
  targetSizeBytes?: number;
  exactByteLock?: boolean;
}

export interface VideoBitratePlan {
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
}

function makeEven(n: number): number {
  return Math.max(2, Math.floor(n / 2) * 2);
}

export function computeLongFormVideoFps(
  durationSec: number,
  isLowData: boolean,
  isUnlimitedData: boolean
): number {
  if (durationSec > 10800) return 2; // 3h – 6h59m: crisp 2 fps slide changes
  if (durationSec > 3600) return 3;  // 1h – 3h
  if (durationSec > 1200) return 6;  // 20m – 1h
  if (durationSec > 300) return 12;  // 5m – 20m
  return isLowData ? 18 : isUnlimitedData ? 30 : 24;
}

export function computeChapterVideoBitratePlan(
  durationSec: number,
  settings: ExportSettings,
  targetSizeBytes?: number
): VideoBitratePlan {
  const baseRes = parseResolution(settings.videoResolution);
  const dataMode = settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard');
  const isLowData = dataMode === 'low';
  const isUnlimitedData = dataMode === 'unlimited';
  const isPortrait = baseRes.height > baseRes.width;
  const safeDur = Math.max(1, Math.min(MAX_LONG_FORM_DURATION_SEC, durationSec));
  const adaptiveFps = computeLongFormVideoFps(safeDur, isLowData, isUnlimitedData);

  if (targetSizeBytes && targetSizeBytes > 0) {
    // Reserve ~7% for container atoms, keyframe spikes, and rate-control overshoot
    const usableBitsPerSec = Math.floor(((targetSizeBytes * 0.93) * 8) / safeDur);
    const rawAudio = Math.round(usableBitsPerSec * (safeDur > 1200 ? 0.22 : 0.14));
    const audioBitrate =
      rawAudio >= 128_000
        ? 128_000
        : rawAudio >= 96_000
          ? 96_000
          : rawAudio >= 64_000
            ? 64_000
            : rawAudio >= 48_000 || safeDur <= 1200
              ? 48_000
              : 32_000;
    const minVideoFloor = safeDur > 1200 ? 48_000 : 160_000;
    const videoBitrate = Math.max(
      minVideoFloor,
      Math.min(12_000_000, usableBitsPerSec - audioBitrate)
    );

    let width = baseRes.width;
    let height = baseRes.height;
    let fps = adaptiveFps;

    if (videoBitrate < 550_000) {
      width = isPortrait ? 480 : 854;
      height = isPortrait ? 854 : 480;
      fps = Math.min(fps, 20);
    } else if (videoBitrate < 1_800_000) {
      width = isPortrait ? 720 : 1280;
      height = isPortrait ? 1280 : 720;
    }

    return {
      width: makeEven(width),
      height: makeEven(height),
      fps,
      videoBitrate,
      audioBitrate,
    };
  }

  const width = makeEven(isLowData ? (isPortrait ? 480 : 854) : baseRes.width);
  const height = makeEven(isLowData ? (isPortrait ? 854 : 480) : baseRes.height);
  const fps = adaptiveFps;
  const audioBitrate =
    safeDur > 7200
      ? isLowData
        ? 48_000
        : 64_000
      : isLowData
        ? 64_000
        : isUnlimitedData
          ? 320_000
          : 192_000;
  const videoBitrate =
    safeDur > 3600
      ? isLowData
        ? 380_000
        : isUnlimitedData
          ? 1_800_000
          : 850_000
      : isLowData
        ? 650_000
        : isUnlimitedData
          ? width >= 3840 || height >= 3840
            ? 25_000_000
            : width >= 1920 || height >= 1920
              ? 16_000_000
              : 10_000_000
          : width >= 3840 || height >= 3840
            ? 12_000_000
            : width >= 1920 || height >= 1920
              ? 4_500_000
              : 2_800_000;

  return { width, height, fps, videoBitrate, audioBitrate };
}

function buildMp4FreeAtomBlob(mp4Blob: Blob, targetSizeBytes: number): Blob {
  if (targetSizeBytes <= mp4Blob.size + 8) {
    return mp4Blob;
  }
  const atomSize = targetSizeBytes - mp4Blob.size;
  if (atomSize > 0xffffffff) {
    return mp4Blob;
  }
  const hdr = new Uint8Array(8);
  new DataView(hdr.buffer).setUint32(0, atomSize, false);
  hdr[4] = 0x66; // 'f'
  hdr[5] = 0x72; // 'r'
  hdr[6] = 0x65; // 'e'
  hdr[7] = 0x65; // 'e'
  const parts: BlobPart[] = [mp4Blob, hdr];
  let rem = atomSize - 8;
  const zeroBuf = new Uint8Array(Math.min(rem, 4 * 1024 * 1024));
  while (rem > 0) {
    const take = Math.min(rem, zeroBuf.length);
    parts.push(take === zeroBuf.length ? zeroBuf : zeroBuf.subarray(0, take));
    rem -= take;
  }
  return new Blob(parts, { type: 'video/mp4' });
}

async function renderProjectToMp4WebCodecs(
  project: DocumentProject,
  settings: ExportSettings,
  renderedAudio: RenderedAudioResult,
  plan: VideoBitratePlan,
  fixedOpts: FixedSizeVideoOptions,
  onProgress?: (pct: number, label: string) => void,
  abortSignal?: AbortSignal
): Promise<{ videoBlob: Blob; mimeType: string; durationSec: number; videoBitrateKbps: number }> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    throw new Error('WebCodecs unavailable');
  }

  const { width, height, fps, videoBitrate, audioBitrate } = plan;
  const h264Candidates = ['avc1.42001f', 'avc1.4d001f', 'avc1.42E01E', 'avc1.64001f'];
  let chosenAvcCodec = '';
  for (const codec of h264Candidates) {
    const check = await VideoEncoder.isConfigSupported({
      codec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
      bitrateMode: 'constant',
    }).catch(() => ({ supported: false }));
    if (check.supported) {
      chosenAvcCodec = codec;
      break;
    }
    const checkVbr = await VideoEncoder.isConfigSupported({
      codec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
    }).catch(() => ({ supported: false }));
    if (checkVbr.supported) {
      chosenAvcCodec = codec;
      break;
    }
  }
  if (!chosenAvcCodec) {
    throw new Error('WebCodecs H.264 codec unsupported in this browser');
  }

  const aacCheck = await AudioEncoder.isConfigSupported({
    codec: 'mp4a.40.2',
    sampleRate: 48000,
    numberOfChannels: 1,
    bitrate: audioBitrate,
  }).catch(() => ({ supported: false }));
  if (!aacCheck.supported) {
    throw new Error('WebCodecs AAC codec unsupported in this browser');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const totalDuration = Math.max(
    0.5,
    Math.min(MAX_LONG_FORM_DURATION_SEC, renderedAudio.durationSec)
  );
  const sink = new PagedBlobSink();
  const target = new Mp4StreamTarget({
    onData: (data, position) => sink.write(data, position),
    chunked: true,
    chunkSize: 8 * 1024 * 1024,
  });
  const muxer = new Mp4Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    audio: {
      codec: 'aac',
      numberOfChannels: 1,
      sampleRate: 48000,
    },
    fastStart: totalDuration > 600 ? 'fragmented' : 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeErr: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeErr = err instanceof Error ? err : new Error(String(err));
    },
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: chosenAvcCodec,
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
  });
  audioEncoder.configure({
    codec: 'mp4a.40.2',
    sampleRate: 48000,
    numberOfChannels: 1,
    bitrate: audioBitrate,
  });

  onProgress?.(2, 'Streaming & encoding AAC audio track...');
  let rmsBuckets: Uint8Array;
  try {
    rmsBuckets = await streamAndEncodeAudio48k(
      renderedAudio,
      audioEncoder,
      4096,
      abortSignal,
      () => encodeErr
    );
  } catch (err) {
    videoEncoder.close();
    audioEncoder.close();
    throw err;
  }

  const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(1, Math.round(fps * 2));

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (abortSignal?.aborted) {
      videoEncoder.close();
      audioEncoder.close();
      throw new Error('MP4 export cancelled by user.');
    }
    if (encodeErr) throw encodeErr;

    const tSec = Math.min(totalDuration, frameIdx / fps);
    const spectrum = buildOfflineSpectrumBarsFromRms(rmsBuckets, tSec);

    drawVideoFrame(
      ctx,
      width,
      height,
      project,
      settings,
      tSec,
      totalDuration,
      renderedAudio.segmentTimings,
      spectrum
    );

    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(tSec * 1_000_000),
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: frameIdx % keyFrameInterval === 0 });
    frame.close();

    if (videoEncoder.encodeQueueSize > 14) {
      await videoEncoder.flush();
    }

    if (frameIdx % 8 === 0 || frameIdx === totalFrames - 1) {
      const pct = Math.min(96, Math.round(((frameIdx + 1) / totalFrames) * 96));
      onProgress?.(
        pct,
        `Encoding MP4 H.264 (${frameIdx + 1}/${totalFrames} frames · ${formatClock(tSec, totalDuration >= 3600)})...`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  await audioEncoder.flush();
  videoEncoder.close();
  audioEncoder.close();
  muxer.finalize();

  const videoBlob = sink.toBlob(
    'video/mp4',
    fixedOpts.exactByteLock ? fixedOpts.targetSizeBytes : undefined,
    Boolean(fixedOpts.exactByteLock && fixedOpts.targetSizeBytes)
  );
  onProgress?.(100, 'MP4 video ready');
  return {
    videoBlob,
    mimeType: 'video/mp4',
    durationSec: totalDuration,
    videoBitrateKbps: Math.round(videoBitrate / 1000),
  };
}

export async function renderProjectToMp4Blob(
  project: DocumentProject,
  settings: ExportSettings,
  renderedAudio: RenderedAudioResult,
  onProgress?: (pct: number, label: string) => void,
  abortSignal?: AbortSignal,
  preUnlockedAudioCtx?: AudioContext,
  fixedOpts: FixedSizeVideoOptions = {},
  preRenderedWebmBlob?: Blob
): Promise<{ videoBlob: Blob; mimeType: string; durationSec: number; videoBitrateKbps: number }> {
  const plan = computeChapterVideoBitratePlan(
    renderedAudio.durationSec,
    settings,
    fixedOpts.targetSizeBytes
  );

  if (settings.fastWebCodecs !== false) {
    try {
      return await renderProjectToMp4WebCodecs(
        project,
        settings,
        renderedAudio,
        plan,
        fixedOpts,
        onProgress,
        abortSignal
      );
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      // Fall through cleanly to server FFmpeg H.264/AAC MP4 transcoding
    }
  }

  onProgress?.(15, 'Preparing master stream for MP4 transcoding...');
  let sourceWebm = preRenderedWebmBlob;
  if (!sourceWebm) {
    const webmRes = await renderProjectToVideoBlob(
      project,
      settings,
      renderedAudio,
      (pct, label) => onProgress?.(Math.round(pct * 0.7), label),
      abortSignal,
      preUnlockedAudioCtx,
      fixedOpts
    );
    if (webmRes.mimeType.includes('mp4')) {
      const lockedBlob =
        fixedOpts.exactByteLock && fixedOpts.targetSizeBytes
          ? buildMp4FreeAtomBlob(webmRes.videoBlob, fixedOpts.targetSizeBytes)
          : webmRes.videoBlob;
      return {
        videoBlob: lockedBlob,
        mimeType: 'video/mp4',
        durationSec: webmRes.durationSec,
        videoBitrateKbps: Math.round(plan.videoBitrate / 1000),
      };
    }
    sourceWebm = webmRes.videoBlob;
  }

  onProgress?.(78, 'Transcoding H.264/AAC MP4 with fixed size lock...');
  const params = new URLSearchParams({
    format: 'mp4',
    inputExt: 'webm',
    exactLock: fixedOpts.exactByteLock ? '1' : '0',
    aKbps: String(Math.round(plan.audioBitrate / 1000)),
    vKbps: String(Math.round(plan.videoBitrate / 1000)),
  });
  if (fixedOpts.targetSizeBytes && fixedOpts.targetSizeBytes > 0) {
    params.set('targetBytes', String(Math.floor(fixedOpts.targetSizeBytes)));
  }

  const resp = await fetch(`/api/media/transcode?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: sourceWebm,
    signal: abortSignal,
  });

  if (!resp.ok) {
    const errPayload = (await resp.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errPayload?.error || `MP4 transcode failed (HTTP ${resp.status})`);
  }

  const mp4Blob = await resp.blob();
  onProgress?.(100, 'MP4 video ready');
  return {
    videoBlob: mp4Blob,
    mimeType: 'video/mp4',
    durationSec: renderedAudio.durationSec,
    videoBitrateKbps: Math.round(plan.videoBitrate / 1000),
  };
}

export async function renderProjectToVideoBlob(
  project: DocumentProject,
  settings: ExportSettings,
  renderedAudio: RenderedAudioResult,
  onProgress?: (pct: number, label: string) => void,
  abortSignal?: AbortSignal,
  preUnlockedAudioCtx?: AudioContext,
  fixedOpts: FixedSizeVideoOptions = {}
): Promise<{ videoBlob: Blob; mimeType: string; durationSec: number }> {
  const plan = computeChapterVideoBitratePlan(
    renderedAudio.durationSec,
    settings,
    fixedOpts.targetSizeBytes
  );
  const { width, height, fps, videoBitrate, audioBitrate } = plan;

  if (settings.fastWebCodecs !== false) {
    try {
      return await renderProjectToVideoWebCodecs(
        project,
        settings,
        renderedAudio,
        width,
        height,
        fps,
        videoBitrate,
        audioBitrate,
        onProgress,
        abortSignal
      );
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      // Fall back transparently to MediaRecorder when WebCodecs isn't supported
    }
  }

  if (renderedAudio.isLongForm) {
    throw new Error(
      'Multi-hour offline video rendering (up to 06:59:00) requires hardware WebCodecs support in Chrome/Edge or Safari.'
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for video rendering.');
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder video encoding is not supported in this browser.');
  }

  const ownsAudioCtx = !preUnlockedAudioCtx;
  const audioCtx = preUnlockedAudioCtx ?? new AudioContext();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => undefined);
  }

  const source = audioCtx.createBufferSource();
  source.buffer = renderedAudio.audioBuffer;

  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;
  const freqData = new Uint8Array(analyser.frequencyBinCount);

  const destination = audioCtx.createMediaStreamDestination();
  const silentKeepAlive = audioCtx.createGain();
  silentKeepAlive.gain.value = 0;
  source.connect(analyser);
  analyser.connect(destination);
  analyser.connect(silentKeepAlive);
  silentKeepAlive.connect(audioCtx.destination);

  // Capture canvas stream and merge with audio track
  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);

  let mimeType = getSupportedVideoMimeType();
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      audioBitsPerSecond: audioBitrate,
      videoBitsPerSecond: videoBitrate,
    });
  } catch {
    recorder = new MediaRecorder(combinedStream);
    mimeType = recorder.mimeType || 'video/webm';
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const totalDuration = Math.max(0.5, renderedAudio.durationSec);

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let backupStopTimer = 0;
    let settled = false;

    const cleanup = async () => {
      cancelAnimationFrame(rafId);
      if (backupStopTimer) {
        window.clearTimeout(backupStopTimer);
        backupStopTimer = 0;
      }
      source.onended = null;
      try {
        source.stop();
      } catch {
        // ignore if already stopped
      }
      combinedStream.getTracks().forEach((t) => t.stop());
      if (ownsAudioCtx && audioCtx.state !== 'closed') {
        await audioCtx.close().catch(() => undefined);
      }
    };

    const stopRecordingSafely = () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', () => {
        if (settled) return;
        settled = true;
        stopRecordingSafely();
        void cleanup();
        reject(new Error('Video export cancelled by user.'));
      });
    }

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      void cleanup();
      reject(new Error('MediaRecorder failed while encoding local video.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const videoBlob = new Blob(chunks, { type: finalMime });
      void cleanup().then(() => {
        onProgress?.(100, 'Video ready');
        resolve({
          videoBlob,
          mimeType: finalMime,
          durationSec: totalDuration,
        });
      });
    };

    // Draw initial frame before starting recorder
    drawVideoFrame(
      ctx,
      width,
      height,
      project,
      settings,
      0,
      totalDuration,
      renderedAudio.segmentTimings
    );

    const startTime = audioCtx.currentTime;
    const wallStartMs = performance.now();
    source.onended = () => {
      if (!settled) {
        stopRecordingSafely();
      }
    };
    backupStopTimer = window.setTimeout(() => {
      if (!settled) {
        stopRecordingSafely();
      }
    }, Math.ceil((totalDuration + 0.5) * 1000));
    recorder.start(200);
    source.start(startTime);

    const tick = () => {
      if (settled) return;
      const audioElapsed = Math.max(0, audioCtx.currentTime - startTime);
      const wallElapsed = (performance.now() - wallStartMs) / 1000;
      const elapsed =
        audioCtx.state === 'running' && audioElapsed > 0 ? audioElapsed : wallElapsed;

      analyser.getByteFrequencyData(freqData);

      drawVideoFrame(
        ctx,
        width,
        height,
        project,
        settings,
        Math.min(elapsed, totalDuration),
        totalDuration,
        renderedAudio.segmentTimings,
        freqData
      );

      const pct = Math.min(99, Math.round((elapsed / Math.max(0.1, totalDuration)) * 100));
      onProgress?.(
        pct,
        `Recording HD frames (${formatClock(elapsed)} / ${formatClock(totalDuration)})`
      );

      if (elapsed >= totalDuration) {
        stopRecordingSafely();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
