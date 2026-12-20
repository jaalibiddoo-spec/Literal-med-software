import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  SectionType,
  TextRun,
  convertMillimetersToTwip,
  type ISectionOptions,
} from 'docx';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type {
  BookPaperStockId,
  BookPrintConfig,
  BookPrintLayoutMode,
  GeneratedBook,
  PaginatedBookPage,
} from '../types/studio';
import {
  buildBookHtmlArtifact,
  buildBookJsonArtifact,
  buildBookMarkdownArtifact,
} from './bookArtifactBuilder';
import {
  CITATION_STYLE_OPTIONS,
  compileBookBibliography,
  formatCitation,
  sanitizeSafeHttpUrl,
} from './citationEngine';
import { COVER_STYLES, renderBookCoverToDataUrl } from './coverGenerator';
import type { ExportArtifactKind } from './localArchive';

const ETHIOPIC_REGEX = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/;
const STORAGE_BOOK_PRINT_CONFIG_KEY = 'qubee_fidel_book_print_v1';

export const BOOK_PAPER_STOCKS: Array<{
  id: BookPaperStockId;
  label: string;
  caliperMmPerLeaf: number;
}> = [
  {
    id: '80gsm-white',
    label: '80 gsm White Uncoated (Standard Copy/Book)',
    caliperMmPerLeaf: 0.105,
  },
  {
    id: '90gsm-cream',
    label: '90 gsm Cream Offset Book Paper',
    caliperMmPerLeaf: 0.12,
  },
  {
    id: '100gsm-matte',
    label: '100 gsm Premium Matte Stock',
    caliperMmPerLeaf: 0.115,
  },
  {
    id: '120gsm-heavy',
    label: '120 gsm Heavyweight Archival Paper',
    caliperMmPerLeaf: 0.145,
  },
];

export const DEFAULT_BOOK_PRINT_CONFIG: BookPrintConfig = {
  layoutMode: 'a4-portrait-book',
  paperStock: '80gsm-white',
  mirrorMargins: true,
  bindingGutterMm: 10,
  outerMarginMm: 16,
  topBottomMarginMm: 20,
  fontSizePt: 11,
  lineHeight: 1.5,
  rectoChapterStart: true,
  includeRunningHeaders: true,
  includeCropMarks: true,
  includeCopyrightPage: true,
  signaturePages: 0,
  publisherImprint: 'Qubee & Fidel Press',
  editionNotice: 'First A4 Print Edition',
  isbnOrCatalog: '',
  includeCoverPage: true,
};

export const BOOK_PRINT_LAYOUT_OPTIONS: Array<{
  id: BookPrintLayoutMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'a4-portrait-book',
    label: 'A4 Bound Book (210 × 297 mm · Mirror Spine Gutter)',
    shortLabel: 'A4 Bound Book',
    description:
      'Full A4 portrait pages modified with mirrored inner binding gutter, alternating headers, recto chapter starts, and copyright page.',
  },
  {
    id: 'a4-booklet-2up',
    label: 'A4 Booklet Imposition (2-Up Folded A5 Book · Landscape)',
    shortLabel: 'A4 2-Up Booklet',
    description:
      'Imposes two A5 pages per A4 landscape side in saddle-stitch or 16/32-page signature order for duplex short-edge printing, folding, and binding.',
  },
  {
    id: 'a4-trim-a5',
    label: 'A5 Book Block on A4 Sheet (148 × 210 mm + Crop Marks)',
    shortLabel: 'A5 on A4 + Crop',
    description:
      'Centers an A5 book block inside portrait A4 paper with corner trim marks for print-shop guillotine cutting and paperback binding.',
  },
  {
    id: 'a4-trim-6x9',
    label: 'Trade Paperback 6×9" on A4 Sheet (152 × 229 mm + Crop Marks)',
    shortLabel: '6×9" on A4 + Crop',
    description:
      'Centers standard 6×9 inch trade paperback typography on A4 sheets with corner crop marks and spine gutter.',
  },
];

export function loadSavedBookPrintConfig(): BookPrintConfig {
  try {
    if (typeof window === 'undefined') return DEFAULT_BOOK_PRINT_CONFIG;
    const raw = window.localStorage.getItem(STORAGE_BOOK_PRINT_CONFIG_KEY);
    if (!raw) return DEFAULT_BOOK_PRINT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<BookPrintConfig>;
    return {
      ...DEFAULT_BOOK_PRINT_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_BOOK_PRINT_CONFIG;
  }
}

export function saveBookPrintConfig(config: BookPrintConfig): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_BOOK_PRINT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage write error
  }
}

function getLanguageDisplay(lang: GeneratedBook['language']): string {
  switch (lang) {
    case 'om':
      return 'Afaan Oromoo';
    case 'am':
      return 'Amharic (አማርኛ)';
    case 'trilingual':
      return 'Afaan Oromoo · Amharic · English';
    default:
      return 'English';
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface TrimSpec {
  sheetW: number;
  sheetH: number;
  trimW: number;
  trimH: number;
  scale: number;
  gutterMm: number;
  outerMm: number;
  insideMm: number;
  topMm: number;
  bottomMm: number;
  bodyFontPt: number;
  lineHeight: number;
  isLandscape: boolean;
  needsCropMarks: boolean;
}

function resolveTrimSpec(config: BookPrintConfig): TrimSpec {
  const safeOuter = Math.max(8, Math.min(35, config.outerMarginMm));
  const safeGutter = Math.max(0, Math.min(28, config.bindingGutterMm));
  const safeTopBottom = Math.max(10, Math.min(35, config.topBottomMarginMm));
  const safeFontPt = Math.max(8.5, Math.min(14, config.fontSizePt));
  const safeLineHeight = Math.max(1.2, Math.min(1.9, config.lineHeight));

  if (config.layoutMode === 'a4-booklet-2up') {
    const scale = 0.85;
    const outerMm = Math.max(10, safeOuter * scale);
    const gutterMm = Math.max(4, safeGutter * scale);
    const topMm = Math.max(14, safeTopBottom * scale);
    return {
      sheetW: 297,
      sheetH: 210,
      trimW: 148.5,
      trimH: 210,
      scale,
      gutterMm,
      outerMm,
      insideMm: outerMm + gutterMm,
      topMm,
      bottomMm: topMm,
      bodyFontPt: Math.max(8.5, Number((safeFontPt * 0.86).toFixed(1))),
      lineHeight: safeLineHeight,
      isLandscape: true,
      needsCropMarks: true,
    };
  }

  if (config.layoutMode === 'a4-trim-a5') {
    const scale = 0.85;
    const outerMm = Math.max(10, safeOuter * scale);
    const gutterMm = Math.max(4, safeGutter * scale);
    const topMm = Math.max(14, safeTopBottom * scale);
    return {
      sheetW: 210,
      sheetH: 297,
      trimW: 148,
      trimH: 210,
      scale,
      gutterMm,
      outerMm,
      insideMm: outerMm + gutterMm,
      topMm,
      bottomMm: topMm,
      bodyFontPt: Math.max(8.5, Number((safeFontPt * 0.86).toFixed(1))),
      lineHeight: safeLineHeight,
      isLandscape: false,
      needsCropMarks: true,
    };
  }

  if (config.layoutMode === 'a4-trim-6x9') {
    const scale = 0.9;
    const outerMm = Math.max(11, safeOuter * scale);
    const gutterMm = Math.max(4, safeGutter * scale);
    const topMm = Math.max(15, safeTopBottom * scale);
    return {
      sheetW: 210,
      sheetH: 297,
      trimW: 152.4,
      trimH: 228.6,
      scale,
      gutterMm,
      outerMm,
      insideMm: outerMm + gutterMm,
      topMm,
      bottomMm: topMm,
      bodyFontPt: Math.max(9, Number((safeFontPt * 0.92).toFixed(1))),
      lineHeight: safeLineHeight,
      isLandscape: false,
      needsCropMarks: true,
    };
  }

  // Standard A4 Bound Book (210 x 297 mm)
  return {
    sheetW: 210,
    sheetH: 297,
    trimW: 210,
    trimH: 297,
    scale: 1,
    gutterMm: safeGutter,
    outerMm: safeOuter,
    insideMm: safeOuter + safeGutter,
    topMm: safeTopBottom,
    bottomMm: safeTopBottom,
    bodyFontPt: safeFontPt,
    lineHeight: safeLineHeight,
    isLandscape: false,
    needsCropMarks: false,
  };
}

function getPageMarginsMm(
  pageNumber: number,
  spec: TrimSpec,
  mirrorMargins: boolean
): { leftMm: number; rightMm: number; isRecto: boolean } {
  const isRecto = pageNumber % 2 === 1;
  if (!mirrorMargins || isRecto) {
    return { leftMm: spec.insideMm, rightMm: spec.outerMm, isRecto };
  }
  return { leftMm: spec.outerMm, rightMm: spec.insideMm, isRecto };
}

type LogicalItemStyle =
  | 'cover-title'
  | 'cover-subtitle'
  | 'cover-meta'
  | 'cover-synopsis'
  | 'copyright-heading'
  | 'copyright-line'
  | 'chapter-kicker'
  | 'chapter-heading'
  | 'setting-cue'
  | 'epigraph'
  | 'epigraph-attr'
  | 'section-heading'
  | 'paragraph'
  | 'cultural-title'
  | 'cultural-note'
  | 'toc-item';

interface LogicalDrawItem {
  style: LogicalItemStyle;
  text: string;
  meta?: string;
  gapAfterMm: number;
  lines?: string[];
  indentLeftMm?: number;
  align?: 'left' | 'center';
}

interface LogicalBookPage {
  physicalPageNumber: number;
  bodyPageNumber?: number;
  kind: 'cover-image' | 'title' | 'copyright' | 'toc' | 'blank' | 'chapter';
  chapterNumber?: number;
  chapterTitle?: string;
  isChapterOpener?: boolean;
  suppressChrome?: boolean;
  items: LogicalDrawItem[];
}

function getFontConfigForStyle(
  style: LogicalItemStyle,
  spec: TrimSpec
): {
  fontPt: number;
  fontStyle: 'normal' | 'bold' | 'italic';
  colorRgb: [number, number, number];
  colorHex: string;
  lineMm: number;
} {
  const ptToMm = 0.352778;
  const basePt = spec.bodyFontPt;
  const baseLineMm = basePt * ptToMm * spec.lineHeight;

  switch (style) {
    case 'cover-title': {
      const fontPt = Math.round(basePt * 2.15);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 23, 42],
        colorHex: '#0F172A',
        lineMm: fontPt * ptToMm * 1.25,
      };
    }
    case 'cover-subtitle': {
      const fontPt = Math.round(basePt * 1.25);
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [71, 85, 105],
        colorHex: '#475569',
        lineMm: fontPt * ptToMm * 1.35,
      };
    }
    case 'cover-meta': {
      const fontPt = Math.max(8, Math.round(basePt * 0.9));
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 118, 110],
        colorHex: '#0F766E',
        lineMm: fontPt * ptToMm * 1.4,
      };
    }
    case 'cover-synopsis': {
      const fontPt = Math.max(8.5, basePt * 0.95);
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [51, 65, 85],
        colorHex: '#334155',
        lineMm: fontPt * ptToMm * spec.lineHeight,
      };
    }
    case 'copyright-heading': {
      const fontPt = Math.round(basePt * 1.15);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 23, 42],
        colorHex: '#0F172A',
        lineMm: fontPt * ptToMm * 1.35,
      };
    }
    case 'copyright-line': {
      const fontPt = Math.max(8, basePt * 0.85);
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [71, 85, 105],
        colorHex: '#475569',
        lineMm: fontPt * ptToMm * 1.45,
      };
    }
    case 'chapter-kicker': {
      const fontPt = Math.max(8, basePt * 0.85);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 118, 110],
        colorHex: '#0F766E',
        lineMm: fontPt * ptToMm * 1.3,
      };
    }
    case 'chapter-heading': {
      const fontPt = Math.round(basePt * 1.65);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 23, 42],
        colorHex: '#0F172A',
        lineMm: fontPt * ptToMm * 1.25,
      };
    }
    case 'section-heading': {
      const fontPt = Math.round(basePt * 1.15);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 118, 110],
        colorHex: '#0F766E',
        lineMm: fontPt * ptToMm * 1.3,
      };
    }
    case 'setting-cue': {
      const fontPt = Math.max(8, basePt * 0.88);
      return {
        fontPt,
        fontStyle: 'italic',
        colorRgb: [15, 118, 110],
        colorHex: '#0F766E',
        lineMm: fontPt * ptToMm * 1.35,
      };
    }
    case 'epigraph': {
      const fontPt = Math.max(8.5, basePt * 0.94);
      return {
        fontPt,
        fontStyle: 'italic',
        colorRgb: [71, 85, 105],
        colorHex: '#475569',
        lineMm: fontPt * ptToMm * 1.4,
      };
    }
    case 'epigraph-attr': {
      const fontPt = Math.max(8, basePt * 0.82);
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [100, 116, 139],
        colorHex: '#64748B',
        lineMm: fontPt * ptToMm * 1.35,
      };
    }
    case 'cultural-title': {
      const fontPt = Math.max(8.5, basePt * 0.92);
      return {
        fontPt,
        fontStyle: 'bold',
        colorRgb: [15, 118, 110],
        colorHex: '#0F766E',
        lineMm: fontPt * ptToMm * 1.35,
      };
    }
    case 'cultural-note': {
      const fontPt = Math.max(8, basePt * 0.88);
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [71, 85, 105],
        colorHex: '#475569',
        lineMm: fontPt * ptToMm * 1.4,
      };
    }
    case 'toc-item': {
      const fontPt = basePt;
      return {
        fontPt,
        fontStyle: 'normal',
        colorRgb: [30, 41, 59],
        colorHex: '#1E293B',
        lineMm: baseLineMm * 1.15,
      };
    }
    case 'paragraph':
    default:
      return {
        fontPt: basePt,
        fontStyle: 'normal',
        colorRgb: [30, 41, 59],
        colorHex: '#1E293B',
        lineMm: baseLineMm,
      };
  }
}

interface LoadedVectorFont {
  url: string;
  vfsName: string;
  family: 'NotoSerif' | 'NotoSerifEthiopic';
  style: 'normal' | 'bold' | 'italic';
  base64: string;
}

const VECTOR_FONT_SPECS: Array<Omit<LoadedVectorFont, 'base64'>> = [
  {
    url: '/fonts/NotoSerif-Regular.ttf',
    vfsName: 'NotoSerif-Regular.ttf',
    family: 'NotoSerif',
    style: 'normal',
  },
  {
    url: '/fonts/NotoSerif-Bold.ttf',
    vfsName: 'NotoSerif-Bold.ttf',
    family: 'NotoSerif',
    style: 'bold',
  },
  {
    url: '/fonts/NotoSerif-Italic.ttf',
    vfsName: 'NotoSerif-Italic.ttf',
    family: 'NotoSerif',
    style: 'italic',
  },
  {
    url: '/fonts/NotoSerifEthiopic-Regular.ttf',
    vfsName: 'NotoSerifEthiopic-Regular.ttf',
    family: 'NotoSerifEthiopic',
    style: 'normal',
  },
  {
    url: '/fonts/NotoSerifEthiopic-Bold.ttf',
    vfsName: 'NotoSerifEthiopic-Bold.ttf',
    family: 'NotoSerifEthiopic',
    style: 'bold',
  },
];

let cachedVectorFonts: LoadedVectorFont[] | null = null;
let vectorFontsLoadPromise: Promise<LoadedVectorFont[] | null> | null = null;
const registeredPdfInstances = new WeakSet<jsPDF>();

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function registerVectorFontsOnPdf(
  pdf: jsPDF,
  fonts: LoadedVectorFont[] | null
): boolean {
  if (!fonts || fonts.length === 0) return false;
  if (registeredPdfInstances.has(pdf)) return true;
  try {
    for (const f of fonts) {
      pdf.addFileToVFS(f.vfsName, f.base64);
      pdf.addFont(f.vfsName, f.family, f.style);
    }
    registeredPdfInstances.add(pdf);
    return true;
  } catch {
    return false;
  }
}

export function applyVectorPrintFontsToPdf(pdf: jsPDF): boolean {
  return registerVectorFontsOnPdf(pdf, cachedVectorFonts);
}

export async function ensureVectorPrintFontsLoaded(): Promise<boolean> {
  if (cachedVectorFonts) {
    if (cachedMeasurePdf) {
      registerVectorFontsOnPdf(cachedMeasurePdf, cachedVectorFonts);
    }
    return true;
  }
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return false;
  }
  if (!vectorFontsLoadPromise) {
    vectorFontsLoadPromise = (async () => {
      try {
        const loaded = await Promise.all(
          VECTOR_FONT_SPECS.map(async (spec) => {
            const res = await fetch(spec.url);
            if (!res.ok) throw new Error(`HTTP ${res.status} for ${spec.url}`);
            const buf = await res.arrayBuffer();
            return {
              ...spec,
              base64: arrayBufferToBase64(buf),
            };
          })
        );
        cachedVectorFonts = loaded;
        if (cachedMeasurePdf) {
          registerVectorFontsOnPdf(cachedMeasurePdf, cachedVectorFonts);
        }
        return loaded;
      } catch {
        vectorFontsLoadPromise = null;
        return null;
      }
    })();
  }
  const result = await vectorFontsLoadPromise;
  return Boolean(result && result.length > 0);
}

interface ScriptRun {
  text: string;
  isEthiopic: boolean;
}

const ETHIOPIC_RUN_SPLIT_RE = /([\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]+)/g;

function splitScriptRuns(text: string): ScriptRun[] {
  if (!text) return [];
  if (!ETHIOPIC_REGEX.test(text)) {
    return [{ text, isEthiopic: false }];
  }
  const parts = text.split(ETHIOPIC_RUN_SPLIT_RE);
  const runs: ScriptRun[] = [];
  for (const part of parts) {
    if (!part) continue;
    runs.push({
      text: part,
      isEthiopic: ETHIOPIC_REGEX.test(part),
    });
  }
  return runs;
}

function selectPdfRunFont(
  pdf: jsPDF,
  isEthiopic: boolean,
  fontStyle: 'normal' | 'bold' | 'italic',
  fontPt: number,
  useVectorNoto: boolean
) {
  if (!useVectorNoto) {
    pdf.setFont('helvetica', fontStyle);
    pdf.setFontSize(fontPt);
    return;
  }
  if (isEthiopic) {
    pdf.setFont('NotoSerifEthiopic', fontStyle === 'bold' ? 'bold' : 'normal');
  } else {
    pdf.setFont('NotoSerif', fontStyle);
  }
  pdf.setFontSize(fontPt);
}

export function measureMixedVectorWidth(
  pdf: jsPDF,
  text: string,
  fontPt: number,
  fontStyle: 'normal' | 'bold' | 'italic',
  useVectorNoto: boolean
): number {
  if (!text) return 0;
  if (!useVectorNoto) {
    pdf.setFont('helvetica', fontStyle);
    pdf.setFontSize(fontPt);
    return pdf.getTextWidth(text);
  }
  let total = 0;
  for (const run of splitScriptRuns(text)) {
    selectPdfRunFont(pdf, run.isEthiopic, fontStyle, fontPt, true);
    total += pdf.getTextWidth(run.text);
  }
  return total;
}

export function drawMixedVectorLine(
  pdf: jsPDF,
  text: string,
  x: number,
  y: number,
  fontPt: number,
  fontStyle: 'normal' | 'bold' | 'italic',
  useVectorNoto: boolean,
  align: 'left' | 'right' | 'center' = 'left'
): void {
  if (!text) return;
  if (!useVectorNoto) {
    pdf.setFont('helvetica', fontStyle);
    pdf.setFontSize(fontPt);
    pdf.text(text, x, y, align === 'left' ? undefined : { align });
    return;
  }
  const totalW =
    align === 'left'
      ? 0
      : measureMixedVectorWidth(pdf, text, fontPt, fontStyle, true);
  let cursorX =
    align === 'right' ? x - totalW : align === 'center' ? x - totalW / 2 : x;

  for (const run of splitScriptRuns(text)) {
    selectPdfRunFont(pdf, run.isEthiopic, fontStyle, fontPt, true);
    pdf.text(run.text, cursorX, y);
    cursorX += pdf.getTextWidth(run.text);
  }
}

