import { jsPDF } from 'jspdf';
import type { DramaCharacterProfile, DramaEpisode, DramaSeries } from '../types/studio';
import { LANGUAGE_LABELS } from './languageEngine';
import {
  DRAMA_BACKDROPS,
  DRAMA_PORTRAITS,
} from './dramaSeriesEngine';
import {
  applyVectorPrintFontsToPdf,
  drawMixedVectorLine,
  ensureVectorPrintFontsLoaded,
  measureMixedVectorWidth,
  wrapMixedVectorText,
} from './documentExporters';
import { saveExportedFileToLocalStore } from './localArchive';

export interface DramaSeriesPdfResult {
  blob: Blob;
  fileName: string;
  title: string;
  pageCount: number;
  episodeCount: number;
  totalMinutes: number;
  generatedAt: string;
}

export interface GenerateDramaSeriesPdfOptions {
  /** If provided, exports only that episode with full series context (single-episode presentation). */
  episodeId?: string;
  /** Also save the PDF into the local IndexedDB archive (Saved Exports). Default true. */
  saveToLocalStore?: boolean;
  /** Persist per-episode PDF blobs in the studio's dedicated IndexedDB store. Default true for single-episode exports. */
  saveToEpisodePdfStore?: boolean;
  /** Optional subtitle/presenter label shown on the cover footer. */
  presenterLabel?: string;
}

export interface StoredEpisodePdfRecord {
  key: string; // `${seriesId}::${episodeId}`
  seriesId: string;
  episodeId: string;
  fileName: string;
  pageCount: number;
  totalMinutes: number;
  sizeBytes: number;
  generatedAt: string;
  blob: Blob;
}

const EPISODE_PDF_DB_NAME = 'qubee_fidel_series_pdfs_db';
const EPISODE_PDF_DB_VERSION = 1;
const EPISODE_PDF_STORE = 'episode_pdfs';

function openEpisodePdfDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(EPISODE_PDF_DB_NAME, EPISODE_PDF_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(EPISODE_PDF_STORE)) {
        db.createObjectStore(EPISODE_PDF_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open episode PDF store.'));
  });
}

export async function saveEpisodePdfRecord(record: StoredEpisodePdfRecord): Promise<void> {
  try {
    const db = await openEpisodePdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EPISODE_PDF_STORE, 'readwrite');
      tx.objectStore(EPISODE_PDF_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store episode PDF.'));
    });
    db.close();
  } catch {
    // Non-fatal if IndexedDB quota is unavailable
  }
}

export async function listEpisodePdfsForSeries(
  seriesId: string
): Promise<StoredEpisodePdfRecord[]> {
  try {
    const db = await openEpisodePdfDb();
    const all = await new Promise<StoredEpisodePdfRecord[]>((resolve, reject) => {
      const tx = db.transaction(EPISODE_PDF_STORE, 'readonly');
      const req = tx.objectStore(EPISODE_PDF_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredEpisodePdfRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read episode PDFs.'));
    });
    db.close();
    return all.filter((r) => r.seriesId === seriesId);
  } catch {
    return [];
  }
}

export async function deleteAllPdfsForSeries(seriesId: string): Promise<void> {
  try {
    const existing = await listEpisodePdfsForSeries(seriesId);
    if (!existing.length) return;
    const db = await openEpisodePdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EPISODE_PDF_STORE, 'readwrite');
      const store = tx.objectStore(EPISODE_PDF_STORE);
      for (const rec of existing) {
        store.delete(rec.key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete series PDFs.'));
    });
    db.close();
  } catch {
    // Non-fatal
  }
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 16;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 178mm
const HEADER_BOTTOM_Y = 20;
const FOOTER_TOP_Y = PAGE_H - 16;
const SAFE_BOTTOM_Y = PAGE_H - 22;

const COLOR_OBSIDIAN: [number, number, number] = [11, 17, 32];
const COLOR_SLATE_DARK: [number, number, number] = [30, 41, 59];
const COLOR_SLATE_MID: [number, number, number] = [71, 85, 105];
const COLOR_SLATE_MUTED: [number, number, number] = [100, 116, 139];
const COLOR_SLATE_BORDER: [number, number, number] = [203, 213, 225];
const COLOR_CARD_BG: [number, number, number] = [248, 250, 252];
const COLOR_CARD_ALT: [number, number, number] = [241, 245, 249];
const COLOR_AMBER: [number, number, number] = [217, 119, 6];
const COLOR_AMBER_LIGHT: [number, number, number] = [251, 191, 36];
const COLOR_AMBER_SOFT: [number, number, number] = [254, 243, 199];
const COLOR_TEAL: [number, number, number] = [15, 118, 110];
const COLOR_TEAL_LIGHT: [number, number, number] = [94, 234, 212];
const COLOR_TEAL_SOFT: [number, number, number] = [240, 253, 250];
const COLOR_WHITE: [number, number, number] = [255, 255, 255];

function sanitizePdfText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function slugifyFileName(title: string): string {
  const safe = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return safe || 'drama-series';
}

function mmPerLine(fontPt: number, multiplier = 1.42): number {
  return fontPt * 0.352778 * multiplier;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderCoverBackdropDataUrl(
  src: string,
  width = 1240,
  height = 1754
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const img = await loadImageElement(src);
  if (!img) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fill deep obsidian base
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, width, height);

  // Place backdrop image smoothly across the top half with cover crop
  const targetH = Math.round(height * 0.62);
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = width / Math.max(1, targetH);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.save();
  ctx.globalAlpha = 0.56;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, targetH);
  ctx.restore();

  // Rich cinematic vertical gradient blending artwork into obsidian cover canvas
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, 'rgba(11, 17, 32, 0.55)');
  grad.addColorStop(0.32, 'rgba(11, 17, 32, 0.68)');
  grad.addColorStop(0.58, 'rgba(11, 17, 32, 0.96)');
  grad.addColorStop(1, 'rgba(11, 17, 32, 1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle amber spotlight glow
  const glow = ctx.createRadialGradient(
    width * 0.22,
    height * 0.42,
    20,
    width * 0.22,
    height * 0.42,
    width * 0.65
  );
  glow.addColorStop(0, 'rgba(217, 119, 6, 0.22)');
  glow.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  return canvas.toDataURL('image/jpeg', 0.86);
}

async function renderPortraitAvatarDataUrl(
  src: string,
  size = 192
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const img = await loadImageElement(src);
  if (!img) return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, size, size);

  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = Math.max(0, (img.height - minSide) * 0.2);

  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  // Subtle warm rim frame
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.7)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  return canvas.toDataURL('image/jpeg', 0.88);
}

interface TocEntry {
  label: string;
  subLabel?: string;
  pageNumber: number;
  indent?: boolean;
}

