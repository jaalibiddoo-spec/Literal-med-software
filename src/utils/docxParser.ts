import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import type {
  DocumentProject,
  LanguageFilter,
  SegmentItem,
  SupportedLanguage,
} from '../types/studio';
import {
  buildPhoneticText,
  countWords,
  detectLanguage,
  estimateDurationSeconds,
} from './languageEngine';
import { extractCharacterCastFromTexts } from './characterVoiceEngine';

if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildSegmentsFromParagraphs(
  blocks: Array<{ heading?: string; text: string }>,
  languageOverride: LanguageFilter = 'auto',
  speechRate = 1.0
): SegmentItem[] {
  const segments: SegmentItem[] = [];
  let index = 1;

  for (const block of blocks) {
    const cleanText = block.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;

    const chunks = splitIntoSlideChunks(cleanText, 320);
    for (let i = 0; i < chunks.length; i++) {
      const chunkText = chunks[i];
      const detected = detectLanguage(chunkText);
      const lang: SupportedLanguage =
        languageOverride === 'auto' ? detected.language : languageOverride;

      segments.push({
        id: makeId('seg'),
        index,
        heading: i === 0 ? block.heading : block.heading ? `${block.heading} (cont.)` : undefined,
        text: chunkText,
        language: lang,
        confidence: languageOverride === 'auto' ? detected.confidence : 1.0,
        phoneticText: buildPhoneticText(chunkText, lang),
        wordCount: countWords(chunkText),
        estimatedDurationSec: estimateDurationSeconds(chunkText, lang, speechRate),
      });
      index++;
    }
  }

  return segments;
}

function splitIntoSlideChunks(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const sentences = text
    .split(/(?<=[.!?።፧])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    const words = text.split(/\s+/);
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      if ((current + ' ' + w).trim().length > maxChars && current) {
        out.push(current.trim());
        current = w;
      } else {
        current = (current + ' ' + w).trim();
      }
    }
    if (current) out.push(current.trim());
    return out;
  }

  const out: string[] = [];
  let buffer = '';
  for (const sentence of sentences) {
    if ((buffer + ' ' + sentence).trim().length > maxChars && buffer) {
      out.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer = (buffer + ' ' + sentence).trim();
    }
  }
  if (buffer) out.push(buffer.trim());
  return out;
}