export function wrapMixedVectorText(
  pdf: jsPDF,
  text: string,
  maxWidthMm: number,
  fontPt: number,
  fontStyle: 'normal' | 'bold' | 'italic',
  useVectorNoto: boolean
): string[] {
  return wrapTextForMetrics(
    text,
    maxWidthMm,
    fontPt,
    fontStyle,
    pdf,
    null,
    false,
    useVectorNoto
  );
}

function wrapTextForMetrics(
  text: string,
  maxWidthMm: number,
  fontPt: number,
  fontStyle: 'normal' | 'bold' | 'italic',
  pdfMeasure: jsPDF,
  canvasCtx: CanvasRenderingContext2D | null,
  bookUsesEthiopic: boolean,
  useVectorNoto = false
): string[] {
  const clean = text.trim();
  if (!clean) return [];

  if (useVectorNoto) {
    const safeMaxW = Math.max(15, maxWidthMm);
    const words = clean.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';

    const pushWrappedToken = (token: string) => {
      if (measureMixedVectorWidth(pdfMeasure, token, fontPt, fontStyle, true) <= safeMaxW) {
        return token;
      }
      let slice = '';
      for (const ch of token) {
        const next = slice + ch;
        if (measureMixedVectorWidth(pdfMeasure, next, fontPt, fontStyle, true) > safeMaxW && slice) {
          lines.push(slice);
          slice = ch;
        } else {
          slice = next;
        }
      }
      return slice;
    };

    for (const rawWord of words) {
      const candidate = current ? `${current} ${rawWord}` : rawWord;
      if (
        measureMixedVectorWidth(pdfMeasure, candidate, fontPt, fontStyle, true) > safeMaxW &&
        current
      ) {
        lines.push(current);
        current = pushWrappedToken(rawWord);
      } else if (!current) {
        current = pushWrappedToken(rawWord);
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  if (bookUsesEthiopic && canvasCtx) {
    const pxPerMm = 7.5;
    const fontPx = fontPt * 0.352778 * pxPerMm;
    const weight = fontStyle === 'bold' ? '700' : '400';
    const slant = fontStyle === 'italic' ? 'italic ' : '';
    canvasCtx.font = `${slant}${weight} ${fontPx}px "DM Sans", "Noto Sans Ethiopic", "Nyala", sans-serif`;
    const maxPx = maxWidthMm * pxPerMm;
    const words = clean.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (canvasCtx.measureText(candidate).width > maxPx && current) {
        lines.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  pdfMeasure.setFont('helvetica', fontStyle);
  pdfMeasure.setFontSize(fontPt);
  return pdfMeasure.splitTextToSize(clean, Math.max(15, maxWidthMm)) as string[];
}

let cachedMeasurePdf: jsPDF | null = null;
let cachedMeasureCanvas: HTMLCanvasElement | null = null;
let cachedMeasureCtx: CanvasRenderingContext2D | null = null;

function getMetricsHelpers(): {
  measurePdf: jsPDF;
  measureCtx: CanvasRenderingContext2D | null;
  useVectorNoto: boolean;
} {
  if (!cachedMeasurePdf) {
    cachedMeasurePdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
  }
  const useVectorNoto = registerVectorFontsOnPdf(cachedMeasurePdf, cachedVectorFonts);
  if (!cachedMeasureCanvas && typeof document !== 'undefined') {
    cachedMeasureCanvas = document.createElement('canvas');
    cachedMeasureCtx = cachedMeasureCanvas.getContext('2d');
  }
  return { measurePdf: cachedMeasurePdf, measureCtx: cachedMeasureCtx, useVectorNoto };
}

export function buildTypesetBookPages(
  book: GeneratedBook,
  configInput?: Partial<BookPrintConfig>
): {
  pages: LogicalBookPage[];
  spec: TrimSpec;
  bookUsesEthiopic: boolean;
  bodyPageCount: number;
  useVectorNoto: boolean;
} {
  const config: BookPrintConfig = {
    ...DEFAULT_BOOK_PRINT_CONFIG,
    ...configInput,
  };
  const spec = resolveTrimSpec(config);
  const { measurePdf, measureCtx, useVectorNoto } = getMetricsHelpers();

  const bookUsesEthiopic =
    ETHIOPIC_REGEX.test(book.title) ||
    ETHIOPIC_REGEX.test(book.subtitle) ||
    book.chapters.some(
      (c) =>
        ETHIOPIC_REGEX.test(c.chapterTitle) ||
        c.sections.some((s) => s.paragraphs.some((p) => ETHIOPIC_REGEX.test(p)))
    );

  const maxContentW = Math.max(40, spec.trimW - spec.insideMm - spec.outerMm);
  const headerReserveMm = config.includeRunningHeaders ? 7.5 * spec.scale : 0;
  const footerReserveMm = 9 * spec.scale;
  const contentTopY = spec.topMm + headerReserveMm;
  const contentBottomY = spec.trimH - spec.bottomMm - footerReserveMm;

  const pages: LogicalBookPage[] = [];

  const pushPage = (
    page: Omit<LogicalBookPage, 'physicalPageNumber'>
  ): LogicalBookPage => {
    const entry: LogicalBookPage = {
      ...page,
      physicalPageNumber: pages.length + 1,
    };
    pages.push(entry);
    return entry;
  };

  const ensureNextPageIsRecto = () => {
    if (!config.rectoChapterStart) return;
    // Next page will have physicalPageNumber = pages.length + 1
    // If pages.length is odd, next page number is even (verso) -> insert blank verso
    if (pages.length % 2 === 1) {
      pushPage({
        kind: 'blank',
        suppressChrome: true,
        items: [],
      });
    }
  };

  // 1. Optional Cover Artwork Page
  if (config.includeCoverPage && book.cover?.dataUrl) {
    pushPage({
      kind: 'cover-image',
      suppressChrome: true,
      items: [],
    });
    ensureNextPageIsRecto();
  }

  // 2. Title Page (Front Matter)
  const titleItems: LogicalDrawItem[] = [];
  const addFrontItem = (
    style: LogicalItemStyle,
    text: string,
    gapAfterMm: number,
    indentLeftMm = 0
  ) => {
    const fc = getFontConfigForStyle(style, spec);
    const lines = wrapTextForMetrics(
      text,
      maxContentW - indentLeftMm,
      fc.fontPt,
      fc.fontStyle,
      measurePdf,
      measureCtx,
      bookUsesEthiopic,
      useVectorNoto
    );
    if (lines.length > 0) {
      titleItems.push({ style, text, gapAfterMm, lines, indentLeftMm });
    }
  };

  addFrontItem('cover-meta', `${book.genre}  ·  ${getLanguageDisplay(book.language)}`, 6 * spec.scale);
  addFrontItem('cover-title', book.title, 4 * spec.scale);
  if (book.subtitle?.trim()) {
    addFrontItem('cover-subtitle', book.subtitle.trim(), 7 * spec.scale);
  }
  const authorLine = book.cover?.authorName?.trim()
    ? `By ${book.cover.authorName.trim()}`
    : '';
  if (authorLine) {
    addFrontItem('cover-meta', authorLine, 8 * spec.scale);
  }
  if (book.synopsis?.trim()) {
    addFrontItem('cover-synopsis', book.synopsis.trim(), 8 * spec.scale);
  }
  if (config.publisherImprint.trim()) {
    addFrontItem('copyright-line', config.publisherImprint.trim(), 2 * spec.scale);
  }
  pushPage({
    kind: 'title',
    suppressChrome: true,
    items: titleItems,
  });

  // 3. Optional Copyright / Colophon Page (normally verso side of Title Page)
  if (config.includeCopyrightPage) {
    const copyItems: LogicalDrawItem[] = [];
    const addCopy = (style: LogicalItemStyle, text: string, gapAfterMm: number) => {
      const fc = getFontConfigForStyle(style, spec);
      const lines = wrapTextForMetrics(
        text,
        maxContentW,
        fc.fontPt,
        fc.fontStyle,
        measurePdf,
        measureCtx,
        bookUsesEthiopic,
        useVectorNoto
      );
      if (lines.length > 0) {
        copyItems.push({ style, text, gapAfterMm, lines });
      }
    };
    addCopy('copyright-heading', book.title, 3 * spec.scale);
    if (book.cover?.authorName?.trim()) {
      addCopy('copyright-line', `Author: ${book.cover.authorName.trim()}`, 2.5 * spec.scale);
    }
    if (config.editionNotice.trim()) {
      addCopy('copyright-line', config.editionNotice.trim(), 2.5 * spec.scale);
    }
    if (config.publisherImprint.trim()) {
      addCopy('copyright-line', `Published by ${config.publisherImprint.trim()}`, 2.5 * spec.scale);
    }
    if (config.isbnOrCatalog.trim()) {
      addCopy('copyright-line', `ISBN / Catalog: ${config.isbnOrCatalog.trim()}`, 4 * spec.scale);
    }
    addCopy(
      'copyright-line',
      `Language Edition: ${getLanguageDisplay(book.language)} · ${book.chapters.length} Chapters`,
      3 * spec.scale
    );
    const layoutLabel =
      BOOK_PRINT_LAYOUT_OPTIONS.find((o) => o.id === config.layoutMode)?.shortLabel ??
      'A4 Print Edition';
    addCopy(
      'copyright-line',
      `Print Specification: ${layoutLabel} (${Math.round(spec.trimW)} × ${Math.round(spec.trimH)} mm · Spine gutter ${spec.gutterMm.toFixed(0)} mm)`,
      3 * spec.scale
    );
    pushPage({
      kind: 'copyright',
      suppressChrome: true,
      items: copyItems,
    });
  }

  // 4. Table of Contents Placeholder Pages (exact chapter page numbers injected after chapter layout!)
  const tocPageIndices: number[] = [];
  if (book.chapters.length > 0) {
    ensureNextPageIsRecto();
    const tocLineFc = getFontConfigForStyle('toc-item', spec);
    const tocHeadingFc = getFontConfigForStyle('chapter-heading', spec);
    const usableH = contentBottomY - contentTopY;
    const headingCost = tocHeadingFc.lineMm + 8 * spec.scale;
    const itemCost = tocLineFc.lineMm + 2.5 * spec.scale;
    const rowsFirstPage = Math.max(6, Math.floor((usableH - headingCost) / itemCost));
    const rowsNextPage = Math.max(8, Math.floor((usableH - headingCost) / itemCost));

    let chCursor = 0;
    while (chCursor < book.chapters.length) {
      const cap = tocPageIndices.length === 0 ? rowsFirstPage : rowsNextPage;
      const sliceCount = Math.min(cap, book.chapters.length - chCursor);
      const headingText =
        tocPageIndices.length === 0 ? 'Table of Contents' : 'Table of Contents (cont.)';
      const headingLines = wrapTextForMetrics(
        headingText,
        maxContentW,
        tocHeadingFc.fontPt,
        tocHeadingFc.fontStyle,
        measurePdf,
        measureCtx,
        bookUsesEthiopic,
        useVectorNoto
      );
      const created = pushPage({
        kind: 'toc',
        suppressChrome: true,
        items: [
          {
            style: 'chapter-heading',
            text: headingText,
            lines: headingLines,
            gapAfterMm: 6 * spec.scale,
          },
          // Temporary items replaced cleanly below once body pages are laid out
          ...book.chapters.slice(chCursor, chCursor + sliceCount).map((ch) => ({
            style: 'toc-item' as const,
            text: `${ch.chapterNumber}. ${ch.chapterTitle}`,
            meta: '1',
            gapAfterMm: 2.2 * spec.scale,
          })),
        ],
      });
      tocPageIndices.push(created.physicalPageNumber - 1);
      chCursor += sliceCount;
    }
  }

  // 5. Chapter Body Flow (Zero-Drop Pagination with Keep-With-Next & Recto Chapter Starts)
  const chapterStartBodyPage = new Map<number, number>();
  let bodyPageCounter = 0;

  for (const ch of book.chapters) {
    ensureNextPageIsRecto();

    let currentPage: LogicalBookPage = pushPage({
      kind: 'chapter',
      bodyPageNumber: ++bodyPageCounter,
      chapterNumber: ch.chapterNumber,
      chapterTitle: ch.chapterTitle,
      isChapterOpener: true,
      suppressChrome: false,
      items: [],
    });
    chapterStartBodyPage.set(ch.chapterNumber, bodyPageCounter);
    let cursorY = contentTopY + 8 * spec.scale;

    const openNextChapterPage = () => {
      currentPage = pushPage({
        kind: 'chapter',
        bodyPageNumber: ++bodyPageCounter,
        chapterNumber: ch.chapterNumber,
        chapterTitle: ch.chapterTitle,
        isChapterOpener: false,
        suppressChrome: false,
        items: [],
      });
      cursorY = contentTopY;
    };

    const appendWrappedBlock = (
      style: LogicalItemStyle,
      rawText: string,
      gapAfterMm: number,
      options: {
        indentLeftMm?: number;
        keepWithNextLines?: number;
        allowSplitAcrossPages?: boolean;
        meta?: string;
      } = {}
    ) => {
      const clean = rawText.trim();
      if (!clean) return;
      const fc = getFontConfigForStyle(style, spec);
      const indent = options.indentLeftMm ?? 0;
      const lines = wrapTextForMetrics(
        clean,
        maxContentW - indent,
        fc.fontPt,
        fc.fontStyle,
        measurePdf,
        measureCtx,
        bookUsesEthiopic,
        useVectorNoto
      );
      if (lines.length === 0) return;

      const minLinesReserve = options.keepWithNextLines ?? 0;
      const minNeededMm =
        lines.length * fc.lineMm +
        (minLinesReserve > 0 ? minLinesReserve * getFontConfigForStyle('paragraph', spec).lineMm : 0);

      if (!options.allowSplitAcrossPages) {
        if (
          cursorY + minNeededMm > contentBottomY &&
          currentPage.items.length > 0
        ) {
          openNextChapterPage();
        }
        currentPage.items.push({
          style,
          text: clean,
          meta: options.meta,
          lines,
          indentLeftMm: indent,
          gapAfterMm,
        });
        cursorY += lines.length * fc.lineMm + gapAfterMm;
        return;
      }

      // Splittable paragraph flow across pages (never drops lines!)
      let lineIdx = 0;
      while (lineIdx < lines.length) {
        const remainingH = contentBottomY - cursorY;
        const maxFitLines = Math.floor(remainingH / fc.lineMm);

        // Enforce orphan guard: avoid leaving a lone 1-line stub when enough lines follow
        if (
          maxFitLines <= 0 ||
          (maxFitLines === 1 && lines.length - lineIdx > 1 && currentPage.items.length > 0)
        ) {
          openNextChapterPage();
          continue;
        }

        let takeCount = Math.min(lines.length - lineIdx, maxFitLines);
        // Enforce widow guard: avoid pushing only 1 single line onto the next page if avoidable
        if (
          lineIdx + takeCount < lines.length &&
          lines.length - (lineIdx + takeCount) === 1 &&
          takeCount > 2
        ) {
          takeCount -= 1;
        }

        const chunk = lines.slice(lineIdx, lineIdx + takeCount);
        const isLastChunk = lineIdx + takeCount >= lines.length;
        currentPage.items.push({
          style,
          text: chunk.join(' '),
          lines: chunk,
          indentLeftMm: indent,
          gapAfterMm: isLastChunk ? gapAfterMm : 0,
        });
        cursorY += chunk.length * fc.lineMm + (isLastChunk ? gapAfterMm : 0);
        lineIdx += takeCount;

        if (!isLastChunk) {
          openNextChapterPage();
        }
      }
    };

    appendWrappedBlock('chapter-kicker', `CHAPTER ${ch.chapterNumber}`, 1.5 * spec.scale);
    appendWrappedBlock('chapter-heading', ch.chapterTitle, 4 * spec.scale);

    if (ch.settingCue || ch.narrativeArcBeat) {
      const cueLine = [ch.settingCue?.trim(), ch.narrativeArcBeat?.trim()]
        .filter(Boolean)
        .join('  ·  ');
      appendWrappedBlock('setting-cue', cueLine, 3.5 * spec.scale);
    }

    if (ch.epigraph?.quote?.trim()) {
      appendWrappedBlock('epigraph', `“${ch.epigraph.quote.trim()}”`, 1.5 * spec.scale, {
        indentLeftMm: 6 * spec.scale,
      });
      if (ch.epigraph.attribution?.trim()) {
        appendWrappedBlock('epigraph-attr', `— ${ch.epigraph.attribution.trim()}`, 5 * spec.scale, {
          indentLeftMm: 6 * spec.scale,
        });
      } else {
        cursorY += 3 * spec.scale;
      }
    }

    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        cursorY += 2.5 * spec.scale;
        appendWrappedBlock('section-heading', sec.heading.trim(), 2.5 * spec.scale, {
          keepWithNextLines: 2,
        });
      }

      for (const para of sec.paragraphs) {
        const clean = para.trim();
        if (!clean) continue;
        appendWrappedBlock('paragraph', clean, 3 * spec.scale, {
          allowSplitAcrossPages: true,
        });
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      cursorY += 4 * spec.scale;
      appendWrappedBlock('cultural-title', '5-Discipline Synthesis Matrix', 2 * spec.scale, {
        keepWithNextLines: 2,
      });
      for (const ins of ch.disciplineInsights) {
        const header = `${ins.discipline} — ${ins.conceptName}${ins.keyThinkerOrTheory ? ` (${ins.keyThinkerOrTheory})` : ''}`;
        appendWrappedBlock(
          'cultural-note',
          `${header}: ${ins.explanation}${ins.practicalApplication ? ` Practice: ${ins.practicalApplication}` : ''}`,
          2.5 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
    }

    if (ch.caseStudy?.scenario) {
      cursorY += 3 * spec.scale;
      appendWrappedBlock('cultural-title', `Exemplary Case Study: ${ch.caseStudy.title}`, 2 * spec.scale, {
        keepWithNextLines: 2,
      });
      appendWrappedBlock('paragraph', ch.caseStudy.scenario, 2 * spec.scale, {
        indentLeftMm: 3 * spec.scale,
        allowSplitAcrossPages: true,
      });
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        appendWrappedBlock(
          'cultural-note',
          `Multi-Lens Analysis: ${ch.caseStudy.interdisciplinaryAnalysis}`,
          2.5 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      cursorY += 3 * spec.scale;
      appendWrappedBlock(
        'cultural-title',
        `Mastery Protocol: ${ch.actionProtocol.pillarTitle}`,
        2 * spec.scale,
        { keepWithNextLines: 2 }
      );
      (ch.actionProtocol.steps ?? []).forEach((st, idx) => {
        appendWrappedBlock('cultural-note', `${idx + 1}. ${st}`, 1.8 * spec.scale, {
          indentLeftMm: 3 * spec.scale,
          allowSplitAcrossPages: true,
        });
      });
      if (ch.actionProtocol.socraticQuestion) {
        appendWrappedBlock(
          'epigraph',
          `Socratic Inquiry: ${ch.actionProtocol.socraticQuestion}`,
          3 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      cursorY += 4 * spec.scale;
      appendWrappedBlock('cultural-title', 'Literary & Scholarly Notes', 2 * spec.scale, {
        keepWithNextLines: 2,
      });
      for (const note of ch.culturalNotes) {
        appendWrappedBlock(
          'cultural-note',
          `${note.term}: ${note.meaning}`,
          2 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      cursorY += 4 * spec.scale;
      const epVerifiedCount = (ep.sources ?? []).filter((s) => s.verifiedBySearch).length;
      appendWrappedBlock(
        'cultural-title',
        `Evidence Review & Counter-Arguments (${epVerifiedCount} verified source${epVerifiedCount === 1 ? '' : 's'})`,
        2 * spec.scale,
        { keepWithNextLines: 2 }
      );
      for (const cl of ep.claims ?? []) {
        appendWrappedBlock(
          'cultural-note',
          `[${cl.status.toUpperCase()}] ${cl.claim} — ${cl.evidenceSummary}`,
          1.8 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
      if (Array.isArray(ep.counterArguments) && ep.counterArguments.length > 0) {
        appendWrappedBlock(
          'cultural-note',
          `Counter-Arguments: ${ep.counterArguments.join(' | ')}`,
          1.8 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
      if (Array.isArray(ep.limitations) && ep.limitations.length > 0) {
        appendWrappedBlock(
          'cultural-note',
          `Scope & Limitations: ${ep.limitations.join(' | ')}`,
          1.8 * spec.scale,
          { indentLeftMm: 3 * spec.scale, allowSplitAcrossPages: true }
        );
      }
    }
  }

  const pdfBibliography = compileBookBibliography(book);
  if (pdfBibliography.length > 0) {
    ensureNextPageIsRecto();
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    let bibPage: LogicalBookPage = pushPage({
      kind: 'chapter',
      bodyPageNumber: ++bodyPageCounter,
      chapterTitle: 'References & Bibliography',
      isChapterOpener: true,
      suppressChrome: false,
      items: [],
    });
    let bibY = contentTopY + 8 * spec.scale;
    const appendBibLine = (
      style: LogicalItemStyle,
      text: string,
      gapAfterMm: number,
      indentLeftMm = 0
    ) => {
      const clean = text.trim();
      if (!clean) return;
      const fc = getFontConfigForStyle(style, spec);
      const maxW = Math.max(20, maxContentW - indentLeftMm);
      const lines = wrapTextForMetrics(
        clean,
        maxW,
        fc.fontPt,
        fc.fontStyle,
        measurePdf,
        measureCtx,
        bookUsesEthiopic,
        useVectorNoto
      );
      if (lines.length === 0) return;
      let idx = 0;
      while (idx < lines.length) {
        const fit = Math.floor((contentBottomY - bibY) / fc.lineMm);
        if (fit <= 0 && bibPage.items.length > 0) {
          bibPage = pushPage({
            kind: 'chapter',
            bodyPageNumber: ++bodyPageCounter,
            chapterTitle: 'References & Bibliography',
            isChapterOpener: false,
            suppressChrome: false,
            items: [],
          });
          bibY = contentTopY;
          continue;
        }
        const take = Math.max(1, Math.min(lines.length - idx, Math.max(1, fit)));
        const chunk = lines.slice(idx, idx + take);
        const isLast = idx + take >= lines.length;
        bibPage.items.push({
          style,
          text: chunk.join(' '),
          lines: chunk,
          indentLeftMm,
          gapAfterMm: isLast ? gapAfterMm : 0,
        });
        bibY += chunk.length * fc.lineMm + (isLast ? gapAfterMm : 0);
        idx += take;
      }
    };
    appendBibLine('chapter-kicker', 'Scholarly Apparatus', 2 * spec.scale);
    appendBibLine('chapter-heading', 'References & Bibliography', 3 * spec.scale);
    appendBibLine(
      'setting-cue',
      `${styleLabel} · ${pdfBibliography.length} unique source(s)`,
      5 * spec.scale
    );
    pdfBibliography.forEach((src, i) => {
      const prefix = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
      appendBibLine(
        'cultural-note',
        `${i + 1}. ${prefix}${formatCitation(src, activeStyle, i + 1)}`,
        2.5 * spec.scale,
        2.5 * spec.scale
      );
    });
  }

  // 6. Patch exact body page numbers into TOC pages
  for (const tocIdx of tocPageIndices) {
    const page = pages[tocIdx];
    if (!page) continue;
    page.items = page.items.map((item) => {
      if (item.style !== 'toc-item') return item;
      const numMatch = item.text.match(/^(\d+)\./);
      const chNum = numMatch ? Number(numMatch[1]) : 0;
      const targetBodyPage = chapterStartBodyPage.get(chNum);
      const fc = getFontConfigForStyle('toc-item', spec);
      const lines = wrapTextForMetrics(
        item.text,
        maxContentW - 14 * spec.scale,
        fc.fontPt,
        fc.fontStyle,
        measurePdf,
        measureCtx,
        bookUsesEthiopic,
        useVectorNoto
      );
      return {
        ...item,
        meta: targetBodyPage ? String(targetBodyPage) : item.meta,
        lines,
      };
    });
  }

  return {
    pages,
    spec,
    bookUsesEthiopic,
    bodyPageCount: bodyPageCounter,
    useVectorNoto,
  };
}

export function computeBookPrintSummary(
  book: GeneratedBook,
  config: BookPrintConfig
): {
  logicalPages: number;
  physicalSheets: number;
  signatureCount: number;
  insideMarginMm: number;
  outerMarginMm: number;
  trimWidthMm: number;
  trimHeightMm: number;
  spineWidthMm: number;
  wrapBleedMm: number;
  wrapTotalWidthMm: number;
  wrapTotalHeightMm: number;
  bindingRecommendation: 'Saddle-Stitch / Booklet' | 'Perfect-Bound Paperback';
  recommendedGutterMm: number;
} {
  const { pages, spec } = buildTypesetBookPages(book, config);
  const logicalPages = pages.length;

  const stock =
    BOOK_PAPER_STOCKS.find((s) => s.id === (config.paperStock ?? '80gsm-white')) ??
    BOOK_PAPER_STOCKS[0];
  const leafCount = Math.max(1, Math.ceil(logicalPages / 2));
  const coverBoardAllowanceMm = 0.65;
  const spineWidthMm = Math.max(
    2.5,
    Number((leafCount * stock.caliperMmPerLeaf + coverBoardAllowanceMm).toFixed(1))
  );
  const wrapBleedMm = 3;
  const wrapTotalWidthMm = Number(
    (wrapBleedMm + spec.trimW + spineWidthMm + spec.trimW + wrapBleedMm).toFixed(1)
  );
  const wrapTotalHeightMm = Number((wrapBleedMm + spec.trimH + wrapBleedMm).toFixed(1));
  const bindingRecommendation: 'Saddle-Stitch / Booklet' | 'Perfect-Bound Paperback' =
    spineWidthMm < 4.5 && logicalPages <= 48
      ? 'Saddle-Stitch / Booklet'
      : 'Perfect-Bound Paperback';
  const recommendedGutterMm = Math.max(
    8,
    Math.min(22, Math.round(8 + spineWidthMm * 0.45))
  );

  if (config.layoutMode === 'a4-booklet-2up') {
    const sigSize = config.signaturePages;
    if (sigSize === 16 || sigSize === 32) {
      const sigCount = Math.max(1, Math.ceil(logicalPages / sigSize));
      let totalSheets = 0;
      for (let s = 0; s < sigCount; s++) {
        const countInSig = Math.min(sigSize, Math.max(0, logicalPages - s * sigSize));
        const padded = Math.max(4, Math.ceil(countInSig / 4) * 4);
        totalSheets += padded / 4;
      }
      return {
        logicalPages,
        physicalSheets: totalSheets,
        signatureCount: sigCount,
        insideMarginMm: Math.round(spec.insideMm),
        outerMarginMm: Math.round(spec.outerMm),
        trimWidthMm: Number(spec.trimW.toFixed(1)),
        trimHeightMm: Number(spec.trimH.toFixed(1)),
        spineWidthMm,
        wrapBleedMm,
        wrapTotalWidthMm,
        wrapTotalHeightMm,
        bindingRecommendation,
        recommendedGutterMm,
      };
    }
    const padded = Math.max(4, Math.ceil(logicalPages / 4) * 4);
    return {
      logicalPages,
      physicalSheets: padded / 4,
      signatureCount: 1,
      insideMarginMm: Math.round(spec.insideMm),
      outerMarginMm: Math.round(spec.outerMm),
      trimWidthMm: Number(spec.trimW.toFixed(1)),
      trimHeightMm: Number(spec.trimH.toFixed(1)),
      spineWidthMm,
      wrapBleedMm,
      wrapTotalWidthMm,
      wrapTotalHeightMm,
      bindingRecommendation,
      recommendedGutterMm,
    };
  }

  return {
    logicalPages,
    physicalSheets: config.mirrorMargins
      ? Math.ceil(logicalPages / 2)
      : logicalPages,
    signatureCount: 0,
    insideMarginMm: Math.round(spec.insideMm),
    outerMarginMm: Math.round(spec.outerMm),
    trimWidthMm: Number(spec.trimW.toFixed(1)),
    trimHeightMm: Number(spec.trimH.toFixed(1)),
    spineWidthMm,
    wrapBleedMm,
    wrapTotalWidthMm,
    wrapTotalHeightMm,
    bindingRecommendation,
    recommendedGutterMm,
  };
}

function buildBookletSidePairs(
  totalPages: number,
  signaturePages: 0 | 16 | 32
): Array<[number | null, number | null]> {
  const spreads: Array<[number | null, number | null]> = [];
  const step = signaturePages === 16 || signaturePages === 32 ? signaturePages : totalPages;
  const safeStep = Math.max(4, step);

  for (let start = 0; start < Math.max(1, totalPages); start += safeStep) {
    const actualCount = Math.min(safeStep, Math.max(0, totalPages - start));
    const sigLen = Math.max(4, Math.ceil(actualCount / 4) * 4);
    const sigSlots: Array<number | null> = [];
    for (let i = 0; i < sigLen; i++) {
      sigSlots.push(i < actualCount ? start + i : null);
    }
    const sheets = sigLen / 4;
    for (let k = 0; k < sheets; k++) {
      // Front of A4 landscape sheet
      spreads.push([sigSlots[sigLen - 1 - 2 * k], sigSlots[2 * k]]);
      // Back of A4 landscape sheet (duplex flip on short edge)
      spreads.push([sigSlots[2 * k + 1], sigSlots[sigLen - 2 - 2 * k]]);
    }
  }

  return spreads;
}

function drawTrimAndFoldMarks(
  pdf: jsPDF,
  trimX: number,
  trimY: number,
  trimW: number,
  trimH: number,
  isBooklet2Up: boolean
) {
  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.18);
  const gap = 1.2;
  const len = 4.2;

  if (isBooklet2Up) {
    // Center fold tick marks at x = 148.5 mm (top and bottom edge)
    const midX = trimW;
    pdf.line(midX, 0, midX, 3.8);
    pdf.line(midX, trimH - 3.8, midX, trimH);
    // Corner ticks at outer bounds
    pdf.line(0, 0, 3.5, 0);
    pdf.line(0, 0, 0, 3.5);
    pdf.line(trimW * 2 - 3.5, 0, trimW * 2, 0);
    pdf.line(trimW * 2, 0, trimW * 2, 3.5);
    pdf.line(0, trimH, 3.5, trimH);
    pdf.line(0, trimH - 3.5, 0, trimH);
    pdf.line(trimW * 2 - 3.5, trimH, trimW * 2, trimH);
    pdf.line(trimW * 2, trimH - 3.5, trimW * 2, trimH);
    return;
  }

  // Top-left corner
  pdf.line(trimX - gap - len, trimY, trimX - gap, trimY);
  pdf.line(trimX, trimY - gap - len, trimX, trimY - gap);
  // Top-right corner
  pdf.line(trimX + trimW + gap, trimY, trimX + trimW + gap + len, trimY);
  pdf.line(trimX + trimW, trimY - gap - len, trimX + trimW, trimY - gap);
  // Bottom-left corner
  pdf.line(trimX - gap - len, trimY + trimH, trimX - gap, trimY + trimH);
  pdf.line(trimX, trimY + trimH + gap, trimX, trimY + trimH + gap + len);
  // Bottom-right corner
  pdf.line(trimX + trimW + gap, trimY + trimH, trimX + trimW + gap + len, trimY + trimH);
  pdf.line(trimX + trimW, trimY + trimH + gap, trimX + trimW, trimY + trimH + gap + len);
}

function renderEthiopicLogicalPageToDataUrl(
  page: LogicalBookPage,
  spec: TrimSpec,
  config: BookPrintConfig,
  book: GeneratedBook
): string {
  const pxPerMm = 7.5;
  const wPx = Math.round(spec.trimW * pxPerMm);
  const hPx = Math.round(spec.trimH * pxPerMm);
  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, wPx, hPx);

  if (page.kind === 'blank') {
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  const { leftMm, rightMm, isRecto } = getPageMarginsMm(
    page.physicalPageNumber,
    spec,
    config.mirrorMargins
  );
  const leftPx = leftMm * pxPerMm;
  const rightPx = rightMm * pxPerMm;
  const contentW = wPx - leftPx - rightPx;
  const topPx = spec.topMm * pxPerMm;
  const headerReservePx = (config.includeRunningHeaders ? 7.5 * spec.scale : 0) * pxPerMm;

  if (config.includeRunningHeaders && !page.suppressChrome && !page.isChapterOpener) {
    const headerPt = Math.max(7.5, spec.bodyFontPt * 0.78);
    const headerPx = headerPt * 0.352778 * pxPerMm;
    ctx.font = `500 ${headerPx}px "DM Sans", "Noto Sans Ethiopic", "Nyala", sans-serif`;
    ctx.fillStyle = '#64748B';
    const runningText = isRecto
      ? page.chapterTitle
        ? `Chapter ${page.chapterNumber}: ${page.chapterTitle}`.slice(0, 56)
        : book.title.slice(0, 56)
      : book.title.slice(0, 56);
    if (isRecto) {
      const rw = ctx.measureText(runningText).width;
      ctx.fillText(runningText, wPx - rightPx - rw, topPx + headerPx);
    } else {
      ctx.fillText(runningText, leftPx, topPx + headerPx);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftPx, topPx + headerPx + 3.5 * pxPerMm);
    ctx.lineTo(wPx - rightPx, topPx + headerPx + 3.5 * pxPerMm);
    ctx.stroke();
  }

  let yMm =
    spec.topMm +
    (config.includeRunningHeaders ? 7.5 * spec.scale : 0) +
    (page.kind === 'title' ? 28 * spec.scale : page.kind === 'copyright' ? 42 * spec.scale : page.isChapterOpener ? 8 * spec.scale : 0);

  for (const item of page.items) {
    const fc = getFontConfigForStyle(item.style, spec);
    const fontPx = fc.fontPt * 0.352778 * pxPerMm;
    const weight = fc.fontStyle === 'bold' ? '700' : '400';
    const slant = fc.fontStyle === 'italic' ? 'italic ' : '';
    ctx.font = `${slant}${weight} ${fontPx}px "DM Sans", "Noto Sans Ethiopic", "Nyala", sans-serif`;
    ctx.fillStyle = fc.colorHex;
    const indentPx = (item.indentLeftMm ?? 0) * pxPerMm;

    const lines = item.lines && item.lines.length > 0 ? item.lines : [item.text];
    if (item.style === 'toc-item' && item.meta) {
      for (let li = 0; li < lines.length; li++) {
        const baselinePx = (yMm + fc.fontPt * 0.352778) * pxPerMm;
        ctx.fillText(lines[li], leftPx + indentPx, baselinePx);
        if (li === lines.length - 1) {
          ctx.fillStyle = '#64748B';
          const pw = ctx.measureText(item.meta).width;
          ctx.fillText(item.meta, leftPx + contentW - pw, baselinePx);
          ctx.fillStyle = fc.colorHex;
        }
        yMm += fc.lineMm;
      }
      yMm += item.gapAfterMm;
      continue;
    }

    for (const ln of lines) {
      const baselinePx = (yMm + fc.fontPt * 0.352778) * pxPerMm;
      ctx.fillText(ln, leftPx + indentPx, baselinePx);
      yMm += fc.lineMm;
    }
    yMm += item.gapAfterMm;
  }

  if (!page.suppressChrome && page.bodyPageNumber) {
    const footerPt = Math.max(8, spec.bodyFontPt * 0.82);
    const footerPx = footerPt * 0.352778 * pxPerMm;
    ctx.font = `500 ${footerPx}px "JetBrains Mono", "DM Sans", sans-serif`;
    ctx.fillStyle = '#64748B';
    const label = String(page.bodyPageNumber);
    const lw = ctx.measureText(label).width;
    const fy = hPx - (spec.bottomMm * 0.48) * pxPerMm;
    if (config.mirrorMargins) {
      const fx = isRecto ? wPx - rightPx - lw : leftPx;
      ctx.fillText(label, fx, fy);
    } else {
      ctx.fillText(label, (wPx - lw) / 2, fy);
    }
  }

  void headerReservePx;
  return canvas.toDataURL('image/jpeg', 0.9);
}

function drawLogicalPageOnPdf(
  pdf: jsPDF,
  page: LogicalBookPage,
  originX: number,
  originY: number,
  spec: TrimSpec,
  config: BookPrintConfig,
  book: GeneratedBook,
  bookUsesEthiopic: boolean,
  useVectorNoto: boolean
) {
  if (page.kind === 'blank') {
    return;
  }

  if (page.kind === 'cover-image' && book.cover?.dataUrl) {
    const padX = spec.trimW * 0.08;
    const availW = spec.trimW - padX * 2;
    const availH = spec.trimH * 0.86;
    let coverW = availW;
    let coverH = coverW * 1.5;
    if (coverH > availH) {
      coverH = availH;
      coverW = coverH / 1.5;
    }
    const cx = originX + (spec.trimW - coverW) / 2;
    const cy = originY + (spec.trimH - coverH) / 2;
    pdf.addImage(book.cover.dataUrl, 'PNG', cx, cy, coverW, coverH, undefined, 'FAST');
    return;
  }

  // Fallback to high-res JPEG canvas ONLY when vector Noto fonts couldn't load (e.g. offline first run)
  if (!useVectorNoto && bookUsesEthiopic && typeof document !== 'undefined') {
    const dataUrl = renderEthiopicLogicalPageToDataUrl(page, spec, config, book);
    if (dataUrl) {
      pdf.addImage(
        dataUrl,
        'JPEG',
        originX,
        originY,
        spec.trimW,
        spec.trimH,
        undefined,
        'FAST'
      );
      return;
    }
  }

  const { leftMm, rightMm, isRecto } = getPageMarginsMm(
    page.physicalPageNumber,
    spec,
    config.mirrorMargins
  );
  const contentW = spec.trimW - leftMm - rightMm;

  // Running Header
  if (config.includeRunningHeaders && !page.suppressChrome && !page.isChapterOpener) {
    const headerPt = Math.max(7.5, spec.bodyFontPt * 0.78);
    pdf.setTextColor(100, 116, 139);
    const headerTitle = isRecto
      ? page.chapterTitle
        ? `Chapter ${page.chapterNumber}: ${page.chapterTitle}`.slice(0, 62)
        : book.title.slice(0, 62)
      : book.title.slice(0, 62);
    const headerY = originY + spec.topMm + 2.5 * spec.scale;
    if (isRecto) {
      drawMixedVectorLine(
        pdf,
        headerTitle,
        originX + spec.trimW - rightMm,
        headerY,
        headerPt,
        'normal',
        useVectorNoto,
        'right'
      );
    } else {
      drawMixedVectorLine(
        pdf,
        headerTitle,
        originX + leftMm,
        headerY,
        headerPt,
        'normal',
        useVectorNoto,
        'left'
      );
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.line(
      originX + leftMm,
      headerY + 2.2 * spec.scale,
      originX + spec.trimW - rightMm,
      headerY + 2.2 * spec.scale
    );
  }

  let yMm =
    spec.topMm +
    (config.includeRunningHeaders ? 7.5 * spec.scale : 0) +
    (page.kind === 'title'
      ? 28 * spec.scale
      : page.kind === 'copyright'
        ? 42 * spec.scale
        : page.isChapterOpener
          ? 8 * spec.scale
          : 0);

  for (const item of page.items) {
    const fc = getFontConfigForStyle(item.style, spec);
    pdf.setTextColor(fc.colorRgb[0], fc.colorRgb[1], fc.colorRgb[2]);

    const indent = item.indentLeftMm ?? 0;
    const lines = item.lines && item.lines.length > 0 ? item.lines : [item.text];
    const baselineOffsetMm = fc.fontPt * 0.352778 * 0.85;

    if (item.style === 'toc-item' && item.meta) {
      for (let li = 0; li < lines.length; li++) {
        const drawY = originY + yMm + baselineOffsetMm;
        drawMixedVectorLine(
          pdf,
          lines[li],
          originX + leftMm + indent,
          drawY,
          fc.fontPt,
          fc.fontStyle,
          useVectorNoto,
          'left'
        );
        if (li === lines.length - 1) {
          pdf.setTextColor(100, 116, 139);
          drawMixedVectorLine(
            pdf,
            item.meta,
            originX + leftMm + contentW,
            drawY,
            fc.fontPt,
            fc.fontStyle,
            useVectorNoto,
            'right'
          );
          pdf.setTextColor(fc.colorRgb[0], fc.colorRgb[1], fc.colorRgb[2]);
        }
        yMm += fc.lineMm;
      }
      yMm += item.gapAfterMm;
      continue;
    }

    for (const ln of lines) {
      const drawY = originY + yMm + baselineOffsetMm;
      drawMixedVectorLine(
        pdf,
        ln,
        originX + leftMm + indent,
        drawY,
        fc.fontPt,
        fc.fontStyle,
        useVectorNoto,
        'left'
      );
      yMm += fc.lineMm;
    }
    yMm += item.gapAfterMm;
  }

  // Page Number Footer
  if (!page.suppressChrome && page.bodyPageNumber) {
    const footerPt = Math.max(8, spec.bodyFontPt * 0.82);
    pdf.setTextColor(100, 116, 139);
    const footerY = originY + spec.trimH - spec.bottomMm * 0.45;
    if (config.mirrorMargins) {
      if (isRecto) {
        drawMixedVectorLine(
          pdf,
          String(page.bodyPageNumber),
          originX + spec.trimW - rightMm,
          footerY,
          footerPt,
          'normal',
          useVectorNoto,
          'right'
        );
      } else {
        drawMixedVectorLine(
          pdf,
          String(page.bodyPageNumber),
          originX + leftMm,
          footerY,
          footerPt,
          'normal',
          useVectorNoto,
          'left'
        );
      }
    } else {
      drawMixedVectorLine(
        pdf,
        String(page.bodyPageNumber),
        originX + spec.trimW / 2,
        footerY,
        footerPt,
        'normal',
        useVectorNoto,
        'center'
      );
    }
  }
}

export async function exportBookToPdfBlob(
  book: GeneratedBook,
  _legacyPages: PaginatedBookPage[],
  onProgress?: (pct: number) => void,
  printConfigInput?: Partial<BookPrintConfig>
): Promise<Blob> {
  const config: BookPrintConfig = {
    ...DEFAULT_BOOK_PRINT_CONFIG,
    ...printConfigInput,
  };
  await ensureVectorPrintFontsLoaded();
  const { pages, spec, bookUsesEthiopic } = buildTypesetBookPages(book, config);

  const pdf = new jsPDF({
    orientation: spec.isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const useVectorNoto = registerVectorFontsOnPdf(pdf, cachedVectorFonts);

  if (config.layoutMode === 'a4-booklet-2up') {
    const spreads = buildBookletSidePairs(pages.length, config.signaturePages);
    for (let sIdx = 0; sIdx < spreads.length; sIdx++) {
      if (sIdx > 0) pdf.addPage();
      if (sIdx % 3 === 0 || sIdx === spreads.length - 1) {
        onProgress?.(Math.round(((sIdx + 1) / spreads.length) * 100));
        await new Promise((r) => setTimeout(r, 0));
      }

      const [leftPageIdx, rightPageIdx] = spreads[sIdx];
      if (leftPageIdx !== null && pages[leftPageIdx]) {
        drawLogicalPageOnPdf(
          pdf,
          pages[leftPageIdx],
          0,
          0,
          spec,
          config,
          book,
          bookUsesEthiopic,
          useVectorNoto
        );
      }
      if (rightPageIdx !== null && pages[rightPageIdx]) {
        drawLogicalPageOnPdf(
          pdf,
          pages[rightPageIdx],
          spec.trimW,
          0,
          spec,
          config,
          book,
          bookUsesEthiopic,
          useVectorNoto
        );
      }
      if (config.includeCropMarks) {
        drawTrimAndFoldMarks(pdf, 0, 0, spec.trimW, spec.trimH, true);
      }
    }
    return pdf.output('blob');
  }

  const trimOffsetX = (spec.sheetW - spec.trimW) / 2;
  const trimOffsetY = (spec.sheetH - spec.trimH) / 2;

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage();
    if (i % 4 === 0 || i === pages.length - 1) {
      onProgress?.(Math.round(((i + 1) / pages.length) * 100));
      await new Promise((r) => setTimeout(r, 0));
    }

    drawLogicalPageOnPdf(
      pdf,
      pages[i],
      trimOffsetX,
      trimOffsetY,
      spec,
      config,
      book,
      bookUsesEthiopic,
      useVectorNoto
    );

    if (spec.needsCropMarks && config.includeCropMarks) {
      drawTrimAndFoldMarks(
        pdf,
        trimOffsetX,
        trimOffsetY,
        spec.trimW,
        spec.trimH,
        false
      );
    }
  }

  return pdf.output('blob');
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

export async function exportWrapCoverToPdfBlob(
  book: GeneratedBook,
  printConfigInput?: Partial<BookPrintConfig>
): Promise<{
  blob: Blob;
  spineWidthMm: number;
  wrapTotalWidthMm: number;
  wrapTotalHeightMm: number;
}> {
  const config: BookPrintConfig = {
    ...DEFAULT_BOOK_PRINT_CONFIG,
    ...printConfigInput,
  };
  await ensureVectorPrintFontsLoaded();
  const summary = computeBookPrintSummary(book, config);
  const {
    trimWidthMm,
    trimHeightMm,
    spineWidthMm,
    wrapBleedMm: bleed,
    wrapTotalWidthMm: totalW,
    wrapTotalHeightMm: totalH,
  } = summary;

  const pdf = new jsPDF({
    orientation: totalW >= totalH ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [totalW, totalH],
    compress: true,
  });
  const useVectorNoto = registerVectorFontsOnPdf(pdf, cachedVectorFonts);

  const coverConfig = book.cover ?? {
    style: 'heritage-emerald' as const,
    motif: 'ethiopian-tibeb' as const,
    authorName: 'Independent Author',
  };
  const palette = COVER_STYLES[coverConfig.style] ?? COVER_STYLES['heritage-emerald'];
  const bgRgb = hexToRgbTuple(palette.bgTop);
  const bgBottomRgb = hexToRgbTuple(palette.bgBottom);
  const frameRgb = hexToRgbTuple(palette.frame);
  const accentRgb = hexToRgbTuple(palette.accent);
  const titleRgb = hexToRgbTuple(palette.title);
  const mutedRgb = hexToRgbTuple(palette.muted);

  // Full bleed cover background
  pdf.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
  pdf.rect(0, 0, totalW, totalH, 'F');

  // Subtle lower tonal band
  pdf.setFillColor(bgBottomRgb[0], bgBottomRgb[1], bgBottomRgb[2]);
  pdf.rect(0, totalH * 0.45, totalW, totalH * 0.55, 'F');

  const backTrimX = bleed;
  const spineX = bleed + trimWidthMm;
  const frontTrimX = spineX + spineWidthMm;

  // Front cover artwork (with outer right/top/bottom bleed)
  const frontArtworkDataUrl =
    coverConfig.dataUrl ||
    (typeof document !== 'undefined' ? renderBookCoverToDataUrl(book, coverConfig) : '');
  if (frontArtworkDataUrl) {
    pdf.addImage(
      frontArtworkDataUrl,
      'PNG',
      frontTrimX,
      0,
      trimWidthMm + bleed,
      totalH,
      undefined,
      'FAST'
    );
  } else {
    pdf.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
    drawMixedVectorLine(
      pdf,
      book.title,
      frontTrimX + trimWidthMm / 2,
      bleed + trimHeightMm * 0.35,
      24,
      'bold',
      useVectorNoto,
      'center'
    );
  }

  // Spine panel styling & rotated title/author
  pdf.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
  pdf.rect(spineX, 0, spineWidthMm, totalH, 'F');

  if (spineWidthMm >= 4.2) {
    const spineCenterX = spineX + spineWidthMm / 2;
    const spineTextPt = Math.max(6.5, Math.min(11, spineWidthMm * 1.45));
    const spineLabel = coverConfig.authorName?.trim()
      ? `${book.title}  ·  ${coverConfig.authorName.trim()}`
      : book.title;
    const truncatedSpine = spineLabel.slice(0, 68);
    pdf.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
    const totalSpineW = Math.min(
      trimHeightMm - 42,
      measureMixedVectorWidth(pdf, truncatedSpine, spineTextPt, 'bold', useVectorNoto)
    );
    let cursorY = bleed + (trimHeightMm - totalSpineW) / 2;
    for (const run of splitScriptRuns(truncatedSpine)) {
      selectPdfRunFont(pdf, run.isEthiopic, 'bold', spineTextPt, useVectorNoto);
      pdf.text(run.text, spineCenterX - spineTextPt * 0.12, cursorY, {
        angle: -90,
      });
      cursorY += pdf.getTextWidth(run.text);
    }
  }

  // Back cover border & editorial typography
  const backSafePad = 16;
  const backFramePad = 10;
  pdf.setDrawColor(frameRgb[0], frameRgb[1], frameRgb[2]);
  pdf.setLineWidth(0.45);
  pdf.rect(
    backTrimX + backFramePad,
    bleed + backFramePad,
    trimWidthMm - backFramePad * 2,
    trimHeightMm - backFramePad * 2
  );

  const backContentX = backTrimX + backSafePad;
  const backContentW = trimWidthMm - backSafePad * 2;
  let backY = bleed + 26;

  pdf.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  const kicker = `${book.genre.toUpperCase()}  ·  ${getLanguageDisplay(book.language)}`;
  drawMixedVectorLine(
    pdf,
    kicker,
    backContentX,
    backY,
    9,
    'bold',
    useVectorNoto,
    'left'
  );
  backY += 9;

  pdf.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
  const titleLines = wrapTextForMetrics(
    book.title,
    backContentW,
    15,
    'bold',
    pdf,
    cachedMeasureCtx,
    ETHIOPIC_REGEX.test(book.title),
    useVectorNoto
  ).slice(0, 3);
  for (const ln of titleLines) {
    drawMixedVectorLine(pdf, ln, backContentX, backY, 15, 'bold', useVectorNoto, 'left');
    backY += 6.8;
  }

  if (book.subtitle?.trim()) {
    backY += 2;
    pdf.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
    const subLines = wrapTextForMetrics(
      book.subtitle.trim(),
      backContentW,
      10.5,
      'italic',
      pdf,
      cachedMeasureCtx,
      ETHIOPIC_REGEX.test(book.subtitle),
      useVectorNoto
    ).slice(0, 3);
    for (const ln of subLines) {
      drawMixedVectorLine(pdf, ln, backContentX, backY, 10.5, 'italic', useVectorNoto, 'left');
      backY += 5;
    }
  }

  pdf.setDrawColor(frameRgb[0], frameRgb[1], frameRgb[2]);
  pdf.setLineWidth(0.3);
  pdf.line(backContentX, backY + 2, backContentX + backContentW, backY + 2);
  backY += 10;

  const backBlurb =
    book.synopsis?.trim() ||
    book.chapters[0]?.sections[0]?.paragraphs[0]?.trim() ||
    `${book.title} — Prepared for commercial A4/paperback print binding.`;
  pdf.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
  const blurbLines = wrapTextForMetrics(
    backBlurb,
    backContentW,
    10.2,
    'normal',
    pdf,
    cachedMeasureCtx,
    ETHIOPIC_REGEX.test(backBlurb),
    useVectorNoto
  ).slice(0, 18);
  for (const ln of blurbLines) {
    drawMixedVectorLine(pdf, ln, backContentX, backY, 10.2, 'normal', useVectorNoto, 'left');
    backY += 5.2;
  }

  // Bottom back cover imprint + ISBN barcode box
  const footerBoxY = bleed + trimHeightMm - 34;
  pdf.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
  const imprintText = [
    config.publisherImprint.trim() || 'Qubee & Fidel Press',
    config.editionNotice.trim(),
  ]
    .filter(Boolean)
    .join(' · ');
  drawMixedVectorLine(
    pdf,
    imprintText,
    backContentX,
    footerBoxY + 8,
    8.5,
    'normal',
    useVectorNoto,
    'left'
  );
  drawMixedVectorLine(
    pdf,
    `${summary.logicalPages} pages · Spine ${spineWidthMm} mm`,
    backContentX,
    footerBoxY + 13.5,
    8,
    'normal',
    useVectorNoto,
    'left'
  );

  // Clean white barcode reservation box in lower-right of back cover
  const isbnW = 42;
  const isbnH = 22;
  const isbnX = backContentX + backContentW - isbnW;
  const isbnY = footerBoxY - 2;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(isbnX, isbnY, isbnW, isbnH, 'F');
  pdf.setTextColor(30, 41, 59);
  drawMixedVectorLine(
    pdf,
    config.isbnOrCatalog.trim() || 'ISBN / BARCODE AREA',
    isbnX + isbnW / 2,
    isbnY + 12,
    7.5,
    'bold',
    useVectorNoto,
    'center'
  );

  // Print-shop trim & spine fold crop marks strictly inside the 3mm bleed zone
  pdf.setDrawColor(255, 255, 255);
  pdf.setLineWidth(0.2);
  const drawMark = (x1: number, y1: number, x2: number, y2: number) => {
    pdf.setDrawColor(0, 0, 0);
    pdf.line(x1, y1, x2, y2);
  };
  // Outer trim ticks
  drawMark(0, bleed, bleed - 0.8, bleed);
  drawMark(bleed, 0, bleed, bleed - 0.8);
  drawMark(totalW - bleed + 0.8, bleed, totalW, bleed);
  drawMark(totalW - bleed, 0, totalW - bleed, bleed - 0.8);
  drawMark(0, totalH - bleed, bleed - 0.8, totalH - bleed);
  drawMark(bleed, totalH - bleed + 0.8, bleed, totalH);
  drawMark(totalW - bleed + 0.8, totalH - bleed, totalW, totalH - bleed);
  drawMark(totalW - bleed, totalH - bleed + 0.8, totalW - bleed, totalH);
  // Spine score fold ticks at top & bottom bleed
  drawMark(spineX, 0, spineX, bleed - 0.5);
  drawMark(spineX, totalH - bleed + 0.5, spineX, totalH);
  drawMark(frontTrimX, 0, frontTrimX, bleed - 0.5);
  drawMark(frontTrimX, totalH - bleed + 0.5, frontTrimX, totalH);

  return {
    blob: pdf.output('blob'),
    spineWidthMm,
    wrapTotalWidthMm: totalW,
    wrapTotalHeightMm: totalH,
  };
}

export async function exportBookToDocxBlob(
  book: GeneratedBook,
  printConfigInput?: Partial<BookPrintConfig>
): Promise<Blob> {
  const config: BookPrintConfig = {
    ...DEFAULT_BOOK_PRINT_CONFIG,
    ...printConfigInput,
  };
  const spec = resolveTrimSpec(config);
  const docFont = 'Noto Sans Ethiopic';
  const bodySizeHalfPt = Math.round(spec.bodyFontPt * 2);
  const lineSpacingTwips = Math.round(spec.bodyFontPt * spec.lineHeight * 20);

  const pageSizeObj = {
    width: convertMillimetersToTwip(spec.trimW),
    height: convertMillimetersToTwip(spec.trimH),
  };

  const baseMargins = {
    top: convertMillimetersToTwip(spec.topMm),
    bottom: convertMillimetersToTwip(spec.bottomMm),
    left: convertMillimetersToTwip(spec.outerMm),
    right: convertMillimetersToTwip(spec.outerMm),
    gutter: convertMillimetersToTwip(spec.gutterMm),
    header: convertMillimetersToTwip(Math.max(8, spec.topMm * 0.5)),
    footer: convertMillimetersToTwip(Math.max(8, spec.bottomMm * 0.5)),
  };

  // Front Matter Section
  const frontChildren: Paragraph[] = [];

  if (config.includeCoverPage && book.cover?.dataUrl) {
    const coverBytes = dataUrlToUint8Array(book.cover.dataUrl);
    const maxCoverW = Math.round(spec.trimW * 2.15);
    const maxCoverH = Math.round(maxCoverW * 1.5);
    frontChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 120 },
        children: [
          new ImageRun({
            type: 'png',
            data: coverBytes,
            transformation: {
              width: maxCoverW,
              height: maxCoverH,
            },
          }),
        ],
      })
    );
    frontChildren.push(new Paragraph({ children: [new PageBreak()] }));
  }

  // Title Page
  frontChildren.push(
    new Paragraph({
      spacing: { before: 1600, after: 220 },
      children: [
        new TextRun({
          text: `${book.genre}  ·  ${getLanguageDisplay(book.language)}`,
          size: Math.max(16, bodySizeHalfPt - 2),
          bold: true,
          font: docFont,
          color: '0F766E',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 280 },
      children: [
        new TextRun({
          text: book.title,
          bold: true,
          size: Math.round(spec.bodyFontPt * 4.4),
          font: docFont,
          color: '0F172A',
        }),
      ],
    })
  );

  if (book.subtitle) {
    frontChildren.push(
      new Paragraph({
        spacing: { after: 280 },
        children: [
          new TextRun({
            text: book.subtitle,
            size: Math.round(spec.bodyFontPt * 2.5),
            font: docFont,
            color: '475569',
          }),
        ],
      })
    );
  }

  if (book.cover?.authorName?.trim()) {
    frontChildren.push(
      new Paragraph({
        spacing: { after: 320 },
        children: [
          new TextRun({
            text: `By ${book.cover.authorName.trim()}`,
            bold: true,
            size: bodySizeHalfPt + 2,
            font: docFont,
            color: '0F766E',
          }),
        ],
      })
    );
  }

  if (book.synopsis) {
    frontChildren.push(
      new Paragraph({
        spacing: { after: 360, line: lineSpacingTwips },
        widowControl: true,
        children: [
          new TextRun({
            text: book.synopsis,
            size: bodySizeHalfPt,
            font: docFont,
            color: '334155',
          }),
        ],
      })
    );
  }

  if (config.includeCopyrightPage) {
    frontChildren.push(new Paragraph({ children: [new PageBreak()] }));
    frontChildren.push(
      new Paragraph({
        spacing: { before: 2400, after: 180 },
        children: [
          new TextRun({
            text: book.title,
            bold: true,
            size: bodySizeHalfPt + 2,
            font: docFont,
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: [
              config.editionNotice.trim(),
              config.publisherImprint.trim(),
              config.isbnOrCatalog.trim() ? `ISBN / Catalog: ${config.isbnOrCatalog.trim()}` : '',
            ]
              .filter(Boolean)
              .join('  ·  '),
            size: Math.max(16, bodySizeHalfPt - 4),
            font: docFont,
            color: '475569',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `Prepared for A4 Book Printing (${Math.round(spec.trimW)} × ${Math.round(spec.trimH)} mm · Binding gutter ${Math.round(spec.gutterMm)} mm).`,
            size: Math.max(16, bodySizeHalfPt - 4),
            font: docFont,
            color: '64748B',
          }),
        ],
      })
    );
  }

  // Table of Contents
  frontChildren.push(new Paragraph({ children: [new PageBreak()] }));
  frontChildren.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      keepNext: true,
      spacing: { after: 240 },
      children: [
        new TextRun({
          text: 'Table of Contents',
          bold: true,
          size: Math.round(spec.bodyFontPt * 2.8),
          font: docFont,
          color: '0F172A',
        }),
      ],
    })
  );

  for (const ch of book.chapters) {
    frontChildren.push(
      new Paragraph({
        spacing: { after: 110 },
        children: [
          new TextRun({
            text: `${ch.chapterNumber}. ${ch.chapterTitle}`,
            size: bodySizeHalfPt,
            font: docFont,
            color: '1E293B',
          }),
        ],
      })
    );
  }

  const sections: ISectionOptions[] = [
    {
      properties: {
        page: {
          size: pageSizeObj,
          margin: baseMargins,
        },
        titlePage: true,
      },
      children: frontChildren,
    },
  ];

  // Chapter Sections (each chapter cleanly supports recto starts + alternating odd/even running headers!)
  book.chapters.forEach((ch, idx) => {
    const chChildren: Paragraph[] = [
      new Paragraph({
        keepNext: true,
        spacing: { before: 120, after: 80 },
        children: [
          new TextRun({
            text: `CHAPTER ${ch.chapterNumber}`,
            bold: true,
            size: Math.max(16, bodySizeHalfPt - 3),
            font: docFont,
            color: '0F766E',
          }),
        ],
      }),
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        keepNext: true,
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: ch.chapterTitle,
            bold: true,
            size: Math.round(spec.bodyFontPt * 3.1),
            font: docFont,
            color: '0F172A',
          }),
        ],
      }),
    ];

    if (ch.settingCue || ch.narrativeArcBeat) {
      const cueLine = [ch.settingCue, ch.narrativeArcBeat].filter(Boolean).join('  ·  ');
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { after: 180 },
          children: [
            new TextRun({
              text: cueLine,
              italics: true,
              size: Math.max(16, bodySizeHalfPt - 2),
              font: docFont,
              color: '0F766E',
            }),
          ],
        })
      );
    }

    if (ch.epigraph?.quote) {
      chChildren.push(
        new Paragraph({
          indent: { left: 480, right: 360 },
          spacing: { before: 80, after: 220, line: lineSpacingTwips },
          widowControl: true,
          children: [
            new TextRun({
              text: `“${ch.epigraph.quote}”`,
              italics: true,
              size: Math.max(18, bodySizeHalfPt - 1),
              font: docFont,
              color: '475569',
            }),
            ...(ch.epigraph.attribution
              ? [
                  new TextRun({
                    text: `  — ${ch.epigraph.attribution}`,
                    size: Math.max(16, bodySizeHalfPt - 3),
                    font: docFont,
                    color: '64748B',
                  }),
                ]
              : []),
          ],
        })
      );
    }

    for (const sec of ch.sections) {
      if (sec.heading) {
        chChildren.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            keepNext: true,
            spacing: { before: 240, after: 120 },
            children: [
              new TextRun({
                text: sec.heading,
                bold: true,
                size: Math.round(spec.bodyFontPt * 2.3),
                font: docFont,
                color: '0F766E',
              }),
            ],
          })
        );
      }

      for (const para of sec.paragraphs) {
        if (!para.trim()) continue;
        chChildren.push(
          new Paragraph({
            widowControl: true,
            spacing: { after: 160, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: para.trim(),
                size: bodySizeHalfPt,
                font: docFont,
                color: '1E293B',
              }),
            ],
          })
        );
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 240, after: 100 },
          children: [
            new TextRun({
              text: '5-Discipline Synthesis Matrix',
              bold: true,
              size: Math.max(18, bodySizeHalfPt - 1),
              font: docFont,
              color: '0F766E',
            }),
          ],
        })
      );
      for (const ins of ch.disciplineInsights) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 120, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `${ins.discipline} — ${ins.conceptName}${ins.keyThinkerOrTheory ? ` (${ins.keyThinkerOrTheory})` : ''}: `,
                bold: true,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '0F172A',
              }),
              new TextRun({
                text: `${ins.explanation}${ins.practicalApplication ? ` Practice: ${ins.practicalApplication}` : ''}`,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '334155',
              }),
            ],
          })
        );
      }
    }

    if (ch.caseStudy?.scenario) {
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 220, after: 80 },
          children: [
            new TextRun({
              text: `Exemplary Case Study: ${ch.caseStudy.title}`,
              bold: true,
              size: Math.max(18, bodySizeHalfPt - 1),
              font: docFont,
              color: '0F766E',
            }),
          ],
        }),
        new Paragraph({
          indent: { left: 240 },
          widowControl: true,
          spacing: { after: 100, line: lineSpacingTwips },
          children: [
            new TextRun({
              text: ch.caseStudy.scenario,
              size: bodySizeHalfPt,
              font: docFont,
              color: '1E293B',
            }),
          ],
        })
      );
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 120, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `Multi-Lens Analysis: ${ch.caseStudy.interdisciplinaryAnalysis}`,
                italics: true,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '475569',
              }),
            ],
          })
        );
      }
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 220, after: 80 },
          children: [
            new TextRun({
              text: `Mastery Protocol: ${ch.actionProtocol.pillarTitle}`,
              bold: true,
              size: Math.max(18, bodySizeHalfPt - 1),
              font: docFont,
              color: '0F766E',
            }),
          ],
        })
      );
      (ch.actionProtocol.steps ?? []).forEach((st, idx) => {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 80, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `${idx + 1}. ${st}`,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '1E293B',
              }),
            ],
          })
        );
      });
      if (ch.actionProtocol.socraticQuestion) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 120, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `Socratic Inquiry: ${ch.actionProtocol.socraticQuestion}`,
                italics: true,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '0F766E',
              }),
            ],
          })
        );
      }
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 240, after: 100 },
          children: [
            new TextRun({
              text: 'Literary & Cultural Notes',
              bold: true,
              size: Math.max(18, bodySizeHalfPt - 2),
              font: docFont,
              color: '0F766E',
            }),
          ],
        })
      );
      for (const note of ch.culturalNotes) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 100, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `${note.term}: `,
                bold: true,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '0F172A',
              }),
              new TextRun({
                text: note.meaning,
                size: Math.max(18, bodySizeHalfPt - 2),
                font: docFont,
                color: '475569',
              }),
            ],
          })
        );
      }
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      const epVerifiedCount = (ep.sources ?? []).filter((s) => s.verifiedBySearch).length;
      chChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 240, after: 100 },
          children: [
            new TextRun({
              text: `Evidence Review & Counter-Arguments (${epVerifiedCount} search-verified source${epVerifiedCount === 1 ? '' : 's'})`,
              bold: true,
              size: Math.max(18, bodySizeHalfPt - 2),
              font: docFont,
              color: '0F766E',
            }),
          ],
        })
      );
      for (const cl of ep.claims ?? []) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            widowControl: true,
            spacing: { after: 80, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: `[${cl.status.toUpperCase()}] ${cl.claim}: `,
                bold: true,
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '0F172A',
              }),
              new TextRun({
                text: cl.evidenceSummary,
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '334155',
              }),
            ],
          })
        );
      }
      if (Array.isArray(ep.counterArguments) && ep.counterArguments.length > 0) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            spacing: { after: 80, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: 'Counter-Arguments: ',
                bold: true,
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '92400E',
              }),
              new TextRun({
                text: ep.counterArguments.join(' | '),
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '334155',
              }),
            ],
          })
        );
      }
      if (Array.isArray(ep.limitations) && ep.limitations.length > 0) {
        chChildren.push(
          new Paragraph({
            indent: { left: 240 },
            spacing: { after: 80, line: lineSpacingTwips },
            children: [
              new TextRun({
                text: 'Scope & Limitations: ',
                bold: true,
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '475569',
              }),
              new TextRun({
                text: ep.limitations.join(' | '),
                size: Math.max(17, bodySizeHalfPt - 3),
                font: docFont,
                color: '475569',
              }),
            ],
          })
        );
      }
    }

    const rectoHeader = new Header({
      children: [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text: `${ch.chapterNumber}. ${ch.chapterTitle}`,
              size: 16,
              font: docFont,
              color: '64748B',
            }),
          ],
        }),
      ],
    });

    const versoHeader = new Header({
      children: [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          children: [
            new TextRun({
              text: book.title,
              size: 16,
              font: docFont,
              color: '64748B',
            }),
          ],
        }),
      ],
    });

    const footerParagraph = (align: (typeof AlignmentType)[keyof typeof AlignmentType]) =>
      new Footer({
        children: [
          new Paragraph({
            alignment: align,
            children: [
              new TextRun({
                children: [PageNumber.CURRENT],
                size: 17,
                font: docFont,
                color: '64748B',
              }),
            ],
          }),
        ],
      });

    sections.push({
      properties: {
        type: config.rectoChapterStart ? SectionType.ODD_PAGE : SectionType.NEXT_PAGE,
        titlePage: true,
        page: {
          size: pageSizeObj,
          margin: baseMargins,
          ...(idx === 0 ? { pageNumbers: { start: 1 } } : {}),
        },
      },
      headers: config.includeRunningHeaders
        ? {
            default: rectoHeader,
            even: versoHeader,
            first: new Header({ children: [] }),
          }
        : undefined,
      footers: {
        default: footerParagraph(
          config.mirrorMargins ? AlignmentType.RIGHT : AlignmentType.CENTER
        ),
        even: footerParagraph(
          config.mirrorMargins ? AlignmentType.LEFT : AlignmentType.CENTER
        ),
        first: footerParagraph(AlignmentType.CENTER),
      },
      children: chChildren,
    });
  });

  const docxBibliography = compileBookBibliography(book);
  if (docxBibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    const bibChildren: Paragraph[] = [
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 120 },
        children: [
          new TextRun({
            text: 'References & Bibliography',
            bold: true,
            size: Math.round(spec.bodyFontPt * 3.1),
            font: docFont,
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 280 },
        children: [
          new TextRun({
            text: `${styleLabel} · ${docxBibliography.length} unique source(s)`,
            italics: true,
            size: Math.max(18, bodySizeHalfPt - 2),
            font: docFont,
            color: '0F766E',
          }),
        ],
      }),
    ];
    docxBibliography.forEach((src, i) => {
      bibChildren.push(
        new Paragraph({
          indent: { left: 360, hanging: 360 },
          widowControl: true,
          spacing: { after: 120, line: lineSpacingTwips },
          children: [
            new TextRun({
              text: `${src.verifiedBySearch ? '[Search-Verified] ' : '[Ref] '}`,
              bold: true,
              size: Math.max(17, bodySizeHalfPt - 3),
              font: docFont,
              color: src.verifiedBySearch ? '0F766E' : '64748B',
            }),
            new TextRun({
              text: formatCitation(src, activeStyle, i + 1),
              size: Math.max(18, bodySizeHalfPt - 2),
              font: docFont,
              color: '1E293B',
            }),
          ],
        })
      );
    });
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSizeObj, margin: baseMargins },
      },
      children: bibChildren,
    });
  }

  const doc = new Document({
    creator: book.cover?.authorName || config.publisherImprint || 'Qubee & Fidel Studio',
    title: book.title,
    description: book.subtitle || book.synopsis,
    evenAndOddHeaderAndFooters: config.mirrorMargins || config.includeRunningHeaders,
    sections,
  });

  return Packer.toBlob(doc);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function exportBookToEpubBlob(book: GeneratedBook): Promise<Blob> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.folder('META-INF')?.file(
    'container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const oebps = zip.folder('OEBPS')!;
  oebps.file(
    'style.css',
    `body { font-family: "Noto Sans Ethiopic", "DM Sans", Georgia, serif; line-height: 1.65; color: #1e293b; margin: 1.5rem; }
h1, h2 { color: #0f172a; line-height: 1.25; }
h2 { color: #0f766e; margin-top: 1.5rem; }
p { margin: 0.75rem 0; }
.meta { color: #475569; font-size: 0.9rem; }
.setting-cue { color: #0f766e; font-style: italic; font-size: 0.9rem; margin-bottom: 0.75rem; }
.epigraph { margin: 1rem 1.5rem; font-style: italic; color: #475569; }
.epigraph-attr { display: block; margin-top: 0.25rem; font-style: normal; font-size: 0.85rem; color: #64748b; }
.cultural-notes { margin-top: 1.5rem; border-top: 1px solid #e2e8f0; padding-top: 0.75rem; font-size: 0.9rem; color: #475569; }`
  );

  let hasCover = false;
  if (book.cover?.dataUrl) {
    hasCover = true;
    oebps.file('cover.png', dataUrlToUint8Array(book.cover.dataUrl));
  }

  const manifestItems: string[] = [
    '<item id="css" href="style.css" media-type="text/css"/>',
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
  ];
  if (hasCover) {
    manifestItems.push('<item id="cover-img" href="cover.png" media-type="image/png" properties="cover-image"/>');
  }

  const spineItems: string[] = [];
  const navLinks: string[] = [];

  // Title page
  const titleHtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(book.language)}">