class SeriesPdfWriter {
  pdf: jsPDF;
  useVectorNoto: boolean;
  y = HEADER_BOTTOM_Y;
  pageSectionLabels = new Map<number, string>();
  currentSection = 'Overview';

  constructor(pdf: jsPDF, useVectorNoto: boolean) {
    this.pdf = pdf;
    this.useVectorNoto = useVectorNoto;
  }

  get currentPage(): number {
    return this.pdf.getNumberOfPages();
  }

  setSection(label: string) {
    this.currentSection = label;
    this.pageSectionLabels.set(this.currentPage, label);
  }

  addPage(section?: string) {
    this.pdf.addPage('a4', 'portrait');
    this.y = HEADER_BOTTOM_Y + 4;
    if (section) {
      this.currentSection = section;
    }
    this.pageSectionLabels.set(this.currentPage, this.currentSection);
  }

  ensureSpace(neededMm: number, section?: string) {
    if (this.y + neededMm > SAFE_BOTTOM_Y) {
      this.addPage(section || this.currentSection);
    }
  }

  wrap(
    text: string,
    maxWidthMm: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic' = 'normal'
  ): string[] {
    const clean = sanitizePdfText(text);
    if (!clean) return [];
    const paragraphs = clean.split('\n');
    const out: string[] = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        out.push('');
        continue;
      }
      const lines = wrapMixedVectorText(
        this.pdf,
        trimmed,
        maxWidthMm,
        fontPt,
        style,
        this.useVectorNoto
      );
      out.push(...lines);
    }
    return out;
  }

  drawText(
    text: string,
    x: number,
    y: number,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic' = 'normal',
    color: [number, number, number] = COLOR_SLATE_DARK,
    align: 'left' | 'right' | 'center' = 'left'
  ) {
    this.pdf.setTextColor(color[0], color[1], color[2]);
    drawMixedVectorLine(
      this.pdf,
      text,
      x,
      y,
      fontPt,
      style,
      this.useVectorNoto,
      align
    );
  }

  measure(
    text: string,
    fontPt: number,
    style: 'normal' | 'bold' | 'italic' = 'normal'
  ): number {
    return measureMixedVectorWidth(
      this.pdf,
      text,
      fontPt,
      style,
      this.useVectorNoto
    );
  }

  drawFlowParagraph(
    text: string,
    opts: {
      x?: number;
      maxWidth?: number;
      fontPt?: number;
      style?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      lineMultiplier?: number;
      gapAfter?: number;
      align?: 'left' | 'center' | 'right';
    } = {}
  ) {
    const x = opts.x ?? MARGIN_X;
    const maxWidth = opts.maxWidth ?? CONTENT_W;
    const fontPt = opts.fontPt ?? 10;
    const style = opts.style ?? 'normal';
    const color = opts.color ?? COLOR_SLATE_DARK;
    const lineH = mmPerLine(fontPt, opts.lineMultiplier ?? 1.44);
    const align = opts.align ?? 'left';
    const lines = this.wrap(text, maxWidth, fontPt, style);
    for (const line of lines) {
      if (!line) {
        this.y += lineH * 0.45;
        continue;
      }
      this.ensureSpace(lineH + 1);
      const drawX =
        align === 'center'
          ? x + maxWidth / 2
          : align === 'right'
            ? x + maxWidth
            : x;
      this.drawText(line, drawX, this.y, fontPt, style, color, align);
      this.y += lineH;
    }
    if (opts.gapAfter) this.y += opts.gapAfter;
  }

  drawSectionHeader(eyebrow: string, title: string, accentColor: [number, number, number] = COLOR_AMBER) {
    this.ensureSpace(22);
    this.pdf.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
    this.pdf.rect(MARGIN_X, this.y - 3, 16, 1.2, 'F');
    this.y += 2;
    this.drawText(eyebrow.toUpperCase(), MARGIN_X, this.y, 7.5, 'bold', accentColor);
    this.y += 7;
    const titleLines = this.wrap(title, CONTENT_W, 18, 'bold');
    for (const ln of titleLines) {
      this.drawText(ln, MARGIN_X, this.y, 18, 'bold', COLOR_OBSIDIAN);
      this.y += 7.5;
    }
    this.pdf.setDrawColor(COLOR_SLATE_BORDER[0], COLOR_SLATE_BORDER[1], COLOR_SLATE_BORDER[2]);
    this.pdf.setLineWidth(0.35);
    this.pdf.line(MARGIN_X, this.y - 1.5, PAGE_W - MARGIN_X, this.y - 1.5);
    this.y += 5;
  }

  drawAccentCard(
    eyebrow: string,
    body: string,
    opts: {
      bg?: [number, number, number];
      accent?: [number, number, number];
      textColor?: [number, number, number];
      eyebrowColor?: [number, number, number];
      bodyFontPt?: number;
      bodyStyle?: 'normal' | 'italic';
      paddingX?: number;
      paddingY?: number;
      gapAfter?: number;
    } = {}
  ) {
    const cleanBody = sanitizePdfText(body);
    if (!cleanBody) return;
    const bg = opts.bg ?? COLOR_CARD_BG;
    const accent = opts.accent ?? COLOR_AMBER;
    const textColor = opts.textColor ?? COLOR_SLATE_DARK;
    const eyebrowColor = opts.eyebrowColor ?? accent;
    const bodyFontPt = opts.bodyFontPt ?? 9.5;
    const bodyStyle = opts.bodyStyle ?? 'normal';
    const px = opts.paddingX ?? 5;
    const py = opts.paddingY ?? 4.5;
    const lineH = mmPerLine(bodyFontPt, 1.42);
    const innerW = CONTENT_W - px * 2 - 2;
    const lines = this.wrap(cleanBody, innerW, bodyFontPt, bodyStyle);

    // If card fits on one page, keep it intact; otherwise let it flow naturally
    const boxH = py * 2 + 5.5 + lines.length * lineH;
    if (boxH <= SAFE_BOTTOM_Y - (HEADER_BOTTOM_Y + 6)) {
      this.ensureSpace(boxH + 2);
      const topY = this.y;
      this.pdf.setFillColor(bg[0], bg[1], bg[2]);
      this.pdf.roundedRect(MARGIN_X, topY, CONTENT_W, boxH, 2, 2, 'F');
      this.pdf.setFillColor(accent[0], accent[1], accent[2]);
      this.pdf.rect(MARGIN_X, topY, 2.2, boxH, 'F');

      this.drawText(eyebrow.toUpperCase(), MARGIN_X + px + 1.5, topY + py + 1.8, 7.2, 'bold', eyebrowColor);
      let cursorY = topY + py + 6.5;
      for (const ln of lines) {
        if (!ln) {
          cursorY += lineH * 0.45;
          continue;
        }
        this.drawText(ln, MARGIN_X + px + 1.5, cursorY, bodyFontPt, bodyStyle, textColor);
        cursorY += lineH;
      }
      this.y = topY + boxH + (opts.gapAfter ?? 4);
      return;
    }

    // Overflow fallback for exceptionally long content
    this.ensureSpace(14);
    this.drawText(eyebrow.toUpperCase(), MARGIN_X, this.y, 7.5, 'bold', eyebrowColor);
    this.y += 5;
    this.drawFlowParagraph(cleanBody, {
      fontPt: bodyFontPt,
      style: bodyStyle,
      color: textColor,
      gapAfter: opts.gapAfter ?? 4,
    });
  }
}