function determinePrimaryLanguage(segments: SegmentItem[]): SupportedLanguage {
  const counts: Record<SupportedLanguage, number> = {
    om: 0,
    am: 0,
    ti: 0,
    sid: 0,
    wal: 0,
    aa: 0,
    en: 0,
  };
  for (const seg of segments) {
    counts[seg.language] = (counts[seg.language] ?? 0) + Math.max(1, seg.wordCount);
  }
  const ranked = (Object.entries(counts) as Array<[SupportedLanguage, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  return ranked[0]?.[1] > 0 ? ranked[0][0] : 'om';
}

function stripRtfToPlainText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, ' ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/\\u(-?\d+)\??/g, (_, codeStr: string) => {
      const code = parseInt(codeStr, 10);
      return String.fromCharCode(code < 0 ? code + 65536 : code);
    })
    .replace(/\{\*?\\[^{}]+}|[{}]|\\\w+\s?/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

async function extractPdfBlocks(
  arrayBuffer: ArrayBuffer
): Promise<Array<{ heading?: string; text: string }>> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const blocks: Array<{ heading?: string; text: string }> = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      currentLine += str;
      if ('hasEOL' in item && item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      } else if (!str.endsWith(' ')) {
        currentLine += ' ';
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const joinedPageText = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (joinedPageText) {
      blocks.push({
        heading: `Page ${pageNum}`,
        text: joinedPageText,
      });
    }
    if (pageNum % 20 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return blocks;
}

function extractLegacyDocText(arrayBuffer: ArrayBuffer): string {
  const bytes = new Uint8Array(arrayBuffer);

  // Check if RTF disguised as .doc
  const headAscii = String.fromCharCode(...bytes.slice(0, 8));
  if (headAscii.startsWith('{\\rtf')) {
    return stripRtfToPlainText(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }

  // Extract clean UTF-16LE text runs (captures Amharic Ethiopic Fidel & Latin scripts)
  const utf16Runs: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    const isReadable =
      code === 10 ||
      code === 13 ||
      code === 9 ||
      (code >= 32 && code <= 126) ||
      (code >= 0x00c0 && code <= 0x024f) ||
      (code >= 0x1200 && code <= 0x137f) ||
      code === 0x2018 ||
      code === 0x2019 ||
      code === 0x201c ||
      code === 0x201d;

    if (isReadable) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 16 && /[a-zA-Z\u1200-\u137F]{3,}/.test(current)) {
        utf16Runs.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 16) {
    utf16Runs.push(current.trim());
  }

  if (utf16Runs.join(' ').length >= 40) {
    return utf16Runs
      .filter((r) => !/^(Root Entry|WordDocument|SummaryInformation|1Table|0Table|Microsoft Word)/i.test(r))
      .join('\n\n');
  }

  // Fallback ASCII/UTF-8 readable paragraph runs
  const decoded = new TextDecoder('latin1').decode(bytes);
  const asciiRuns = decoded.match(/[A-Za-z0-9\s.,;:'"!?()-]{24,}/g) ?? [];
  return asciiRuns
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => !/^(Root Entry|Microsoft|Normal\.dot|Times New Roman|Calibri)/i.test(s))
    .join('\n\n');
}

export function documentProjectToGeneratedBook(project: DocumentProject) {
  const chaptersMap = new Map<string, string[]>();
  for (const seg of project.segments) {
    const heading = seg.heading?.replace(/\s*\(cont\.\)$/, '') || 'Document Section';
    const list = chaptersMap.get(heading) ?? [];
    list.push(seg.text);
    chaptersMap.set(heading, list);
  }

  const chapters = Array.from(chaptersMap.entries()).map(([heading, paragraphs], idx) => ({
    chapterNumber: idx + 1,
    chapterTitle: heading,
    targetPagesForChapter: Math.max(1, Math.ceil(paragraphs.join(' ').split(/\s+/).length / 260)),
    sections: [{ heading: '', paragraphs }],
    continuitySummary: '',
  }));

  return {
    id: `export_${project.id}`,
    promptInput: project.title,
    title: project.title,
    subtitle: `Converted from ${project.sourceFileName}`,
    synopsis: '',
    language: project.primaryLanguage,
    genre: 'Document Edition',
    targetPages: Math.max(1, chapters.length),
    provider: 'gemini-free' as const,
    chapters,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export async function parseLocalFileToProject(
  file: File,
  languageOverride: LanguageFilter = 'auto',
  speechRate = 1.0
): Promise<DocumentProject> {
  const lower = file.name.toLowerCase();
  const blocks: Array<{ heading?: string; text: string }> = [];
  let sourceFormat: DocumentProject['sourceFormat'] = 'txt';

  const arrayBuffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 8));
  const isDocxMagic = headerBytes[0] === 0x50 && headerBytes[1] === 0x4b; // PK
  const isPdfMagic =
    headerBytes[0] === 0x25 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x44 &&
    headerBytes[3] === 0x46; // %PDF
  const isOleDocMagic =
    headerBytes[0] === 0xd0 &&
    headerBytes[1] === 0xcf &&
    headerBytes[2] === 0x11 &&
    headerBytes[3] === 0xe0; // OLE2 Compound .doc
  const headText = String.fromCharCode(...headerBytes);
  const isRtfMagic = headText.startsWith('{\\rtf');

  if (
    isDocxMagic ||
    lower.endsWith('.docx') ||
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    sourceFormat = 'docx';
    const htmlResult = await mammoth.convertToHtml({ arrayBuffer });

    if (htmlResult.value && htmlResult.value.trim()) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlResult.value, 'text/html');
      let activeHeading: string | undefined;

      const elements = Array.from(doc.body.children);
      for (const el of elements) {
        const tag = el.tagName.toUpperCase();
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;

        if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
          activeHeading = text;
        } else if (tag === 'UL' || tag === 'OL') {
          const items = Array.from(el.querySelectorAll('li'));
          for (const li of items) {
            const liText = (li.textContent ?? '').replace(/\s+/g, ' ').trim();
            if (liText) {
              blocks.push({ heading: activeHeading, text: liText });
            }
          }
        } else {
          blocks.push({ heading: activeHeading, text });
        }
      }
    }

    if (blocks.length === 0) {
      const raw = await mammoth.extractRawText({ arrayBuffer });
      const lines = raw.value.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        blocks.push({ text: line });
      }
    }
  } else if (isPdfMagic || lower.endsWith('.pdf') || file.type === 'application/pdf') {
    sourceFormat = 'pdf';
    const pdfBlocks = await extractPdfBlocks(arrayBuffer);
    blocks.push(...pdfBlocks);
  } else if (isRtfMagic || lower.endsWith('.rtf') || file.type === 'application/rtf') {
    sourceFormat = 'rtf';
    const rawRtf = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
    const plain = stripRtfToPlainText(rawRtf);
    for (const para of plain.split(/\n+/).map((p) => p.trim()).filter(Boolean)) {
      blocks.push({ text: para });
    }
  } else if (isOleDocMagic || lower.endsWith('.doc') || file.type === 'application/msword') {
    sourceFormat = 'doc';
    const extracted = extractLegacyDocText(arrayBuffer);
    for (const para of extracted.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)) {
      blocks.push({ text: para });
    }
  } else {
    sourceFormat = lower.endsWith('.md') ? 'md' : 'txt';
    const rawText = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
    const lines = rawText.split(/\r?\n/);
    let currentHeading: string | undefined;
    let paragraphBuffer: string[] = [];

    const flushBuffer = () => {
      const joined = paragraphBuffer.join(' ').trim();
      if (joined) {
        blocks.push({ heading: currentHeading, text: joined });
      }
      paragraphBuffer = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushBuffer();
        continue;
      }
      if (/^#{1,4}\s+/.test(trimmed)) {
        flushBuffer();
        currentHeading = trimmed.replace(/^#{1,4}\s+/, '').trim();
      } else {
        paragraphBuffer.push(trimmed);
      }
    }
    flushBuffer();
  }

  const segments = buildSegmentsFromParagraphs(blocks, languageOverride, speechRate);
  const title = file.name.replace(/\.(docx|doc|pdf|rtf|txt|md)$/i, '');
  const now = new Date().toISOString();

  return {
    id: makeId('doc'),
    title: title || 'Untitled Document',
    sourceFileName: file.name,
    sourceFileSize: file.size,
    sourceFormat,
    createdAt: now,
    updatedAt: now,
    primaryLanguage: determinePrimaryLanguage(segments),
    segments,
    characterCast: extractCharacterCastFromTexts(segments.map((s) => s.text), []),
  };
}