<head><title>${escapeXml(book.title)}</title><link rel="stylesheet" href="style.css"/></head>
<body>
${hasCover ? '<p style="text-align:center"><img src="cover.png" alt="Cover" style="max-width:100%;height:auto"/></p>' : ''}
<h1>${escapeXml(book.title)}</h1>
${book.subtitle ? `<p class="meta">${escapeXml(book.subtitle)}</p>` : ''}
<p class="meta">${escapeXml(book.genre)} · ${escapeXml(getLanguageDisplay(book.language))}</p>
${book.synopsis ? `<p>${escapeXml(book.synopsis)}</p>` : ''}
</body>
</html>`;
  oebps.file('title.xhtml', titleHtml);
  manifestItems.push('<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>');
  spineItems.push('<itemref idref="title"/>');
  navLinks.push(`<li><a href="title.xhtml">${escapeXml(book.title)}</a></li>`);

  book.chapters.forEach((ch, idx) => {
    const fileName = `ch_${idx + 1}.xhtml`;
    const cueHtml =
      ch.settingCue || ch.narrativeArcBeat
        ? `<p class="setting-cue">${escapeXml([ch.settingCue, ch.narrativeArcBeat].filter(Boolean).join(' · '))}</p>`
        : '';
    const epigraphHtml = ch.epigraph?.quote
      ? `<blockquote class="epigraph">“${escapeXml(ch.epigraph.quote)}”${ch.epigraph.attribution ? `<span class="epigraph-attr">— ${escapeXml(ch.epigraph.attribution)}</span>` : ''}</blockquote>`
      : '';
    const bodySections = ch.sections
      .map((sec) => {
        const headingHtml = sec.heading ? `<h2>${escapeXml(sec.heading)}</h2>` : '';
        const parasHtml = sec.paragraphs
          .filter((p) => p.trim())
          .map((p) => `<p>${escapeXml(p.trim())}</p>`)
          .join('\n');
        return `${headingHtml}\n${parasHtml}`;
      })
      .join('\n');
    const insightsHtml =
      Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0
        ? `<aside class="cultural-notes"><p><strong>5-Discipline Synthesis Matrix</strong></p>${ch.disciplineInsights
            .map(
              (ins) =>
                `<p><strong>${escapeXml(ins.discipline)} — ${escapeXml(ins.conceptName)}</strong>${ins.keyThinkerOrTheory ? ` (<em>${escapeXml(ins.keyThinkerOrTheory)}</em>)` : ''}: ${escapeXml(ins.explanation)} <em>Practice:</em> ${escapeXml(ins.practicalApplication)}</p>`
            )
            .join('\n')}</aside>`
        : '';
    const caseHtml = ch.caseStudy?.scenario
      ? `<aside class="cultural-notes"><p><strong>Exemplary Case Study: ${escapeXml(ch.caseStudy.title)}</strong></p><p>${escapeXml(ch.caseStudy.scenario)}</p>${ch.caseStudy.interdisciplinaryAnalysis ? `<p><em>Multi-Lens Analysis:</em> ${escapeXml(ch.caseStudy.interdisciplinaryAnalysis)}</p>` : ''}</aside>`
      : '';
    const protocolHtml =
      ch.actionProtocol &&
      (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)
        ? `<aside class="cultural-notes"><p><strong>Mastery Protocol: ${escapeXml(ch.actionProtocol.pillarTitle)}</strong></p>${
            ch.actionProtocol.steps?.length > 0
              ? `<ol>${ch.actionProtocol.steps.map((s) => `<li>${escapeXml(s)}</li>`).join('')}</ol>`
              : ''
          }${ch.actionProtocol.socraticQuestion ? `<p><em>Socratic Inquiry:</em> ${escapeXml(ch.actionProtocol.socraticQuestion)}</p>` : ''}</aside>`
        : '';
    const notesHtml =
      Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0
        ? `<aside class="cultural-notes"><p><strong>Literary &amp; Scholarly Notes</strong></p>${ch.culturalNotes.map((n) => `<p><strong>${escapeXml(n.term)}:</strong> ${escapeXml(n.meaning)}</p>`).join('\n')}</aside>`
        : '';
    const epubStyle = book.citationStyle ?? 'apa';
    const evidenceHtml = ch.evidencePack
      ? `<aside class="cultural-notes"><p><strong>Evidence Review &amp; Counter-Arguments (${(ch.evidencePack.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)</strong></p>${(
          ch.evidencePack.claims ?? []
        )
          .map(
            (cl) =>
              `<p><strong>[${escapeXml(cl.status.toUpperCase())}] ${escapeXml(cl.claim)}:</strong> ${escapeXml(cl.evidenceSummary)}</p>`
          )
          .join('\n')}${
          ch.evidencePack.counterArguments?.length
            ? `<p><em>Counter-Arguments:</em> ${escapeXml(ch.evidencePack.counterArguments.join(' | '))}</p>`
            : ''
        }${
          ch.evidencePack.limitations?.length
            ? `<p><em>Limitations:</em> ${escapeXml(ch.evidencePack.limitations.join(' | '))}</p>`
            : ''
        }</aside>`
      : '';

    const chHtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(book.language)}">
<head><title>${escapeXml(ch.chapterTitle)}</title><link rel="stylesheet" href="style.css"/></head>
<body>
<h1>Chapter ${ch.chapterNumber}: ${escapeXml(ch.chapterTitle)}</h1>
${cueHtml}
${epigraphHtml}
${bodySections}
${insightsHtml}
${caseHtml}
${protocolHtml}
${notesHtml}
${evidenceHtml}
</body>
</html>`;
    oebps.file(fileName, chHtml);
    const itemId = `ch_${idx + 1}`;
    manifestItems.push(`<item id="${itemId}" href="${fileName}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${itemId}"/>`);
    navLinks.push(`<li><a href="${fileName}">Chapter ${ch.chapterNumber}: ${escapeXml(ch.chapterTitle)}</a></li>`);
    void epubStyle;
  });

  const epubBibliography = compileBookBibliography(book);
  if (epubBibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    const bibHtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(book.language)}">