function drawCharacterCard(
  w: SeriesPdfWriter,
  char: DramaCharacterProfile,
  avatarDataUrl: string | null
) {
  const padX = 5;
  const padY = 4.5;
  const avatarSize = avatarDataUrl ? 18 : 0;
  const textX = avatarDataUrl ? MARGIN_X + padX + avatarSize + 4 : MARGIN_X + padX;
  const textW = CONTENT_W - (textX - MARGIN_X) - padX;

  const summaryText = char.currentState
    ? `Arc: ${char.arcSummary}\nCurrent State: ${char.currentState}`
    : char.arcSummary;
  const extraParts: string[] = [];
  if (char.secretOrFlaw) extraParts.push(`Secret / Flaw: ${char.secretOrFlaw}`);
  if (char.relationshipShift) extraParts.push(`Relationship Shift: ${char.relationshipShift}`);

  const mainLines = w.wrap(summaryText, textW, 8.8, 'normal');
  const extraLines = extraParts.length
    ? w.wrap(extraParts.join('  ·  '), textW, 8.1, 'italic')
    : [];

  const mainLineH = mmPerLine(8.8, 1.38);
  const extraLineH = mmPerLine(8.1, 1.35);

  const headerH = 10.5;
  const bodyH =
    mainLines.reduce((acc, l) => acc + (l ? mainLineH : mainLineH * 0.4), 0) +
    (extraLines.length ? extraLines.length * extraLineH + 1.5 : 0);
  const cardH = Math.max(avatarSize + padY * 2, padY * 2 + headerH + bodyH);

  w.ensureSpace(cardH + 3);
  const topY = w.y;

  w.pdf.setFillColor(COLOR_CARD_BG[0], COLOR_CARD_BG[1], COLOR_CARD_BG[2]);
  w.pdf.setDrawColor(COLOR_SLATE_BORDER[0], COLOR_SLATE_BORDER[1], COLOR_SLATE_BORDER[2]);
  w.pdf.setLineWidth(0.28);
  w.pdf.roundedRect(MARGIN_X, topY, CONTENT_W, cardH, 2.2, 2.2, 'FD');

  // Left accent bar by gender tint
  const barColor: [number, number, number] =
    char.gender === 'female' ? COLOR_AMBER : COLOR_TEAL;
  w.pdf.setFillColor(barColor[0], barColor[1], barColor[2]);
  w.pdf.rect(MARGIN_X, topY, 2, cardH, 'F');

  if (avatarDataUrl) {
    try {
      w.pdf.addImage(avatarDataUrl, 'JPEG', MARGIN_X + padX, topY + padY, avatarSize, avatarSize);
    } catch {
      // Skip portrait cleanly if image decode fails
    }
  }

  // Name & Voice Talent
  w.drawText(sanitizePdfText(char.name), textX, topY + padY + 3.8, 11.2, 'bold', COLOR_OBSIDIAN);
  const voiceBadge = `VOICE: ${char.voiceName.toUpperCase()}`;
  const badgeW = w.measure(voiceBadge, 6.8, 'bold') + 4;
  w.pdf.setFillColor(COLOR_OBSIDIAN[0], COLOR_OBSIDIAN[1], COLOR_OBSIDIAN[2]);
  w.pdf.roundedRect(MARGIN_X + CONTENT_W - padX - badgeW, topY + padY, badgeW, 5.2, 1, 1, 'F');
  w.drawText(
    voiceBadge,
    MARGIN_X + CONTENT_W - padX - badgeW / 2,
    topY + padY + 3.5,
    6.8,
    'bold',
    COLOR_AMBER_LIGHT,
    'center'
  );

  // Role & Age meta
  w.drawText(
    `${sanitizePdfText(char.role)}  ·  ${char.ageGroup.toUpperCase()}  ·  ${char.gender.toUpperCase()}`,
    textX,
    topY + padY + 8,
    7.6,
    'bold',
    barColor
  );

  let cursorY = topY + padY + headerH + 2;
  for (const ln of mainLines) {
    if (!ln) {
      cursorY += mainLineH * 0.4;
      continue;
    }
    w.drawText(ln, textX, cursorY, 8.8, 'normal', COLOR_SLATE_DARK);
    cursorY += mainLineH;
  }
  if (extraLines.length) {
    cursorY += 1.2;
    for (const ln of extraLines) {
      w.drawText(ln, textX, cursorY, 8.1, 'italic', COLOR_SLATE_MID);
      cursorY += extraLineH;
    }
  }

  w.y = topY + cardH + 3.5;
}