export function createProjectFromRawText(
  title: string,
  rawText: string,
  languageOverride: LanguageFilter = 'auto',
  speechRate = 1.0
): DocumentProject {
  const paragraphs = rawText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const blocks: Array<{ heading?: string; text: string }> = [];
  let activeHeading: string | undefined;

  for (const para of paragraphs) {
    const lines = para.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 1 && lines[0].length < 70 && !/[.!?።]$/.test(lines[0])) {
      activeHeading = lines[0].replace(/^#+\s*/, '');
    } else {
      blocks.push({ heading: activeHeading, text: lines.join(' ') });
    }
  }

  const segments = buildSegmentsFromParagraphs(blocks, languageOverride, speechRate);
  const now = new Date().toISOString();

  return {
    id: makeId('doc'),
    title: title.trim() || 'Developer Script',
    sourceFileName: `${(title.trim() || 'script').toLowerCase().replace(/\s+/g, '-')}.txt`,
    sourceFileSize: new Blob([rawText]).size,
    sourceFormat: 'manual',
    createdAt: now,
    updatedAt: now,
    primaryLanguage: determinePrimaryLanguage(segments),
    segments,
    characterCast: extractCharacterCastFromTexts(segments.map((s) => s.text), []),
  };
}

export const SAMPLE_DOCUMENTS: Array<{
  id: string;
  label: string;
  language: SupportedLanguage;
  title: string;
  rawText: string;
}> = [
  {
    id: 'sample-trilingual',
    label: 'Trilingual Developer Brief',
    language: 'om',
    title: 'Barnoota Teeknolojii fi Sagalee (Trilingual)',
    rawText: `Seensa Qophii Sagalee

Baga nagaan dhuftan. Barreeffamni kun Afaan Oromoo gara sagalee fi vidiyootti kallattiin kompiitara keessan irratti jijjiirama. Odeeffannoon tokkollee gara sarvara alaa hin ergamu.

የአማርኛ ሰነድ ወደ ድምጽ እና ቪዲዮ መቀየሪያ

ሰላም ለሁላችሁ። ይህ መተግበሪያ የዎርድ ሰነዶችን ያለ ኢንተርኔት እና ያለ ሰርቨር በቀጥታ በብራውዘር ውስጥ ወደ ድምጽ እና ቪዲዮ ይቀይራል።

Local English Narration

Everything runs locally inside your browser for individual developer workflows. Load any Word document, inspect phonetic transcriptions, preview synchronized slides, and download audio or video directly to disk.`,
  },
  {
    id: 'sample-om',
    label: 'Afaan Oromoo Essay',
    language: 'om',
    title: 'Guddina Afaan Oromoo fi Tekinoloojii',
    rawText: `Guddina Qubee fi Barnootaa

Afaan Oromoo afaan bal'aa fi seenaa dheeraa qabu dha. Qubeen Afaan Oromoo dubbisuu fi barreessuun salphaa fi ifa akka ta'u godha.

Hojii Misoomaa fi Walqunnamtii

Barreeffama Word gara sagalee fi vidiyootti jijjiiruun barattootaa fi ogeeyyii teeknolojii hedduuf faayidaa guddaa qaba. Meeshaan kun kompiitara dhuunfaa irratti qofa hojjeta.`,
  },
  {
    id: 'sample-am',
    label: 'Amharic Guide (አማርኛ)',
    language: 'am',
    title: 'የቴክኖሎጂ እና የትምህርት መመሪያ',
    rawText: `መግቢያ እና ዓላማ

ይህ የአማርኛ የዎርድ ሰነድ መቀየሪያ ለግል ገንቢዎች የተዘጋጀ ነው። ሰነዶችን ወደ ሌላ ቦታ ሳይጭኑ በራስዎ ኮምፒውተር ላይ ማቀነባበር ይችላሉ።

የድምጽ እና የቪዲዮ ውጤት

እያንዳንዱ አንቀጽ በራስ ሰር ተለይቶ ወደ ንጹህ የድምጽ ፋይል እና ከፍተኛ ጥራት ያለው የቪዲዮ ስላይድ ይቀየራል።`,
  },
  {
    id: 'sample-en',
    label: 'English Technical Spec',
    language: 'en',
    title: 'Offline Document Media Pipeline',
    rawText: `Local Architecture Overview

All Word document parsing runs directly in browser memory without network uploads. Paragraphs and headings are segmented automatically with language detection.

Audio and Video Rendering

You can preview narration using system voices or render deterministic WAV audio and HD WebM video directly to your downloads folder.`,
  },
  {
    id: 'sample-ethiopia',
    label: 'Ethiopia Heritage (Trilingual)',
    language: 'om',
    title: 'Itoophiyaa · ኢትዮጵያ · Land of Origins',
    rawText: `Itoophiyaa: Burqaa Seenaa fi Bunaa

Biyyi Itoophiyaa bosona bunaa Kafaa fi Jimmaa, Gaarreen Baalee fi holqa Soof Umar qabdi. Aadaan buna danfisuu fi Sirni Gadaa mallattoo kabajaa fi nagaa ti.

ኢትዮጵያ የታሪክ እና የውበት ምድር

ኢትዮጵያ ከሰሜን ላሊበላ እና አክሱም እስከ ደቡብ ባሌ ተራሮች እና ታላቁ የስምጥ ሸለቆ ድረስ በተፈጥሮ እና በባህል የበለጸገች ሀገር ናት።

Land of Coffee, Highlands & Living Languages

From the rock-hewn churches of Lalibela and the Simien peaks to Harar Jugol, Bale highlands, and the Blue Nile basin, Ethiopia weaves Afaan Oromoo, Amharic, and dozens of vibrant voices into one enduring tapestry.`,
  },
];