<head><title>References &amp; Bibliography</title><link rel="stylesheet" href="style.css"/></head>
<body>
<h1>References &amp; Bibliography</h1>
<p class="setting-cue">${escapeXml(styleLabel)} · ${epubBibliography.length} unique source(s)</p>
<ol>${epubBibliography
      .map((src, i) => {
        const safeUrl = sanitizeSafeHttpUrl(src.url);
        const tag = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
        const urlPart = safeUrl ? ` <a href="${escapeXml(safeUrl)}">${escapeXml(safeUrl)}</a>` : '';
        return `<li><strong>${escapeXml(tag)}</strong>${escapeXml(formatCitation(src, activeStyle, i + 1))}${urlPart}</li>`;
      })
      .join('\n')}</ol>
</body>
</html>`;
    oebps.file('bibliography.xhtml', bibHtml);
    manifestItems.push(`<item id="bibliography" href="bibliography.xhtml" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="bibliography"/>`);
    navLinks.push(`<li><a href="bibliography.xhtml">References &amp; Bibliography</a></li>`);
  }

  oebps.file(
    'nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title><link rel="stylesheet" href="style.css"/></head>
<body>
<nav epub:type="toc" id="toc">
  <h1>Contents</h1>
  <ol>${navLinks.join('\n')}</ol>
</nav>
</body>
</html>`
  );

  const author = escapeXml(book.cover?.authorName || 'Qubee & Fidel Studio');
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  oebps.file(
    'package.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">urn:uuid:${escapeXml(book.id)}</dc:identifier>
    <dc:title>${escapeXml(book.title)}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:language>${escapeXml(book.language === 'trilingual' ? 'om' : book.language)}</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>${manifestItems.join('\n    ')}</manifest>
  <spine>${spineItems.join('\n    ')}</spine>
</package>`
  );

  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
}

export async function exportChapterMediaBundleZip(
  items: Array<{ fileName: string; blobOrText: Blob | string }>
): Promise<Blob> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.fileName, item.blobOrText);
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}

export type DocumentExportFormatId =
  | 'pdf'
  | 'wrap-cover-pdf'
  | 'docx'
  | 'doc'
  | 'odt'
  | 'rtf'
  | 'epub'
  | 'fb2'
  | 'html'
  | 'md'
  | 'tex'
  | 'txt'
  | 'csv'
  | 'json';

export interface DocumentExportFormatMeta {
  id: DocumentExportFormatId;
  label: string;
  extension: string;
  mimeType: string;
  kind: ExportArtifactKind;
  category: 'Print & Office' | 'E-Book & Web' | 'Text & Academic';
  description: string;
}

export const DOCUMENT_EXPORT_FORMATS: DocumentExportFormatMeta[] = [
  {
    id: 'pdf',
    label: 'PDF Print Book (.pdf)',
    extension: 'pdf',
    mimeType: 'application/pdf',
    kind: 'pdf',
    category: 'Print & Office',
    description: 'Print-ready vector PDF (A4, Booklet, A5, or 6×9)',
  },
  {
    id: 'wrap-cover-pdf',
    label: 'Wrap Cover PDF (.pdf)',
    extension: 'pdf',
    mimeType: 'application/pdf',
    kind: 'pdf',
    category: 'Print & Office',
    description: 'Full wrap cover with calculated spine width',
  },
  {
    id: 'docx',
    label: 'Microsoft Word (.docx)',
    extension: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'docx',
    category: 'Print & Office',
    description: 'Styled OOXML Word manuscript with TOC & headers',
  },
  {
    id: 'doc',
    label: 'Word Legacy (.doc)',
    extension: 'doc',
    mimeType: 'application/msword',
    kind: 'doc',
    category: 'Print & Office',
    description: 'Word 97–2003 / WPS / Office-compatible .doc file',
  },
  {
    id: 'odt',
    label: 'OpenDocument Text (.odt)',
    extension: 'odt',
    mimeType: 'application/vnd.oasis.opendocument.text',
    kind: 'odt',
    category: 'Print & Office',
    description: 'Open-standard ODT for LibreOffice & Google Docs',
  },
  {
    id: 'rtf',
    label: 'Rich Text Format (.rtf)',
    extension: 'rtf',
    mimeType: 'application/rtf',
    kind: 'rtf',
    category: 'Print & Office',
    description: 'Universal RTF with full Qubee & Fidel Unicode',
  },
  {
    id: 'epub',
    label: 'EPUB 3 E-Book (.epub)',
    extension: 'epub',
    mimeType: 'application/epub+zip',
    kind: 'epub',
    category: 'E-Book & Web',
    description: 'Reflowable e-book for Apple Books, Kobo & Kindle',
  },
  {
    id: 'fb2',
    label: 'FictionBook 2.0 (.fb2)',
    extension: 'fb2',
    mimeType: 'application/x-fictionbook+xml',
    kind: 'fb2',
    category: 'E-Book & Web',
    description: 'XML e-reader format for Calibre, KOReader & FBReader',
  },
  {
    id: 'html',
    label: 'Standalone HTML5 (.html)',
    extension: 'html',
    mimeType: 'text/html;charset=utf-8',
    kind: 'html',
    category: 'E-Book & Web',
    description: 'Interactive web edition with dark mode & print CSS',
  },
  {
    id: 'md',
    label: 'Markdown (.md)',
    extension: 'md',
    mimeType: 'text/markdown;charset=utf-8',
    kind: 'md',
    category: 'Text & Academic',
    description: 'Clean Markdown for Obsidian, Notion & Pandoc',
  },
  {
    id: 'tex',
    label: 'LaTeX Source (.tex)',
    extension: 'tex',
    mimeType: 'application/x-tex;charset=utf-8',
    kind: 'tex',
    category: 'Text & Academic',
    description: 'XeLaTeX / LuaLaTeX book typesetting source',
  },
  {
    id: 'txt',
    label: 'Plain Text (.txt)',
    extension: 'txt',
    mimeType: 'text/plain;charset=utf-8',
    kind: 'txt',
    category: 'Text & Academic',
    description: 'Formatted UTF-8 plain text manuscript',
  },
  {
    id: 'csv',
    label: 'Chapter & Knowledge Table (.csv)',
    extension: 'csv',
    mimeType: 'text/csv;charset=utf-8',
    kind: 'csv',
    category: 'Text & Academic',
    description: 'Spreadsheet index of chapters, beats & insights',
  },
  {
    id: 'json',
    label: 'Studio Manuscript (.json)',
    extension: 'json',
    mimeType: 'application/json;charset=utf-8',
    kind: 'json',
    category: 'Text & Academic',
    description: 'Complete structured book data with all metadata',
  },
];

function sanitizeExportSlug(title: string): string {
  return (
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'book-manuscript'
  );
}

function encodeRtfText(input: string): string {
  const str = String(input ?? '');
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code === 0x0d) continue;
    if (code === 0x0a) {
      out += '\\par\n';
    } else if (code === 0x09) {
      out += '\\tab ';
    } else if (code === 0x5c || code === 0x7b || code === 0x7d) {
      out += `\\${str[i]}`;
    } else if (code >= 0x20 && code <= 0x7e) {
      out += str[i];
    } else {
      // RTF signed 16-bit integer for UTF-16 code unit
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

export async function exportBookToRtfBlob(book: GeneratedBook): Promise<Blob> {
  const author = book.cover?.authorName || 'Qubee & Fidel Press';
  const lines: string[] = [
    '{\\rtf1\\ansi\\ansicpg65001\\uc1\\deff0',
    '{\\fonttbl{\\f0\\froman\\fcharset0 Georgia;}{\\f1\\fswiss\\fcharset0 Noto Sans Ethiopic;}{\\f2\\fswiss\\fcharset0 Calibri;}}',
    '{\\colortbl;\\red15\\green23\\blue42;\\red15\\green118\\blue110;\\red71\\green85\\blue105;}',
    `{\\info{\\title ${encodeRtfText(book.title)}}{\\author ${encodeRtfText(author)}}}`,
    '\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440',
    '\\plain\\f0\\fs22\\cf1',
  ];

  // Footer with page number
  lines.push('{\\footer\\pard\\qc\\f2\\fs18\\cf3 Page {\\field{\\*\\fldinst PAGE}}\\par}');

  // Title Block
  lines.push('\\pard\\qc\\sb720\\sa180\\f0\\b\\fs48\\cf1 ' + encodeRtfText(book.title) + '\\b0\\par');
  if (book.subtitle?.trim()) {
    lines.push('\\pard\\qc\\sa180\\f0\\i\\fs28\\cf3 ' + encodeRtfText(book.subtitle.trim()) + '\\i0\\par');
  }
  lines.push(
    '\\pard\\qc\\sa120\\f2\\fs22\\cf2 ' +
      encodeRtfText(`${book.genre}  |  ${getLanguageDisplay(book.language)}`) +
      '\\par'
  );
  lines.push('\\pard\\qc\\sa360\\f2\\fs22\\cf3 ' + encodeRtfText(`By ${author}`) + '\\par');

  if (book.synopsis?.trim()) {
    lines.push('\\pard\\qj\\sl320\\slmult1\\sa280\\f0\\fs22\\cf1 ' + encodeRtfText(book.synopsis.trim()) + '\\par');
  }

  for (const ch of book.chapters) {
    lines.push('\\page');
    lines.push(
      '\\pard\\qc\\sb240\\sa100\\f2\\b\\fs20\\cf2 ' +
        encodeRtfText(`CHAPTER ${ch.chapterNumber}`) +
        '\\b0\\par'
    );
    lines.push(
      '\\pard\\qc\\sa200\\f0\\b\\fs34\\cf1 ' + encodeRtfText(ch.chapterTitle) + '\\b0\\par'
    );

    if (ch.settingCue?.trim()) {
      lines.push(
        '\\pard\\qc\\sa180\\f2\\i\\fs20\\cf3 ' + encodeRtfText(ch.settingCue.trim()) + '\\i0\\par'
      );
    }

    if (ch.epigraph?.quote?.trim()) {
      lines.push(
        '\\pard\\li720\\ri720\\sa80\\f0\\i\\fs21\\cf3 "' +
          encodeRtfText(ch.epigraph.quote.trim()) +
          '"\\i0\\par'
      );
      if (ch.epigraph.attribution?.trim()) {
        lines.push(
          '\\pard\\li720\\ri720\\qr\\sa220\\f2\\fs19\\cf3 ' +
            encodeRtfText(`— ${ch.epigraph.attribution.trim()}`) +
            '\\par'
        );
      }
    }

    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        lines.push(
          '\\pard\\keepn\\sb220\\sa100\\f2\\b\\fs26\\cf2 ' +
            encodeRtfText(sec.heading.trim()) +
            '\\b0\\par'
        );
      }
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          lines.push(
            '\\pard\\qj\\fi360\\sl320\\slmult1\\sa140\\f0\\fs22\\cf1 ' +
              encodeRtfText(p.trim()) +
              '\\par'
          );
        }
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      lines.push(
        '\\pard\\keepn\\sb240\\sa100\\f2\\b\\fs22\\cf2 5-Discipline Synthesis Matrix\\b0\\par'
      );
      for (const ins of ch.disciplineInsights) {
        lines.push(
          '\\pard\\li360\\sa100\\f0\\fs20\\cf1\\b ' +
            encodeRtfText(`${ins.discipline} — ${ins.conceptName}: `) +
            '\\b0' +
            encodeRtfText(
              `${ins.keyThinkerOrTheory ? `(${ins.keyThinkerOrTheory}) ` : ''}${ins.explanation} Practice: ${ins.practicalApplication}`
            ) +
            '\\par'
        );
      }
    }

    if (ch.caseStudy?.scenario) {
      lines.push(
        '\\pard\\keepn\\sb200\\sa80\\f2\\b\\fs22\\cf2 ' +
          encodeRtfText(`Exemplary Case Study: ${ch.caseStudy.title}`) +
          '\\b0\\par'
      );
      lines.push(
        '\\pard\\li360\\sa100\\f0\\fs20\\cf1 ' + encodeRtfText(ch.caseStudy.scenario) + '\\par'
      );
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        lines.push(
          '\\pard\\li360\\sa120\\f0\\i\\fs20\\cf3 ' +
            encodeRtfText(`Multi-Lens Analysis: ${ch.caseStudy.interdisciplinaryAnalysis}`) +
            '\\i0\\par'
        );
      }
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      lines.push(
        '\\pard\\keepn\\sb200\\sa80\\f2\\b\\fs22\\cf2 ' +
          encodeRtfText(`Mastery Protocol: ${ch.actionProtocol.pillarTitle}`) +
          '\\b0\\par'
      );
      (ch.actionProtocol.steps ?? []).forEach((step, idx) => {
        lines.push(
          '\\pard\\li360\\sa80\\f0\\fs20\\cf1 ' + encodeRtfText(`${idx + 1}. ${step}`) + '\\par'
        );
      });
      if (ch.actionProtocol.socraticQuestion) {
        lines.push(
          '\\pard\\li360\\sa120\\f0\\i\\fs20\\cf3 ' +
            encodeRtfText(`Socratic Inquiry: ${ch.actionProtocol.socraticQuestion}`) +
            '\\i0\\par'
        );
      }
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      lines.push(
        '\\pard\\keepn\\sb200\\sa80\\f2\\b\\fs22\\cf2 Scholarly & Cultural Notes\\b0\\par'
      );
      for (const note of ch.culturalNotes) {
        lines.push(
          '\\pard\\li360\\sa80\\f0\\fs20\\cf1\\b ' +
            encodeRtfText(`${note.term}: `) +
            '\\b0' +
            encodeRtfText(note.meaning) +
            '\\par'
        );
      }
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      lines.push(
        '\\pard\\keepn\\sb200\\sa80\\f2\\b\\fs22\\cf2 ' +
          encodeRtfText(`Evidence Review & Counter-Arguments (${(ep.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)`) +
          '\\b0\\par'
      );
      for (const cl of ep.claims ?? []) {
        lines.push(
          '\\pard\\li360\\sa80\\f0\\fs19\\cf1\\b ' +
            encodeRtfText(`[${cl.status.toUpperCase()}] ${cl.claim}: `) +
            '\\b0' +
            encodeRtfText(cl.evidenceSummary) +
            '\\par'
        );
      }
      if (ep.counterArguments?.length) {
        lines.push(
          '\\pard\\li360\\sa80\\f0\\i\\fs19\\cf3 ' +
            encodeRtfText(`Counter-Arguments: ${ep.counterArguments.join(' | ')}`) +
            '\\i0\\par'
        );
      }
      if (ep.limitations?.length) {
        lines.push(
          '\\pard\\li360\\sa80\\f0\\i\\fs19\\cf3 ' +
            encodeRtfText(`Scope & Limitations: ${ep.limitations.join(' | ')}`) +
            '\\i0\\par'
        );
      }
    }
  }

  const rtfBibliography = compileBookBibliography(book);
  if (rtfBibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    lines.push('\\page');
    lines.push(
      '\\pard\\qc\\sb240\\sa120\\f2\\b\\fs32\\cf1 ' +
        encodeRtfText('References & Bibliography') +
        '\\b0\\par'
    );
    lines.push(
      '\\pard\\qc\\sa220\\f2\\i\\fs20\\cf2 ' +
        encodeRtfText(`${styleLabel} · ${rtfBibliography.length} unique source(s)`) +
        '\\i0\\par'
    );
    rtfBibliography.forEach((src, i) => {
      const prefix = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
      lines.push(
        '\\pard\\li480\\fi-240\\sa100\\f0\\fs20\\cf1 ' +
          encodeRtfText(`${i + 1}. ${prefix}${formatCitation(src, activeStyle, i + 1)}`) +
          '\\par'
      );
    });
  }

  lines.push('}');
  return new Blob([lines.join('\n')], { type: 'application/rtf' });
}

export async function exportBookToOdtBlob(
  book: GeneratedBook,
  printConfig: BookPrintConfig = DEFAULT_BOOK_PRINT_CONFIG
): Promise<Blob> {
  const zip = new JSZip();
  const trim = resolveTrimSpec(printConfig);
  const author = book.cover?.authorName || printConfig.publisherImprint || 'Qubee & Fidel Studio';
  const langTag = book.language === 'trilingual' ? 'om' : book.language;

  // 1. Uncompressed mimetype first
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });

  let hasCover = false;
  if (book.cover?.dataUrl) {
    hasCover = true;
    zip.folder('Pictures')?.file('cover.png', dataUrlToUint8Array(book.cover.dataUrl));
  }

  // 2. META-INF/manifest.xml
  zip.folder('META-INF')?.file(
    'manifest.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
  ${hasCover ? '<manifest:file-entry manifest:full-path="Pictures/cover.png" manifest:media-type="image/png"/>' : ''}
</manifest:manifest>`
  );

  // 3. meta.xml
  const nowIso = new Date().toISOString();
  zip.file(
    'meta.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2">
  <office:meta>
    <dc:title>${escapeXml(book.title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:description>${escapeXml(book.subtitle || book.synopsis || '')}</dc:description>
    <dc:language>${escapeXml(langTag)}</dc:language>
    <meta:creation-date>${nowIso}</meta:creation-date>
  </office:meta>
</office:document-meta>`
  );

  // 4. styles.xml
  const pageW = `${trim.trimW.toFixed(1)}mm`;
  const pageH = `${trim.trimH.toFixed(1)}mm`;
  const insideM = `${trim.insideMm.toFixed(1)}mm`;
  const outerM = `${trim.outerMm.toFixed(1)}mm`;
  const topM = `${trim.topMm.toFixed(1)}mm`;
  const bottomM = `${trim.bottomMm.toFixed(1)}mm`;

  zip.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  office:version="1.2">
  <office:font-face-decls>
    <style:font-face style:name="Georgia" svg:font-family="Georgia, 'Noto Serif Ethiopic', serif" style:font-family-generic="roman"/>
    <style:font-face style:name="Noto Sans Ethiopic" svg:font-family="'Noto Sans Ethiopic', sans-serif" style:font-family-generic="swiss"/>
  </office:font-face-decls>
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:paragraph-properties fo:line-height="${Math.round(trim.lineHeight * 100)}%" fo:text-align="justify"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="${trim.bodyFontPt}pt" fo:color="#0f172a"/>
    </style:default-style>
    <style:style style:name="BookTitle" style:family="paragraph">
      <style:paragraph-properties fo:text-align="center" fo:margin-top="18mm" fo:margin-bottom="4mm"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="24pt" fo:font-weight="bold" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="BookSubtitle" style:family="paragraph">
      <style:paragraph-properties fo:text-align="center" fo:margin-bottom="5mm"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="13pt" fo:font-style="italic" fo:color="#475569"/>
    </style:style>
    <style:style style:name="MetaLine" style:family="paragraph">
      <style:paragraph-properties fo:text-align="center" fo:margin-bottom="3mm"/>
      <style:text-properties style:font-name="Noto Sans Ethiopic" fo:font-size="10pt" fo:color="#0f766e"/>
    </style:style>
    <style:style style:name="ChapterHeading" style:family="paragraph" style:default-outline-level="1">
      <style:paragraph-properties fo:break-before="page" fo:text-align="center" fo:margin-top="8mm" fo:margin-bottom="5mm" fo:keep-with-next="always"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="17pt" fo:font-weight="bold" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="SectionHeading" style:family="paragraph" style:default-outline-level="2">
      <style:paragraph-properties fo:text-align="left" fo:margin-top="5mm" fo:margin-bottom="2.5mm" fo:keep-with-next="always"/>
      <style:text-properties style:font-name="Noto Sans Ethiopic" fo:font-size="12pt" fo:font-weight="bold" fo:color="#0f766e"/>
    </style:style>
    <style:style style:name="EpigraphQuote" style:family="paragraph">
      <style:paragraph-properties fo:text-align="left" fo:margin-left="12mm" fo:margin-right="12mm" fo:margin-top="2mm" fo:margin-bottom="3mm"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="10.5pt" fo:font-style="italic" fo:color="#475569"/>
    </style:style>
    <style:style style:name="BodyPara" style:family="paragraph">
      <style:paragraph-properties fo:text-align="justify" fo:text-indent="6mm" fo:margin-bottom="2.5mm"/>
      <style:text-properties style:font-name="Georgia" fo:font-size="${trim.bodyFontPt}pt" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="NotePara" style:family="paragraph">
      <style:paragraph-properties fo:text-align="left" fo:margin-left="5mm" fo:margin-bottom="2mm"/>
      <style:text-properties style:font-name="Noto Sans Ethiopic" fo:font-size="9.5pt" fo:color="#334155"/>
    </style:style>
  </office:styles>
  <office:automatic-styles>
    <style:page-layout style:name="pm1">
      <style:page-layout-properties fo:page-width="${pageW}" fo:page-height="${pageH}"
        fo:margin-top="${topM}" fo:margin-bottom="${bottomM}" fo:margin-left="${insideM}" fo:margin-right="${outerM}"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="pm1"/>
  </office:master-styles>
</office:document-styles>`
  );

  // 5. content.xml
  const bodyChunks: string[] = [];
  if (hasCover) {
    bodyChunks.push(
      `<text:p text:style-name="MetaLine"><draw:frame draw:name="CoverImage" text:anchor-type="as-char" svg:width="110mm" svg:height="165mm"><draw:image xlink:href="Pictures/cover.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>`
    );
  }
  bodyChunks.push(`<text:p text:style-name="BookTitle">${escapeXml(book.title)}</text:p>`);
  if (book.subtitle?.trim()) {
    bodyChunks.push(
      `<text:p text:style-name="BookSubtitle">${escapeXml(book.subtitle.trim())}</text:p>`
    );
  }
  bodyChunks.push(
    `<text:p text:style-name="MetaLine">${escapeXml(`${book.genre} · ${getLanguageDisplay(book.language)} · By ${author}`)}</text:p>`
  );
  if (book.synopsis?.trim()) {
    bodyChunks.push(
      `<text:p text:style-name="BodyPara">${escapeXml(book.synopsis.trim())}</text:p>`
    );
  }

  for (const ch of book.chapters) {
    bodyChunks.push(
      `<text:h text:style-name="ChapterHeading" text:outline-level="1">Chapter ${ch.chapterNumber}: ${escapeXml(ch.chapterTitle)}</text:h>`
    );
    if (ch.settingCue?.trim()) {
      bodyChunks.push(
        `<text:p text:style-name="MetaLine">${escapeXml(ch.settingCue.trim())}</text:p>`
      );
    }
    if (ch.epigraph?.quote?.trim()) {
      const quoteStr = ch.epigraph.attribution?.trim()
        ? `"${ch.epigraph.quote.trim()}" — ${ch.epigraph.attribution.trim()}`
        : `"${ch.epigraph.quote.trim()}"`;
      bodyChunks.push(
        `<text:p text:style-name="EpigraphQuote">${escapeXml(quoteStr)}</text:p>`
      );
    }
    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        bodyChunks.push(
          `<text:h text:style-name="SectionHeading" text:outline-level="2">${escapeXml(sec.heading.trim())}</text:h>`
        );
      }
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          bodyChunks.push(
            `<text:p text:style-name="BodyPara">${escapeXml(p.trim())}</text:p>`
          );
        }
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      bodyChunks.push(
        `<text:h text:style-name="SectionHeading" text:outline-level="2">5-Discipline Synthesis Matrix</text:h>`
      );
      for (const ins of ch.disciplineInsights) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(
            `${ins.discipline} — ${ins.conceptName}${ins.keyThinkerOrTheory ? ` (${ins.keyThinkerOrTheory})` : ''}: ${ins.explanation} Practice: ${ins.practicalApplication}`
          )}</text:p>`
        );
      }
    }

    if (ch.caseStudy?.scenario) {
      bodyChunks.push(
        `<text:h text:style-name="SectionHeading" text:outline-level="2">Exemplary Case Study: ${escapeXml(ch.caseStudy.title)}</text:h>`
      );
      bodyChunks.push(
        `<text:p text:style-name="NotePara">${escapeXml(ch.caseStudy.scenario)}</text:p>`
      );
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(
            `Multi-Lens Analysis: ${ch.caseStudy.interdisciplinaryAnalysis}`
          )}</text:p>`
        );
      }
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      bodyChunks.push(
        `<text:h text:style-name="SectionHeading" text:outline-level="2">Mastery Protocol: ${escapeXml(ch.actionProtocol.pillarTitle)}</text:h>`
      );
      (ch.actionProtocol.steps ?? []).forEach((step, idx) => {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(`${idx + 1}. ${step}`)}</text:p>`
        );
      });
      if (ch.actionProtocol.socraticQuestion) {
        bodyChunks.push(
          `<text:p text:style-name="EpigraphQuote">${escapeXml(
            `Socratic Inquiry: ${ch.actionProtocol.socraticQuestion}`
          )}</text:p>`
        );
      }
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      bodyChunks.push(
        `<text:h text:style-name="SectionHeading" text:outline-level="2">Scholarly &amp; Cultural Notes</text:h>`
      );
      for (const note of ch.culturalNotes) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(`${note.term}: ${note.meaning}`)}</text:p>`
        );
      }
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      bodyChunks.push(
        `<text:h text:style-name="SectionHeading" text:outline-level="2">${escapeXml(`Evidence Review (${(ep.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)`)}</text:h>`
      );
      for (const cl of ep.claims ?? []) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(`[${cl.status.toUpperCase()}] ${cl.claim}: ${cl.evidenceSummary}`)}</text:p>`
        );
      }
      if (ep.counterArguments?.length) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(`Counter-Arguments: ${ep.counterArguments.join(' | ')}`)}</text:p>`
        );
      }
      if (ep.limitations?.length) {
        bodyChunks.push(
          `<text:p text:style-name="NotePara">${escapeXml(`Limitations: ${ep.limitations.join(' | ')}`)}</text:p>`
        );
      }
    }
  }

  const odtBibliography = compileBookBibliography(book);
  if (odtBibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    bodyChunks.push(
      `<text:h text:style-name="ChapterHeading" text:outline-level="1">References &amp; Bibliography</text:h>`
    );
    bodyChunks.push(
      `<text:p text:style-name="NotePara">${escapeXml(`${styleLabel} · ${odtBibliography.length} unique source(s)`)}</text:p>`
    );
    odtBibliography.forEach((src, i) => {
      const prefix = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
      bodyChunks.push(
        `<text:p text:style-name="NotePara">${escapeXml(`${i + 1}. ${prefix}${formatCitation(src, activeStyle, i + 1)}`)}</text:p>`
      );
    });
  }

  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  office:version="1.2">
  <office:body>
    <office:text>
      ${bodyChunks.join('\n      ')}
    </office:text>
  </office:body>