function drawEpisodeBlock(w: SeriesPdfWriter, series: DramaSeries, episode: DramaEpisode) {
  const epCode = `S${String(episode.seasonNumber).padStart(2, '0')}E${String(
    episode.episodeNumber
  ).padStart(2, '0')}`;
  const sectionLabel = `${epCode} · ${sanitizePdfText(episode.title)}`;

  w.addPage(sectionLabel);

  // Episode Obsidian Banner
  const loglineLines = w.wrap(episode.logline, CONTENT_W - 14, 9.5, 'italic');
  const titleLines = w.wrap(episode.title, CONTENT_W - 14, 17, 'bold');
  const bannerH = 22 + titleLines.length * 7 + loglineLines.length * 4.7;
  const topY = w.y - 2;

  w.pdf.setFillColor(COLOR_OBSIDIAN[0], COLOR_OBSIDIAN[1], COLOR_OBSIDIAN[2]);
  w.pdf.roundedRect(MARGIN_X, topY, CONTENT_W, bannerH, 2.5, 2.5, 'F');
  w.pdf.setFillColor(COLOR_AMBER[0], COLOR_AMBER[1], COLOR_AMBER[2]);
  w.pdf.rect(MARGIN_X, topY, CONTENT_W, 2, 'F');

  w.drawText(
    `${sanitizePdfText(series.title).toUpperCase()}  ·  ${epCode}`,
    MARGIN_X + 7,
    topY + 9,
    8,
    'bold',
    COLOR_AMBER_LIGHT
  );
  const metaRight = `${episode.estimatedMinutes} MIN  ·  ${episode.scenes.length} SCENES`;
  w.drawText(metaRight, MARGIN_X + CONTENT_W - 7, topY + 9, 7.6, 'bold', COLOR_TEAL_LIGHT, 'right');

  let cy = topY + 17;
  for (const ln of titleLines) {
    w.drawText(ln, MARGIN_X + 7, cy, 17, 'bold', COLOR_WHITE);
    cy += 7;
  }
  cy += 1;
  for (const ln of loglineLines) {
    w.drawText(ln, MARGIN_X + 7, cy, 9.5, 'italic', [203, 213, 225]);
    cy += 4.7;
  }

  w.y = topY + bannerH + 6;

  // Previously On & Cold Open Hook
  if (episode.previouslyOn) {
    w.drawAccentCard('Previously On...', episode.previouslyOn, {
      bg: COLOR_TEAL_SOFT,
      accent: COLOR_TEAL,
      eyebrowColor: COLOR_TEAL,
      bodyFontPt: 9.2,
      bodyStyle: 'italic',
      gapAfter: 4,
    });
  }
  if (episode.coldOpenHook) {
    w.drawAccentCard('Cold Open Hook', episode.coldOpenHook, {
      bg: COLOR_AMBER_SOFT,
      accent: COLOR_AMBER,
      eyebrowColor: COLOR_AMBER,
      bodyFontPt: 9.2,
      gapAfter: 5,
    });
  }

  // Scenes
  for (const scene of episode.scenes) {
    const slugText = `SCENE ${String(scene.sceneNumber).padStart(2, '0')}  ·  ${sanitizePdfText(
      scene.slugline || `${scene.location} — ${scene.timeOfDay}`
    )}`;
    const slugLines = w.wrap(slugText, CONTENT_W - 8, 9.3, 'bold');
    const slugH = 5 + slugLines.length * 4.5;

    // Ensure slugline + at least a couple lines of scene content stay together
    w.ensureSpace(slugH + 22, sectionLabel);

    w.pdf.setFillColor(COLOR_SLATE_DARK[0], COLOR_SLATE_DARK[1], COLOR_SLATE_DARK[2]);
    w.pdf.roundedRect(MARGIN_X, w.y, CONTENT_W, slugH, 1.2, 1.2, 'F');
    w.pdf.setFillColor(COLOR_AMBER[0], COLOR_AMBER[1], COLOR_AMBER[2]);
    w.pdf.rect(MARGIN_X, w.y, 1.8, slugH, 'F');

    let sy = w.y + 5.2;
    for (const ln of slugLines) {
      w.drawText(ln, MARGIN_X + 4.5, sy, 9.3, 'bold', COLOR_WHITE);
      sy += 4.5;
    }
    w.y += slugH + 2.8;

    // Direction strip (lighting, camera, sound/music)
    const dirParts: string[] = [];
    if (scene.lightingMood) dirParts.push(`Lighting: ${scene.lightingMood}`);
    if (scene.cameraDirection) dirParts.push(`Camera: ${scene.cameraDirection}`);
    if (scene.soundAndMusicCue) dirParts.push(`Sound & Music: ${scene.soundAndMusicCue}`);
    if (dirParts.length > 0) {
      const dirText = dirParts.join('  |  ');
      const dirLines = w.wrap(dirText, CONTENT_W - 6, 7.6, 'italic');
      const dirLineH = mmPerLine(7.6, 1.35);
      const dirBoxH = dirLines.length * dirLineH + 3.2;
      w.ensureSpace(dirBoxH + 4, sectionLabel);
      w.pdf.setFillColor(COLOR_CARD_ALT[0], COLOR_CARD_ALT[1], COLOR_CARD_ALT[2]);
      w.pdf.rect(MARGIN_X, w.y - 1.2, CONTENT_W, dirBoxH, 'F');
      let dy = w.y + 2.3;
      for (const ln of dirLines) {
        w.drawText(ln, MARGIN_X + 3, dy, 7.6, 'italic', COLOR_SLATE_MID);
        dy += dirLineH;
      }
      w.y += dirBoxH + 2.2;
    }

    if (scene.actionSummary) {
      w.drawFlowParagraph(scene.actionSummary, {
        fontPt: 9.1,
        style: 'italic',
        color: COLOR_SLATE_MID,
        gapAfter: 2.2,
      });
    }

    // Screenplay Beats
    for (const beat of scene.beats) {
      if (beat.type === 'dialogue') {
        const speakerLabel = sanitizePdfText(beat.speaker || 'CHARACTER').toUpperCase();
        const paren = beat.parenthetical
          ? `(${sanitizePdfText(beat.parenthetical)})`
          : beat.emotion
            ? `(${sanitizePdfText(beat.emotion)})`
            : '';
        const dialW = CONTENT_W - 44;
        const dialX = MARGIN_X + 22;
        const dialLines = w.wrap(beat.text, dialW, 9.6, 'normal');
        const estH = 5.5 + (paren ? 4.2 : 0) + dialLines.length * mmPerLine(9.6, 1.38);
        w.ensureSpace(Math.min(estH + 2, 30), sectionLabel);

        w.drawText(speakerLabel, PAGE_W / 2, w.y + 1, 8.6, 'bold', COLOR_OBSIDIAN, 'center');
        w.y += 4.6;
        if (paren) {
          w.drawText(paren, PAGE_W / 2, w.y, 7.9, 'italic', COLOR_SLATE_MUTED, 'center');
          w.y += 4.0;
        }
        w.drawFlowParagraph(beat.text, {
          x: dialX,
          maxWidth: dialW,
          fontPt: 9.6,
          style: 'normal',
          color: COLOR_SLATE_DARK,
          align: 'center',
          lineMultiplier: 1.38,
          gapAfter: 2.8,
        });
      } else if (beat.type === 'voiceover') {
        const voW = CONTENT_W - 14;
        const voX = MARGIN_X + 6;
        const voLines = w.wrap(beat.text, voW, 9.2, 'italic');
        const voH = 4 + voLines.length * mmPerLine(9.2, 1.4);
        w.ensureSpace(Math.min(voH + 3, 28), sectionLabel);

        const startY = w.y - 2;
        w.drawText(
          `${sanitizePdfText(beat.speaker || 'NARRATOR').toUpperCase()} (V.O.)`,
          voX,
          w.y + 1,
          7.6,
          'bold',
          COLOR_TEAL
        );
        w.y += 4.8;
        for (const ln of voLines) {
          if (!ln) {
            w.y += 2;
            continue;
          }
          w.ensureSpace(5, sectionLabel);
          w.drawText(ln, voX, w.y, 9.2, 'italic', COLOR_SLATE_DARK);
          w.y += mmPerLine(9.2, 1.4);
        }
        const barEndY = w.y - 2;
        if (barEndY > startY) {
          w.pdf.setFillColor(COLOR_TEAL[0], COLOR_TEAL[1], COLOR_TEAL[2]);
          w.pdf.rect(MARGIN_X + 2, startY, 1.3, barEndY - startY, 'F');
        }
        w.y += 2.6;
      } else if (beat.type === 'cue') {
        w.ensureSpace(7, sectionLabel);
        w.drawFlowParagraph(`▸ ${sanitizePdfText(beat.text).toUpperCase()}`, {
          fontPt: 7.9,
          style: 'bold',
          color: COLOR_AMBER,
          gapAfter: 2.2,
        });
      } else {
        w.drawFlowParagraph(beat.text, {
          fontPt: 9.4,
          style: 'normal',
          color: COLOR_SLATE_DARK,
          lineMultiplier: 1.42,
          gapAfter: 2.6,
        });
      }
    }

    w.y += 3.5;
  }

  // Episode Wrap: Cliffhanger & Bridge
  w.y += 2;
  if (episode.cliffhangerEnding) {
    w.drawAccentCard('Cliffhanger Ending', episode.cliffhangerEnding, {
      bg: COLOR_OBSIDIAN,
      accent: COLOR_AMBER_LIGHT,
      eyebrowColor: COLOR_AMBER_LIGHT,
      textColor: COLOR_WHITE,
      bodyFontPt: 9.5,
      gapAfter: 3.5,
    });
  }
  if (episode.nextEpisodeBridge) {
    w.drawAccentCard('Next Episode Bridge', episode.nextEpisodeBridge, {
      bg: COLOR_TEAL_SOFT,
      accent: COLOR_TEAL,
      eyebrowColor: COLOR_TEAL,
      bodyFontPt: 9.0,
      bodyStyle: 'italic',
      gapAfter: 3.5,
    });
  }
  if (episode.episodeSummary) {
    w.drawAccentCard('Episode Summary', episode.episodeSummary, {
      bg: COLOR_CARD_BG,
      accent: COLOR_SLATE_MID,
      eyebrowColor: COLOR_SLATE_MID,
      bodyFontPt: 8.8,
      gapAfter: 3.5,
    });
  }

  // Episode Continuity Ledger
  const hasThreads =
    (episode.resolvedThreads?.length ?? 0) > 0 ||
    (episode.newThreads?.length ?? 0) > 0 ||
    (episode.updatedCharacterArcs?.length ?? 0) > 0;
  if (hasThreads) {
    w.ensureSpace(22, sectionLabel);
    w.drawText('EPISODE CONTINUITY NOTES', MARGIN_X, w.y + 1, 7.6, 'bold', COLOR_AMBER);
    w.y += 5;
    if (episode.resolvedThreads?.length) {
      w.drawFlowParagraph(`Resolved: ${episode.resolvedThreads.join(' · ')}`, {
        fontPt: 8.3,
        color: COLOR_TEAL,
        gapAfter: 1.8,
      });
    }
    if (episode.newThreads?.length) {
      w.drawFlowParagraph(`New Threads Opened: ${episode.newThreads.join(' · ')}`, {
        fontPt: 8.3,
        color: COLOR_SLATE_DARK,
        gapAfter: 1.8,
      });
    }
    if (episode.updatedCharacterArcs?.length) {
      for (const arc of episode.updatedCharacterArcs) {
        const line = `${arc.name}: ${arc.currentState}${
          arc.relationshipShift ? ` (${arc.relationshipShift})` : ''
        }`;
        w.drawFlowParagraph(`• ${line}`, {
          x: MARGIN_X + 2,
          maxWidth: CONTENT_W - 2,
          fontPt: 8.2,
          color: COLOR_SLATE_MID,
          gapAfter: 1.2,
        });
      }
    }
  }
}

function drawRunningChrome(w: SeriesPdfWriter, series: DramaSeries, totalPages: number) {
  for (let p = 2; p <= totalPages; p++) {
    w.pdf.setPage(p);
    const secLabel = w.pageSectionLabels.get(p) || 'Presentation Dossier';

    // Top Header
    w.pdf.setDrawColor(COLOR_AMBER[0], COLOR_AMBER[1], COLOR_AMBER[2]);
    w.pdf.setLineWidth(0.35);
    w.pdf.line(MARGIN_X, 13.5, PAGE_W - MARGIN_X, 13.5);
    w.drawText(sanitizePdfText(series.title).toUpperCase(), MARGIN_X, 11.2, 7.2, 'bold', COLOR_OBSIDIAN);
    w.drawText(secLabel, PAGE_W - MARGIN_X, 11.2, 7.2, 'normal', COLOR_SLATE_MUTED, 'right');

    // Bottom Footer
    w.pdf.setDrawColor(COLOR_SLATE_BORDER[0], COLOR_SLATE_BORDER[1], COLOR_SLATE_BORDER[2]);
    w.pdf.setLineWidth(0.25);
    w.pdf.line(MARGIN_X, FOOTER_TOP_Y, PAGE_W - MARGIN_X, FOOTER_TOP_Y);
    w.drawText(
      'Film & Drama Series Complete Presentation Dossier',
      MARGIN_X,
      FOOTER_TOP_Y + 4.8,
      7.2,
      'italic',
      COLOR_SLATE_MUTED
    );
    w.drawText(
      `Page ${p} of ${totalPages}`,
      PAGE_W - MARGIN_X,
      FOOTER_TOP_Y + 4.8,
      7.2,
      'bold',
      COLOR_SLATE_DARK,
      'right'
    );
  }
}