</office:document-content>`
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.oasis.opendocument.text',
  });
}

export async function exportBookToLegacyDocBlob(
  book: GeneratedBook,
  printConfig: BookPrintConfig = DEFAULT_BOOK_PRINT_CONFIG
): Promise<Blob> {
  const trim = resolveTrimSpec(printConfig);
  const author = escapeXml(book.cover?.authorName || printConfig.publisherImprint || 'Qubee & Fidel Press');
  const coverHtml = book.cover?.dataUrl
    ? `<p style="text-align:center;page-break-after:always;"><img src="${book.cover.dataUrl}" alt="${escapeXml(book.title)} Cover" style="max-width:80%;height:auto;" /></p>`
    : '';

  const chaptersHtml = book.chapters
    .map((ch) => {
      const cueHtml = ch.settingCue?.trim()
        ? `<p style="text-align:center;font-style:italic;color:#475569;font-size:10pt;">${escapeXml(ch.settingCue.trim())}</p>`
        : '';
      const epigraphHtml = ch.epigraph?.quote?.trim()
        ? `<blockquote style="margin:14pt 32pt;font-style:italic;color:#334155;border-left:3pt solid #0f766e;padding-left:10pt;">"${escapeXml(ch.epigraph.quote.trim())}"${
            ch.epigraph.attribution?.trim()
              ? `<br/><span style="font-style:normal;font-size:9.5pt;color:#64748b;">— ${escapeXml(ch.epigraph.attribution.trim())}</span>`
              : ''
          }</blockquote>`
        : '';
      const sectionsHtml = ch.sections
        .map((sec) => {
          const h = sec.heading?.trim()
            ? `<h2 style="font-family:Calibri,sans-serif;color:#0f766e;font-size:13pt;margin-top:14pt;page-break-after:avoid;">${escapeXml(sec.heading.trim())}</h2>`
            : '';
          const ps = sec.paragraphs
            .filter((p) => p.trim())
            .map(
              (p) =>
                `<p style="text-align:justify;text-indent:18pt;margin:0 0 8pt 0;">${escapeXml(p.trim())}</p>`
            )
            .join('\n');
          return `${h}\n${ps}`;
        })
        .join('\n');

      const insightsHtml =
        Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0
          ? `<div style="margin-top:14pt;padding:10pt;border:1pt solid #cbd5e1;background:#f8fafc;"><p style="font-weight:bold;color:#0f766e;margin:0 0 6pt 0;">5-Discipline Synthesis Matrix</p>${ch.disciplineInsights
              .map(
                (ins) =>
                  `<p style="margin:0 0 5pt 0;font-size:10pt;"><strong>${escapeXml(ins.discipline)} — ${escapeXml(ins.conceptName)}</strong>${ins.keyThinkerOrTheory ? ` (<em>${escapeXml(ins.keyThinkerOrTheory)}</em>)` : ''}: ${escapeXml(ins.explanation)} <em>Practice:</em> ${escapeXml(ins.practicalApplication)}</p>`
              )
              .join('')}</div>`
          : '';

      const caseHtml = ch.caseStudy?.scenario
        ? `<div style="margin-top:12pt;padding:10pt;border-left:3pt solid #0f766e;background:#f8fafc;"><p style="font-weight:bold;color:#0f766e;margin:0 0 4pt 0;">Exemplary Case Study: ${escapeXml(ch.caseStudy.title)}</p><p style="margin:0 0 4pt 0;font-size:10pt;">${escapeXml(ch.caseStudy.scenario)}</p>${ch.caseStudy.interdisciplinaryAnalysis ? `<p style="margin:0;font-size:10pt;color:#475569;"><em>Multi-Lens Analysis:</em> ${escapeXml(ch.caseStudy.interdisciplinaryAnalysis)}</p>` : ''}</div>`
        : '';

      const protocolHtml =
        ch.actionProtocol &&
        (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)
          ? `<div style="margin-top:12pt;padding:10pt;border:1pt solid #99f6e4;background:#f0fdfa;"><p style="font-weight:bold;color:#0f766e;margin:0 0 4pt 0;">Mastery Protocol: ${escapeXml(ch.actionProtocol.pillarTitle)}</p>${
              ch.actionProtocol.steps?.length > 0
                ? `<ol style="margin:4pt 0 4pt 18pt;font-size:10pt;">${ch.actionProtocol.steps.map((st) => `<li>${escapeXml(st)}</li>`).join('')}</ol>`
                : ''
            }${ch.actionProtocol.socraticQuestion ? `<p style="margin:4pt 0 0 0;font-size:10pt;font-style:italic;">Socratic Inquiry: ${escapeXml(ch.actionProtocol.socraticQuestion)}</p>` : ''}</div>`
          : '';

      const notesHtml =
        Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0
          ? `<div style="margin-top:12pt;font-size:9.5pt;color:#334155;"><p style="font-weight:bold;color:#0f766e;margin:0 0 4pt 0;">Scholarly &amp; Cultural Notes</p>${ch.culturalNotes
              .map((n) => `<p style="margin:0 0 3pt 0;"><strong>${escapeXml(n.term)}:</strong> ${escapeXml(n.meaning)}</p>`)
              .join('')}</div>`
          : '';

      const evidenceHtml = ch.evidencePack
        ? `<div style="margin-top:12pt;padding:10pt;border-left:3pt solid #0f766e;background:#f8fafc;font-size:9.5pt;"><p style="font-weight:bold;color:#0f766e;margin:0 0 4pt 0;">Evidence Review &amp; Counter-Arguments (${(ch.evidencePack.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)</p>${(
            ch.evidencePack.claims ?? []
          )
            .map(
              (cl) =>
                `<p style="margin:0 0 3pt 0;"><strong>[${escapeXml(cl.status.toUpperCase())}] ${escapeXml(cl.claim)}:</strong> ${escapeXml(cl.evidenceSummary)}</p>`
            )
            .join('')}${
            ch.evidencePack.counterArguments?.length
              ? `<p style="margin:4pt 0 0 0;"><em>Counter-Arguments:</em> ${escapeXml(ch.evidencePack.counterArguments.join(' | '))}</p>`
              : ''
          }${
            ch.evidencePack.limitations?.length
              ? `<p style="margin:4pt 0 0 0;"><em>Scope &amp; Limitations:</em> ${escapeXml(ch.evidencePack.limitations.join(' | '))}</p>`
              : ''
          }</div>`
        : '';

      return `<div style="page-break-before:always;">
        <p style="text-align:center;font-size:9.5pt;font-weight:bold;color:#0f766e;letter-spacing:1.5pt;text-transform:uppercase;margin-bottom:4pt;">Chapter ${ch.chapterNumber}</p>
        <h1 style="text-align:center;font-size:18pt;color:#0f172a;margin:0 0 12pt 0;page-break-after:avoid;">${escapeXml(ch.chapterTitle)}</h1>
        ${cueHtml}${epigraphHtml}${sectionsHtml}${insightsHtml}${caseHtml}${protocolHtml}${notesHtml}${evidenceHtml}
      </div>`;
    })
    .join('\n');

  const docBib = compileBookBibliography(book);
  const docActiveStyle = book.citationStyle ?? 'apa';
  const docStyleLabel =
    CITATION_STYLE_OPTIONS.find((s) => s.id === docActiveStyle)?.label ?? 'APA 7th';
  const docBibHtml =
    docBib.length > 0
      ? `<div style="page-break-before:always;">
        <h1 style="text-align:center;font-size:18pt;color:#0f172a;margin:0 0 6pt 0;">References &amp; Bibliography</h1>
        <p style="text-align:center;font-size:10pt;color:#0f766e;margin:0 0 16pt 0;">${escapeXml(docStyleLabel)} · ${docBib.length} unique source(s)</p>
        ${docBib
          .map((src, i) => {
            const tag = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
            return `<p style="margin:0 0 6pt 18pt;text-indent:-18pt;font-size:9.5pt;"><strong>${escapeXml(`${i + 1}. ${tag}`)}</strong>${escapeXml(formatCitation(src, docActiveStyle, i + 1))}</p>`;
          })
          .join('\n')}
      </div>`
      : '';

  const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:w="urn:schemas-microsoft-com:office:word"
  xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(book.title)}</title>
  <style>
    @page Section1 {
      size: ${trim.trimW.toFixed(1)}mm ${trim.trimH.toFixed(1)}mm;
      margin: ${trim.topMm.toFixed(1)}mm ${trim.outerMm.toFixed(1)}mm ${trim.bottomMm.toFixed(1)}mm ${trim.insideMm.toFixed(1)}mm;
    }
    div.Section1 { page: Section1; }
    body { font-family: Georgia, "Noto Serif Ethiopic", serif; font-size: ${trim.bodyFontPt}pt; line-height: ${trim.lineHeight}; color: #0f172a; }
  </style>
</head>
<body>
  <div class="Section1">
    ${coverHtml}
    <div style="text-align:center;margin-top:48pt;">
      <h1 style="font-size:26pt;margin:0 0 10pt 0;">${escapeXml(book.title)}</h1>
      ${book.subtitle ? `<p style="font-style:italic;font-size:14pt;color:#475569;margin:0 0 10pt 0;">${escapeXml(book.subtitle)}</p>` : ''}
      <p style="font-size:11pt;color:#0f766e;">${escapeXml(book.genre)} · ${escapeXml(getLanguageDisplay(book.language))}</p>
      <p style="font-size:11pt;color:#475569;">By ${author}</p>
    </div>
    ${book.synopsis ? `<p style="margin-top:24pt;text-align:justify;">${escapeXml(book.synopsis)}</p>` : ''}
    ${chaptersHtml}
    ${docBibHtml}
  </div>
</body>
</html>`;

  return new Blob(['\uFEFF', docHtml], { type: 'application/msword;charset=utf-8' });
}

export async function exportBookToHtmlBlob(book: GeneratedBook): Promise<Blob> {
  let html = buildBookHtmlArtifact(book);
  const printRule = `\n    @media print { .topbar, .toc { display: none !important; } .layout { display: block; padding: 0; } .manuscript { border: none; padding: 0; } .chapter { page-break-before: always; } }\n  </style>`;
  html = html.replace('  </style>', printRule);
  if (book.cover?.dataUrl && !html.includes('cover-img-embed')) {
    html = html.replace(
      '<div class="hero">',
      `<div class="hero">\n        <img class="cover-img-embed" src="${book.cover.dataUrl}" alt="Book Cover" style="max-width:220px;border-radius:8px;margin-bottom:18px;box-shadow:0 8px 24px rgba(0,0,0,0.12);" />`
    );
  }
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

export async function exportBookToMarkdownBlob(book: GeneratedBook): Promise<Blob> {
  const md = buildBookMarkdownArtifact(book);
  return new Blob([md], { type: 'text/markdown;charset=utf-8' });
}

export async function exportBookToPlainTextBlob(book: GeneratedBook): Promise<Blob> {
  const author = book.cover?.authorName || 'Qubee & Fidel Studio';
  const lines: string[] = [
    '========================================================================',
    book.title.toUpperCase(),
  ];
  if (book.subtitle?.trim()) lines.push(book.subtitle.trim());
  lines.push(`${book.genre} | ${getLanguageDisplay(book.language)} | By ${author}`);
  lines.push('========================================================================');
  lines.push('');

  if (book.synopsis?.trim()) {
    lines.push('SYNOPSIS');
    lines.push('------------------------------------------------------------------------');
    lines.push(book.synopsis.trim());
    lines.push('');
  }

  lines.push('TABLE OF CONTENTS');
  lines.push('------------------------------------------------------------------------');
  for (const ch of book.chapters) {
    lines.push(`  Chapter ${ch.chapterNumber}: ${ch.chapterTitle}`);
  }
  lines.push('');

  for (const ch of book.chapters) {
    lines.push('========================================================================');
    lines.push(`CHAPTER ${ch.chapterNumber}: ${ch.chapterTitle}`);
    lines.push('========================================================================');
    if (ch.settingCue?.trim()) {
      lines.push(`[${ch.settingCue.trim()}]`);
    }
    if (ch.epigraph?.quote?.trim()) {
      lines.push(`  "${ch.epigraph.quote.trim()}"`);
      if (ch.epigraph.attribution?.trim()) {
        lines.push(`    -- ${ch.epigraph.attribution.trim()}`);
      }
    }
    lines.push('');

    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        lines.push(`--- ${sec.heading.trim()} ---`);
        lines.push('');
      }
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          lines.push(p.trim());
          lines.push('');
        }
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      lines.push('[5-DISCIPLINE SYNTHESIS MATRIX]');
      for (const ins of ch.disciplineInsights) {
        lines.push(
          `  * ${ins.discipline} - ${ins.conceptName}${ins.keyThinkerOrTheory ? ` (${ins.keyThinkerOrTheory})` : ''}: ${ins.explanation} Practice: ${ins.practicalApplication}`
        );
      }
      lines.push('');
    }

    if (ch.caseStudy?.scenario) {
      lines.push(`[CASE STUDY: ${ch.caseStudy.title}]`);
      lines.push(ch.caseStudy.scenario);
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        lines.push(`Multi-Lens Analysis: ${ch.caseStudy.interdisciplinaryAnalysis}`);
      }
      lines.push('');
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      lines.push(`[MASTERY PROTOCOL: ${ch.actionProtocol.pillarTitle}]`);
      (ch.actionProtocol.steps ?? []).forEach((step, idx) => {
        lines.push(`  ${idx + 1}. ${step}`);
      });
      if (ch.actionProtocol.socraticQuestion) {
        lines.push(`  Socratic Inquiry: ${ch.actionProtocol.socraticQuestion}`);
      }
      lines.push('');
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      lines.push('[SCHOLARLY & CULTURAL NOTES]');
      for (const note of ch.culturalNotes) {
        lines.push(`  * ${note.term}: ${note.meaning}`);
      }
      lines.push('');
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      lines.push(`[EVIDENCE REVIEW & COUNTER-ARGUMENTS (${(ep.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)]`);
      for (const cl of ep.claims ?? []) {
        lines.push(`  * [${cl.status.toUpperCase()}] ${cl.claim} — ${cl.evidenceSummary}`);
      }
      if (ep.counterArguments?.length) {
        lines.push(`  Counter-Arguments: ${ep.counterArguments.join(' | ')}`);
      }
      if (ep.limitations?.length) {
        lines.push(`  Limitations: ${ep.limitations.join(' | ')}`);
      }
      lines.push('');
    }
  }

  const txtBib = compileBookBibliography(book);
  if (txtBib.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    const styleLabel =
      CITATION_STYLE_OPTIONS.find((s) => s.id === activeStyle)?.label ?? 'APA 7th';
    lines.push('================================================================');
    lines.push(`REFERENCES & BIBLIOGRAPHY (${styleLabel})`);
    lines.push('================================================================');
    lines.push('');
    txtBib.forEach((src, i) => {
      const tag = src.verifiedBySearch ? '[Search-Verified] ' : '[Reference] ';
      lines.push(`${i + 1}. ${tag}${formatCitation(src, activeStyle, i + 1)}`);
    });
    lines.push('');
  }

  return new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
}

function escapeLatex(raw: string): string {
  return String(raw ?? '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

export async function exportBookToLatexBlob(book: GeneratedBook): Promise<Blob> {
  const author = book.cover?.authorName || 'Qubee & Fidel Studio';
  const lines: string[] = [
    '% Compile with XeLaTeX or LuaLaTeX for full Qubee Oromo & Ethiopic Fidel support',
    '\\documentclass[11pt,a4paper,openright]{book}',
    '\\usepackage{fontspec}',
    '\\usepackage[margin=22mm]{geometry}',
    '\\usepackage{setspace}',
    '\\usepackage{hyperref}',
    '\\setmainfont{Georgia}',
    '\\onehalfspacing',
    `\\title{${escapeLatex(book.title)}${book.subtitle ? ` \\\\ \\large\\itshape ${escapeLatex(book.subtitle)}` : ''}}`,
    `\\author{${escapeLatex(author)}}`,
    `\\date{${escapeLatex(new Date().toISOString().slice(0, 10))}}`,
    '\\begin{document}',
    '\\frontmatter',
    '\\maketitle',
    '\\tableofcontents',
  ];

  if (book.synopsis?.trim()) {
    lines.push('\\chapter*{Synopsis}');
    lines.push(escapeLatex(book.synopsis.trim()));
  }

  lines.push('\\mainmatter');
  for (const ch of book.chapters) {
    lines.push(`\\chapter{${escapeLatex(ch.chapterTitle)}}`);
    if (ch.settingCue?.trim()) {
      lines.push(`\\noindent\\textit{${escapeLatex(ch.settingCue.trim())}}\\par\\medskip`);
    }
    if (ch.epigraph?.quote?.trim()) {
      lines.push('\\begin{quote}\\itshape');
      lines.push('``' + escapeLatex(ch.epigraph.quote.trim()) + "''");
      if (ch.epigraph.attribution?.trim()) {
        lines.push(`\\\\\\raggedleft\\normalfont --- ${escapeLatex(ch.epigraph.attribution.trim())}`);
      }
      lines.push('\\end{quote}');
    }
    for (const sec of ch.sections) {
      if (sec.heading?.trim()) {
        lines.push(`\\section{${escapeLatex(sec.heading.trim())}}`);
      }
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          lines.push(escapeLatex(p.trim()));
          lines.push('');
        }
      }
    }
    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      lines.push('\\section*{5-Discipline Synthesis Matrix}');
      lines.push('\\begin{itemize}');
      for (const ins of ch.disciplineInsights) {
        lines.push(
          `  \\item \\textbf{${escapeLatex(`${ins.discipline} --- ${ins.conceptName}`)}}${ins.keyThinkerOrTheory ? ` (\\textit{${escapeLatex(ins.keyThinkerOrTheory)}})` : ''}: ${escapeLatex(ins.explanation)} \\textit{Practice:} ${escapeLatex(ins.practicalApplication)}`
        );
      }
      lines.push('\\end{itemize}');
    }
    if (ch.caseStudy?.scenario) {
      lines.push(`\\section*{Exemplary Case Study: ${escapeLatex(ch.caseStudy.title)}}`);
      lines.push(escapeLatex(ch.caseStudy.scenario));
      if (ch.caseStudy.interdisciplinaryAnalysis) {
        lines.push('');
        lines.push(`\\textbf{Multi-Lens Analysis:} ${escapeLatex(ch.caseStudy.interdisciplinaryAnalysis)}`);
      }
    }
    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      lines.push(`\\section*{Mastery Protocol: ${escapeLatex(ch.actionProtocol.pillarTitle)}}`);
      if (ch.actionProtocol.steps?.length > 0) {
        lines.push('\\begin{enumerate}');
        for (const step of ch.actionProtocol.steps) {
          lines.push(`  \\item ${escapeLatex(step)}`);
        }
        lines.push('\\end{enumerate}');
      }
      if (ch.actionProtocol.socraticQuestion) {
        lines.push(`\\begin{quote}\\textbf{Socratic Inquiry:} ${escapeLatex(ch.actionProtocol.socraticQuestion)}\\end{quote}`);
      }
    }
    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      lines.push('\\section*{Scholarly \\& Cultural Notes}');
      lines.push('\\begin{itemize}');
      for (const note of ch.culturalNotes) {
        lines.push(`  \\item \\textbf{${escapeLatex(note.term)}}: ${escapeLatex(note.meaning)}`);
      }
      lines.push('\\end{itemize}');
    }
    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      lines.push(`\\section*{Evidence Review (${(ep.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)}`);
      if (ep.claims?.length) {
        lines.push('\\begin{itemize}');
        for (const cl of ep.claims) {
          lines.push(
            `  \\item \\textbf{[${escapeLatex(cl.status.toUpperCase())}] ${escapeLatex(cl.claim)}}: ${escapeLatex(cl.evidenceSummary)}`
          );
        }
        lines.push('\\end{itemize}');
      }
      if (ep.counterArguments?.length) {
        lines.push(`\\textbf{Counter-Arguments:} ${escapeLatex(ep.counterArguments.join('; '))}\\\\`);
      }
      if (ep.limitations?.length) {
        lines.push(`\\textbf{Limitations:} ${escapeLatex(ep.limitations.join('; '))}`);
      }
    }
  }
  const texBib = compileBookBibliography(book);
  if (texBib.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    lines.push('\\backmatter');
    lines.push('\\begin{thebibliography}{99}');
    texBib.forEach((src, i) => {
      const safeUrl = sanitizeSafeHttpUrl(src.url);
      const urlTex = safeUrl ? ` \\url{${safeUrl.replace(/([%#])/g, '\\$1')}}` : '';
      lines.push(
        `  \\bibitem{ref${i + 1}} ${escapeLatex(formatCitation(src, activeStyle, i + 1))}${urlTex}`
      );
    });
    lines.push('\\end{thebibliography}');
  }
  lines.push('\\end{document}');
  return new Blob([lines.join('\n')], { type: 'application/x-tex;charset=utf-8' });
}