export async function generateDramaSeriesPresentationPdf(
  series: DramaSeries,
  options: GenerateDramaSeriesPdfOptions = {}
): Promise<DramaSeriesPdfResult> {
  const fontsLoaded = await ensureVectorPrintFontsLoaded();

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const useVectorNoto = fontsLoaded && applyVectorPrintFontsToPdf(pdf);
  const w = new SeriesPdfWriter(pdf, useVectorNoto);

  const sortedEpisodes = [...series.episodes].sort((a, b) =>
    a.seasonNumber !== b.seasonNumber
      ? a.seasonNumber - b.seasonNumber
      : a.episodeNumber - b.episodeNumber
  );

  const selectedEpisodes = options.episodeId
    ? sortedEpisodes.filter((e) => e.id === options.episodeId)
    : sortedEpisodes;

  const isSingleEpisode = Boolean(options.episodeId && selectedEpisodes.length === 1);
  const totalMinutes = selectedEpisodes.reduce((sum, e) => sum + (e.estimatedMinutes || 0), 0);
  const totalScenes = selectedEpisodes.reduce((sum, e) => sum + (e.scenes?.length || 0), 0);
  const langLabel = LANGUAGE_LABELS[series.language] || series.language.toUpperCase();
  const generatedAt = new Date().toISOString();
  const formattedDate = new Date(generatedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Pre-render visual assets gracefully in parallel
  const coverBackdropSrc =
    selectedEpisodes[0]?.scenes?.[0]?.backdropHint === 'evening'
      ? DRAMA_BACKDROPS.evening
      : DRAMA_BACKDROPS.highlands;
  const [coverBg, maleAvatar, femaleAvatar] = await Promise.all([
    renderCoverBackdropDataUrl(coverBackdropSrc),
    renderPortraitAvatarDataUrl(DRAMA_PORTRAITS.male),
    renderPortraitAvatarDataUrl(DRAMA_PORTRAITS.female),
  ]);

  // ── PAGE 1: FULL-BLEED CINEMA PRESENTATION COVER ──────────────────────────────
  if (coverBg) {
    try {
      pdf.addImage(coverBg, 'JPEG', 0, 0, PAGE_W, PAGE_H);
    } catch {
      pdf.setFillColor(COLOR_OBSIDIAN[0], COLOR_OBSIDIAN[1], COLOR_OBSIDIAN[2]);
      pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
    }
  } else {
    pdf.setFillColor(COLOR_OBSIDIAN[0], COLOR_OBSIDIAN[1], COLOR_OBSIDIAN[2]);
    pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
  }

  // Top gold accent strip & studio eyebrow
  pdf.setFillColor(COLOR_AMBER[0], COLOR_AMBER[1], COLOR_AMBER[2]);
  pdf.rect(MARGIN_X, 24, 24, 1.8, 'F');
  w.drawText(
    isSingleEpisode
      ? 'EPISODE SCREENPLAY & PRESENTATION DOSSIER'
      : 'COMPLETE SERIES FILM & DRAMA PRESENTATION',
    MARGIN_X,
    33,
    8.5,
    'bold',
    COLOR_AMBER_LIGHT
  );

  // Main Cover Title
  let coverY = 122;
  const coverTitleText = isSingleEpisode
    ? `${series.title}`
    : series.bible.seriesTitle || series.title;
  const coverTitleLines = w.wrap(coverTitleText, CONTENT_W, 30, 'bold');
  for (const ln of coverTitleLines.slice(0, 4)) {
    w.drawText(ln, MARGIN_X, coverY, 30, 'bold', COLOR_WHITE);
    coverY += 12.2;
  }

  if (isSingleEpisode && selectedEpisodes[0]) {
    const ep = selectedEpisodes[0];
    const epCode = `S${String(ep.seasonNumber).padStart(2, '0')}E${String(
      ep.episodeNumber
    ).padStart(2, '0')}`;
    coverY += 2;
    w.drawText(`${epCode} — ${ep.title}`, MARGIN_X, coverY, 15, 'bold', COLOR_AMBER_LIGHT);
    coverY += 9;
  }

  if (series.bible.tagline) {
    const tagLines = w.wrap(series.bible.tagline, CONTENT_W - 10, 12.5, 'italic');
    coverY += 1;
    for (const ln of tagLines.slice(0, 3)) {
      w.drawText(ln, MARGIN_X, coverY, 12.5, 'italic', [226, 232, 240]);
      coverY += 6.2;
    }
  }

  // Cover Metadata Grid
  const metaTopY = Math.max(coverY + 12, 184);
  pdf.setDrawColor(COLOR_AMBER[0], COLOR_AMBER[1], COLOR_AMBER[2]);
  pdf.setLineWidth(0.4);
  pdf.line(MARGIN_X, metaTopY, PAGE_W - MARGIN_X, metaTopY);

  const metaItems: Array<[string, string]> = [
    ['GENRE', series.genre],
    ['TONE', series.tone],
    ['ERA & SETTING', series.eraSetting],
    ['LANGUAGE', langLabel],
  ];
  const colW = CONTENT_W / 2;
  metaItems.forEach(([label, value], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const mx = MARGIN_X + col * colW;
    const my = metaTopY + 9 + row * 16;
    w.drawText(label, mx, my, 7.2, 'bold', COLOR_AMBER_LIGHT);
    const valLines = w.wrap(value, colW - 6, 9.6, 'normal');
    w.drawText(valLines[0] || '', mx, my + 5.2, 9.6, 'normal', COLOR_WHITE);
  });

  // KPI Strip
  const kpiY = metaTopY + 46;
  const kpis: Array<[string, string]> = isSingleEpisode
    ? [
        ['EPISODE', `S${selectedEpisodes[0].seasonNumber}E${selectedEpisodes[0].episodeNumber}`],
        ['SCENES', String(totalScenes)],
        ['RUNTIME', `${totalMinutes} min`],
        ['CAST', String(series.bible.characters.length)],
      ]
    : [
        ['SEASONS', String(series.currentSeason)],
        ['EPISODES', String(selectedEpisodes.length)],
        ['SCENES', String(totalScenes)],
        ['EST. RUNTIME', `${totalMinutes} min`],
      ];
  const kpiW = (CONTENT_W - 9) / 4;
  kpis.forEach(([label, value], idx) => {
    const kx = MARGIN_X + idx * (kpiW + 3);
    pdf.setFillColor(20, 29, 49);
    pdf.setDrawColor(71, 85, 105);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(kx, kpiY, kpiW, 20, 2, 2, 'FD');
    w.drawText(label, kx + kpiW / 2, kpiY + 7, 6.8, 'bold', COLOR_TEAL_LIGHT, 'center');
    w.drawText(value, kx + kpiW / 2, kpiY + 14.8, 12.5, 'bold', COLOR_WHITE, 'center');
  });

  // Cover Footer
  w.drawText(
    options.presenterLabel || 'Qubee & Fidel Studio · Autonomous Cinema Production Suite',
    MARGIN_X,
    PAGE_H - 18,
    8.2,
    'bold',
    COLOR_SLATE_BORDER
  );
  w.drawText(
    `Prepared ${formattedDate}`,
    PAGE_W - MARGIN_X,
    PAGE_H - 18,
    8.2,
    'normal',
    COLOR_SLATE_MUTED,
    'right'
  );

  // ── PAGE 2: EXECUTIVE OVERVIEW & TABLE OF CONTENTS ────────────────────────────
  const tocEntries: TocEntry[] = [];
  w.addPage('Contents & Overview');
  const tocPageNumber = w.currentPage;

  w.drawSectionHeader('Executive Summary', 'Table of Contents');
  // Reserve clean vertical space for TOC entries filled after all sections render
  const maxTocRows = Math.min(20, 4 + selectedEpisodes.length);
  const tocStartY = w.y + 1;
  const tocRowH = 6.2;
  w.y = tocStartY + Math.max(24, maxTocRows * tocRowH + 8);

  w.drawSectionHeader('Series Concept', 'Overview & Creative Vision');
  tocEntries.push({ label: 'Overview & Creative Vision', pageNumber: w.currentPage });

  w.drawAccentCard('Logline', series.bible.logline || series.premise, {
    bg: COLOR_AMBER_SOFT,
    accent: COLOR_AMBER,
    eyebrowColor: COLOR_AMBER,
    bodyFontPt: 9.8,
  });

  if (series.premise && series.premise !== series.bible.logline) {
    w.drawAccentCard('Original Premise', series.premise, {
      bg: COLOR_CARD_BG,
      accent: COLOR_SLATE_DARK,
      eyebrowColor: COLOR_SLATE_MID,
      bodyFontPt: 9.3,
    });
  }

  if (series.bible.seasonArc) {
    w.drawAccentCard('Season Arc', series.bible.seasonArc, {
      bg: COLOR_TEAL_SOFT,
      accent: COLOR_TEAL,
      eyebrowColor: COLOR_TEAL,
      bodyFontPt: 9.4,
    });
  }

  if (series.bible.worldSetting) {
    w.drawAccentCard('World Setting', series.bible.worldSetting, {
      bg: COLOR_CARD_BG,
      accent: COLOR_SLATE_MID,
      eyebrowColor: COLOR_SLATE_MID,
      bodyFontPt: 9.1,
    });
  }

  if (series.bible.visualStyle) {
    w.drawAccentCard('Visual Style & Cinematography', series.bible.visualStyle, {
      bg: COLOR_CARD_BG,
      accent: COLOR_AMBER,
      eyebrowColor: COLOR_AMBER,
      bodyFontPt: 9.1,
    });
  }

  if (series.bible.themeMotifs?.length) {
    w.drawAccentCard('Core Themes & Motifs', series.bible.themeMotifs.join('   •   '), {
      bg: COLOR_CARD_ALT,
      accent: COLOR_TEAL,
      eyebrowColor: COLOR_TEAL,
      bodyFontPt: 9.0,
    });
  }

  // ── CAST & CHARACTER ENSEMBLE ─────────────────────────────────────────────────
  if (series.bible.characters.length > 0) {
    w.addPage('Cast & Character Ensemble');
    tocEntries.push({
      label: `Cast & Character Ensemble (${series.bible.characters.length})`,
      pageNumber: w.currentPage,
    });
    w.drawSectionHeader(
      'Character Bible',
      'Ensemble Cast & Voice Assignments',
      COLOR_TEAL
    );
    for (const ch of series.bible.characters) {
      drawCharacterCard(w, ch, ch.gender === 'female' ? femaleAvatar : maleAvatar);
    }
  }

  // ── SEASON ROADMAP & CONTINUITY LEDGER ────────────────────────────────────────
  if (!isSingleEpisode) {
    w.addPage('Season Roadmap & Continuity');
    tocEntries.push({
      label: 'Season Roadmap & Story Continuity',
      pageNumber: w.currentPage,
    });
    w.drawSectionHeader(
      `Season ${series.currentSeason} Architecture`,
      'Episode Roadmap & Continuity Ledger'
    );

    if (series.bible.episodeRoadmap.length > 0) {
      // Table header
      w.ensureSpace(14);
      pdf.setFillColor(COLOR_OBSIDIAN[0], COLOR_OBSIDIAN[1], COLOR_OBSIDIAN[2]);
      pdf.rect(MARGIN_X, w.y, CONTENT_W, 8, 'F');
      w.drawText('EP', MARGIN_X + 3, w.y + 5.2, 7.2, 'bold', COLOR_AMBER_LIGHT);
      w.drawText('EPISODE TITLE & PREMISE', MARGIN_X + 16, w.y + 5.2, 7.2, 'bold', COLOR_AMBER_LIGHT);
      w.drawText('ARC TURN', MARGIN_X + 118, w.y + 5.2, 7.2, 'bold', COLOR_AMBER_LIGHT);
      w.drawText('STATUS', PAGE_W - MARGIN_X - 3, w.y + 5.2, 7.2, 'bold', COLOR_AMBER_LIGHT, 'right');
      w.y += 8;

      const writtenSet = new Set(
        sortedEpisodes
          .filter((e) => e.seasonNumber === series.currentSeason)
          .map((e) => e.episodeNumber)
      );

      series.bible.episodeRoadmap.forEach((plan, idx) => {
        const titleLines = w.wrap(plan.title, 96, 8.6, 'bold');
        const premLines = w.wrap(plan.premise, 96, 8.0, 'normal');
        const turnLines = w.wrap(plan.arcTurn, 42, 7.8, 'italic');
        const rowH = Math.max(
          11,
          5 +
            Math.max(
              titleLines.length * 4 + premLines.length * 3.6,
              turnLines.length * 3.6
            )
        );
        w.ensureSpace(rowH + 1);
        const ry = w.y;
        const isWritten = writtenSet.has(plan.episodeNumber);
        pdf.setFillColor(
          idx % 2 === 0 ? COLOR_WHITE[0] : COLOR_CARD_BG[0],
          idx % 2 === 0 ? COLOR_WHITE[1] : COLOR_CARD_BG[1],
          idx % 2 === 0 ? COLOR_WHITE[2] : COLOR_CARD_BG[2]
        );
        pdf.setDrawColor(COLOR_SLATE_BORDER[0], COLOR_SLATE_BORDER[1], COLOR_SLATE_BORDER[2]);
        pdf.setLineWidth(0.2);
        pdf.rect(MARGIN_X, ry, CONTENT_W, rowH, 'FD');

        w.drawText(
          `E${String(plan.episodeNumber).padStart(2, '0')}`,
          MARGIN_X + 3,
          ry + 5.4,
          8.2,
          'bold',
          COLOR_OBSIDIAN
        );

        let ly = ry + 4.8;
        for (const ln of titleLines) {
          w.drawText(ln, MARGIN_X + 16, ly, 8.6, 'bold', COLOR_OBSIDIAN);
          ly += 4;
        }
        for (const ln of premLines) {
          w.drawText(ln, MARGIN_X + 16, ly, 8.0, 'normal', COLOR_SLATE_MID);
          ly += 3.6;
        }

        let ty = ry + 4.8;
        for (const ln of turnLines) {
          w.drawText(ln, MARGIN_X + 118, ty, 7.8, 'italic', COLOR_SLATE_DARK);
          ty += 3.6;
        }

        w.drawText(
          isWritten ? 'WRITTEN' : 'PLANNED',
          PAGE_W - MARGIN_X - 3,
          ry + 5.4,
          7.0,
          'bold',
          isWritten ? COLOR_TEAL : COLOR_SLATE_MUTED,
          'right'
        );

        w.y = ry + rowH;
      });
      w.y += 6;
    }

    // Open & Resolved Threads
    if (series.unresolvedThreads.length > 0) {
      w.drawAccentCard(
        `Open Continuation Threads (${series.unresolvedThreads.length})`,
        series.unresolvedThreads.map((t) => `• ${t}`).join('\n'),
        {
          bg: COLOR_AMBER_SOFT,
          accent: COLOR_AMBER,
          eyebrowColor: COLOR_AMBER,
          bodyFontPt: 8.8,
        }
      );
    }
    if (series.resolvedThreads.length > 0) {
      w.drawAccentCard(
        `Resolved Story Threads (${series.resolvedThreads.length})`,
        series.resolvedThreads.map((t) => `✓ ${t}`).join('\n'),
        {
          bg: COLOR_TEAL_SOFT,
          accent: COLOR_TEAL,
          eyebrowColor: COLOR_TEAL,
          bodyFontPt: 8.8,
        }
      );
    }
  }

  // ── EPISODE SCREENPLAYS ───────────────────────────────────────────────────────
  for (const episode of selectedEpisodes) {
    const epCode = `S${String(episode.seasonNumber).padStart(2, '0')}E${String(
      episode.episodeNumber
    ).padStart(2, '0')}`;
    const expectedPage = w.currentPage + 1;
    tocEntries.push({
      label: `${epCode} — ${episode.title}`,
      subLabel: `${episode.estimatedMinutes} min · ${episode.scenes.length} scenes`,
      pageNumber: expectedPage,
      indent: true,
    });
    drawEpisodeBlock(w, series, episode);
  }

  // ── STAMP ACCURATE TABLE OF CONTENTS ON PAGE 2 ────────────────────────────────
  pdf.setPage(tocPageNumber);
  let tocY = tocStartY;
  const displayedToc = tocEntries.slice(0, maxTocRows);
  for (const entry of displayedToc) {
    const xStart = entry.indent ? MARGIN_X + 6 : MARGIN_X;
    const isSub = Boolean(entry.indent);
    const labelText = entry.subLabel
      ? `${sanitizePdfText(entry.label)}  (${entry.subLabel})`
      : sanitizePdfText(entry.label);
    const maxLabelW = CONTENT_W - (xStart - MARGIN_X) - 18;
    const tocFontPt = isSub ? 8.8 : 9.6;
    const tocStyle = isSub ? 'normal' : 'bold';
    let truncated = labelText;
    if (w.measure(truncated, tocFontPt, tocStyle) > maxLabelW) {
      let cut = labelText;
      while (cut.length > 4 && w.measure(`${cut}…`, tocFontPt, tocStyle) > maxLabelW) {
        cut = cut.slice(0, -1).trimEnd();
      }
      truncated = `${cut}…`;
    }

    w.drawText(
      truncated,
      xStart,
      tocY,
      isSub ? 8.8 : 9.6,
      isSub ? 'normal' : 'bold',
      isSub ? COLOR_SLATE_DARK : COLOR_OBSIDIAN
    );
    w.drawText(
      String(entry.pageNumber),
      PAGE_W - MARGIN_X,
      tocY,
      isSub ? 8.8 : 9.6,
      'bold',
      isSub ? COLOR_TEAL : COLOR_AMBER,
      'right'
    );
    // Dotted leader line
    const lblW = w.measure(truncated, isSub ? 8.8 : 9.6, isSub ? 'normal' : 'bold');
    const dotStart = xStart + lblW + 3;
    const dotEnd = PAGE_W - MARGIN_X - 10;
    if (dotEnd > dotStart) {
      pdf.setDrawColor(COLOR_SLATE_BORDER[0], COLOR_SLATE_BORDER[1], COLOR_SLATE_BORDER[2]);
      pdf.setLineWidth(0.2);
      pdf.setLineDashPattern([0.7, 1.3], 0);
      pdf.line(dotStart, tocY - 0.8, dotEnd, tocY - 0.8);
      pdf.setLineDashPattern([], 0);
    }
    tocY += tocRowH;
  }
  if (tocEntries.length > displayedToc.length) {
    w.drawText(
      `+ ${tocEntries.length - displayedToc.length} additional episodes included in this dossier`,
      MARGIN_X + 6,
      tocY + 1,
      8.2,
      'italic',
      COLOR_SLATE_MUTED
    );
  }

  // ── STAMP RUNNING HEADERS & FOOTERS ───────────────────────────────────────────
  const totalPages = pdf.getNumberOfPages();
  drawRunningChrome(w, series, totalPages);

  const blob = pdf.output('blob');
  const baseSlug = slugifyFileName(series.title);
  const fileName = isSingleEpisode && selectedEpisodes[0]
    ? `${baseSlug}-S${String(selectedEpisodes[0].seasonNumber).padStart(2, '0')}E${String(
        selectedEpisodes[0].episodeNumber
      ).padStart(2, '0')}-presentation.pdf`
    : `${baseSlug}-complete-series-presentation.pdf`;

  const displayTitle = isSingleEpisode && selectedEpisodes[0]
    ? `${series.title} · S${selectedEpisodes[0].seasonNumber}E${selectedEpisodes[0].episodeNumber} Presentation PDF`
    : `${series.title} · Complete Series Presentation PDF`;

  if (isSingleEpisode && selectedEpisodes[0] && options.saveToEpisodePdfStore !== false) {
    const ep = selectedEpisodes[0];
    await saveEpisodePdfRecord({
      key: `${series.id}::${ep.id}`,
      seriesId: series.id,
      episodeId: ep.id,
      fileName,
      pageCount: totalPages,
      totalMinutes,
      sizeBytes: blob.size,
      generatedAt,
      blob,
    });
  }

  if (options.saveToLocalStore !== false) {
    try {
      await saveExportedFileToLocalStore({
        title: displayTitle,
        fileName,
        kind: 'pdf',
        mimeType: 'application/pdf',
        blob,
      });
    } catch {
      // Non-fatal: still return generated blob for immediate download
    }
  }

  return {
    blob,
    fileName,
    title: displayTitle,
    pageCount: totalPages,
    episodeCount: selectedEpisodes.length,
    totalMinutes,
    generatedAt,
  };
}