export async function exportBookToFictionBookBlob(book: GeneratedBook): Promise<Blob> {
  const author = book.cover?.authorName || 'Qubee & Fidel Studio';
  const nameParts = author.trim().split(/\s+/);
  const firstName = nameParts[0] || 'Independent';
  const lastName = nameParts.slice(1).join(' ') || 'Author';
  const coverBase64 = book.cover?.dataUrl?.split(',')[1] ?? '';

  const chapterSections = book.chapters
    .map((ch) => {
      const epigraphXml = ch.epigraph?.quote?.trim()
        ? `<epigraph><p>${escapeXml(ch.epigraph.quote.trim())}</p>${
            ch.epigraph.attribution?.trim()
              ? `<text-author>${escapeXml(ch.epigraph.attribution.trim())}</text-author>`
              : ''
          }</epigraph>`
        : '';
      const settingXml = ch.settingCue?.trim()
        ? `<subtitle>${escapeXml(ch.settingCue.trim())}</subtitle>`
        : '';
      const innerSections = ch.sections
        .map((sec) => {
          const titleXml = sec.heading?.trim()
            ? `<subtitle>${escapeXml(sec.heading.trim())}</subtitle>`
            : '';
          const parasXml = sec.paragraphs
            .filter((p) => p.trim())
            .map((p) => `<p>${escapeXml(p.trim())}</p>`)
            .join('\n      ');
          return `${titleXml}\n      ${parasXml}`;
        })
        .join('\n      ');

      const extras: string[] = [];
      if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
        extras.push('<subtitle>5-Discipline Synthesis Matrix</subtitle>');
        for (const ins of ch.disciplineInsights) {
          extras.push(
            `<p><strong>${escapeXml(ins.discipline)} — ${escapeXml(ins.conceptName)}</strong>: ${escapeXml(ins.explanation)} Practice: ${escapeXml(ins.practicalApplication)}</p>`
          );
        }
      }
      if (ch.caseStudy?.scenario) {
        extras.push(`<subtitle>Case Study: ${escapeXml(ch.caseStudy.title)}</subtitle>`);
        extras.push(`<p>${escapeXml(ch.caseStudy.scenario)}</p>`);
        if (ch.caseStudy.interdisciplinaryAnalysis) {
          extras.push(`<p>Multi-Lens Analysis: ${escapeXml(ch.caseStudy.interdisciplinaryAnalysis)}</p>`);
        }
      }
      if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
        extras.push(`<subtitle>Mastery Protocol: ${escapeXml(ch.actionProtocol.pillarTitle)}</subtitle>`);
        (ch.actionProtocol.steps ?? []).forEach((st, idx) => {
          extras.push(`<p>${idx + 1}. ${escapeXml(st)}</p>`);
        });
        if (ch.actionProtocol.socraticQuestion) {
          extras.push(`<p>Socratic Inquiry: ${escapeXml(ch.actionProtocol.socraticQuestion)}</p>`);
        }
      }
      if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
        extras.push('<subtitle>Scholarly &amp; Cultural Notes</subtitle>');
        for (const note of ch.culturalNotes) {
          extras.push(`<p><strong>${escapeXml(note.term)}:</strong> ${escapeXml(note.meaning)}</p>`);
        }
      }
      if (ch.evidencePack) {
        extras.push(`<subtitle>Evidence Review (${(ch.evidencePack.sources ?? []).filter((s) => s.verifiedBySearch).length} verified)</subtitle>`);
        for (const cl of ch.evidencePack.claims ?? []) {
          extras.push(
            `<p><strong>[${escapeXml(cl.status.toUpperCase())}] ${escapeXml(cl.claim)}:</strong> ${escapeXml(cl.evidenceSummary)}</p>`
          );
        }
        if (ch.evidencePack.counterArguments?.length) {
          extras.push(`<p><em>Counter-Arguments:</em> ${escapeXml(ch.evidencePack.counterArguments.join(' | '))}</p>`);
        }
        if (ch.evidencePack.limitations?.length) {
          extras.push(`<p><em>Limitations:</em> ${escapeXml(ch.evidencePack.limitations.join(' | '))}</p>`);
        }
      }

      return `    <section id="ch-${ch.chapterNumber}">
      <title><p>Chapter ${ch.chapterNumber}: ${escapeXml(ch.chapterTitle)}</p></title>
      ${epigraphXml}
      ${settingXml}
      ${innerSections}
      ${extras.join('\n      ')}
    </section>`;
    })
    .join('\n');

  const fb2Bib = compileBookBibliography(book);
  const fb2ActiveStyle = book.citationStyle ?? 'apa';
  const fb2BibSection =
    fb2Bib.length > 0
      ? `    <section id="bibliography">
      <title><p>References &amp; Bibliography</p></title>
      ${fb2Bib
        .map(
          (src, i) =>
            `<p>${i + 1}. ${escapeXml(`${src.verifiedBySearch ? '[Search-Verified] ' : ''}${formatCitation(src, fb2ActiveStyle, i + 1)}`)}</p>`
        )
        .join('\n      ')}
    </section>`
      : '';

  const fb2Xml = `<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <genre>${escapeXml(book.genre || 'literature')}</genre>
      <author><first-name>${escapeXml(firstName)}</first-name><last-name>${escapeXml(lastName)}</last-name></author>
      <book-title>${escapeXml(book.title)}</book-title>
      ${book.synopsis ? `<annotation><p>${escapeXml(book.synopsis)}</p></annotation>` : ''}
      <lang>${escapeXml(book.language === 'trilingual' ? 'om' : book.language)}</lang>
      ${coverBase64 ? '<coverpage><image l:href="#cover.png"/></coverpage>' : ''}
    </title-info>
    <document-info>
      <author><nickname>QubeeFidelStudio</nickname></author>
      <program-used>Qubee &amp; Fidel Studio</program-used>
      <date>${new Date().toISOString().slice(0, 10)}</date>
      <id>${escapeXml(book.id)}</id>
      <version>1.0</version>
    </document-info>
  </description>
  <body>
    <title><p>${escapeXml(book.title)}</p>${book.subtitle ? `<p>${escapeXml(book.subtitle)}</p>` : ''}</title>
${chapterSections}
${fb2BibSection}
  </body>
  ${coverBase64 ? `<binary id="cover.png" content-type="image/png">${coverBase64}</binary>` : ''}
</FictionBook>`;

  return new Blob([fb2Xml], { type: 'application/x-fictionbook+xml;charset=utf-8' });
}

export async function exportBookToJsonBlob(book: GeneratedBook): Promise<Blob> {
  return new Blob([buildBookJsonArtifact(book)], { type: 'application/json;charset=utf-8' });
}

function escapeCsvCell(raw: string): string {
  const s = String(raw ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportBookToCsvBlob(book: GeneratedBook): Promise<Blob> {
  const header = [
    'Chapter Number',
    'Chapter Title',
    'Setting / Beat Cue',
    'Epigraph',
    'Word Count',
    'Sections Count',
    '5-Discipline Concepts',
    'Case Study',
    'Mastery Protocol',
    'Cultural Notes Count',
    'Verified Sources Count',
    'Grounded Claims Count',
    'Full Chapter Text',
  ];
  const rows: string[][] = [header];

  for (const ch of book.chapters) {
    const bodyText = ch.sections
      .map((s) => `${s.heading ? `${s.heading}: ` : ''}${s.paragraphs.join(' ')}`)
      .join(' | ');
    const wordCount = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;
    const disciplines = (ch.disciplineInsights ?? [])
      .map((d) => `${d.discipline}: ${d.conceptName}`)
      .join('; ');
    const epigraph = ch.epigraph?.quote
      ? `"${ch.epigraph.quote}"${ch.epigraph.attribution ? ` — ${ch.epigraph.attribution}` : ''}`
      : '';
    rows.push([
      String(ch.chapterNumber),
      ch.chapterTitle,
      [ch.settingCue, ch.narrativeArcBeat].filter(Boolean).join(' · '),
      epigraph,
      String(wordCount),
      String(ch.sections.length),
      disciplines,
      ch.caseStudy?.title || '',
      ch.actionProtocol?.pillarTitle || '',
      String(ch.culturalNotes?.length ?? 0),
      String((ch.evidencePack?.sources ?? []).filter((s) => s.verifiedBySearch).length),
      String(ch.evidencePack?.claims?.length ?? 0),
      bodyText,
    ]);
  }

  const csvText = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return new Blob(['\uFEFF', csvText], { type: 'text/csv;charset=utf-8' });
}

export async function exportBookInFormat(
  book: GeneratedBook,
  formatId: DocumentExportFormatId,
  pages: PaginatedBookPage[],
  printConfig: BookPrintConfig = DEFAULT_BOOK_PRINT_CONFIG,
  onProgress?: (pct: number) => void
): Promise<{
  blob: Blob;
  fileName: string;
  meta: DocumentExportFormatMeta;
}> {
  const base = sanitizeExportSlug(book.title);
  const meta =
    DOCUMENT_EXPORT_FORMATS.find((f) => f.id === formatId) ?? DOCUMENT_EXPORT_FORMATS[0];

  switch (formatId) {
    case 'pdf': {
      const blob = await exportBookToPdfBlob(book, pages, onProgress, printConfig);
      return { blob, fileName: `${base}.pdf`, meta };
    }
    case 'wrap-cover-pdf': {
      const { blob, spineWidthMm } = await exportWrapCoverToPdfBlob(book, printConfig);
      return { blob, fileName: `${base}-wrap-cover-${spineWidthMm}mm.pdf`, meta };
    }
    case 'docx': {
      const blob = await exportBookToDocxBlob(book, printConfig);
      return { blob, fileName: `${base}.docx`, meta };
    }
    case 'doc': {
      const blob = await exportBookToLegacyDocBlob(book, printConfig);
      return { blob, fileName: `${base}.doc`, meta };
    }
    case 'odt': {
      const blob = await exportBookToOdtBlob(book, printConfig);
      return { blob, fileName: `${base}.odt`, meta };
    }
    case 'rtf': {
      const blob = await exportBookToRtfBlob(book);
      return { blob, fileName: `${base}.rtf`, meta };
    }
    case 'epub': {
      const blob = await exportBookToEpubBlob(book);
      return { blob, fileName: `${base}.epub`, meta };
    }
    case 'fb2': {
      const blob = await exportBookToFictionBookBlob(book);
      return { blob, fileName: `${base}.fb2`, meta };
    }
    case 'html': {
      const blob = await exportBookToHtmlBlob(book);
      return { blob, fileName: `${base}.html`, meta };
    }
    case 'md': {
      const blob = await exportBookToMarkdownBlob(book);
      return { blob, fileName: `${base}.md`, meta };
    }
    case 'tex': {
      const blob = await exportBookToLatexBlob(book);
      return { blob, fileName: `${base}.tex`, meta };
    }
    case 'txt': {
      const blob = await exportBookToPlainTextBlob(book);
      return { blob, fileName: `${base}.txt`, meta };
    }
    case 'csv': {
      const blob = await exportBookToCsvBlob(book);
      return { blob, fileName: `${base}-chapters.csv`, meta };
    }
    case 'json': {
      const blob = await exportBookToJsonBlob(book);
      return { blob, fileName: `${base}.json`, meta };
    }
  }
}

export async function exportAllDocumentFormatsZip(
  book: GeneratedBook,
  pages: PaginatedBookPage[],
  printConfig: BookPrintConfig = DEFAULT_BOOK_PRINT_CONFIG,
  extraItems: Array<{ fileName: string; blobOrText: Blob | string }> = [],
  onProgress?: (label: string) => void
): Promise<{ blob: Blob; fileName: string }> {
  const base = sanitizeExportSlug(book.title);
  const items: Array<{ fileName: string; blobOrText: Blob | string }> = [];

  for (let i = 0; i < DOCUMENT_EXPORT_FORMATS.length; i++) {
    const fmt = DOCUMENT_EXPORT_FORMATS[i];
    onProgress?.(`Building ${fmt.label} (${i + 1}/${DOCUMENT_EXPORT_FORMATS.length})...`);
    const result = await exportBookInFormat(book, fmt.id, pages, printConfig);
    items.push({ fileName: `documents/${result.fileName}`, blobOrText: result.blob });
  }

  for (const extra of extraItems) {
    items.push(extra);
  }

  onProgress?.('Compressing all-formats archive (.zip)...');
  const blob = await exportChapterMediaBundleZip(items);
  return {
    blob,
    fileName: `${base}-all-document-formats.zip`,
  };
}

