import type {
  CitationFormatStyle,
  EvidenceSource,
  GeneratedBook,
} from '../types/studio';

export const CITATION_STYLE_OPTIONS: Array<{
  id: CitationFormatStyle;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'apa',
    label: 'APA 7th Edition',
    shortLabel: 'APA 7th',
    description: 'Author (Year). Title. Publisher / Venue. URL',
  },
  {
    id: 'mla',
    label: 'MLA 9th Edition',
    shortLabel: 'MLA 9th',
    description: 'Author. "Title." Publisher / Venue, Year. URL.',
  },
  {
    id: 'chicago',
    label: 'Chicago Notes & Bibliography',
    shortLabel: 'Chicago',
    description: 'Author. Title. Publisher / Venue, Year. URL.',
  },
  {
    id: 'harvard',
    label: 'Harvard Referencing',
    shortLabel: 'Harvard',
    description: 'Author (Year) Title. Publisher / Venue. Available at: URL.',
  },
  {
    id: 'ieee',
    label: 'IEEE Numbered Style',
    shortLabel: 'IEEE',
    description: '[#] Author, "Title," Publisher / Venue, Year. [Online].',
  },
];

export function sanitizeSafeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function normalizeSourceDedupKey(src: EvidenceSource): string {
  const safeUrl = sanitizeSafeHttpUrl(src.url);
  if (safeUrl) {
    return `url:${safeUrl.toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '')}`;
  }
  const titleKey = (src.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const authorKey = (src.authors || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `ta:${titleKey}|${authorKey}`;
}

export function compileBookBibliography(book: GeneratedBook): EvidenceSource[] {
  const byKey = new Map<string, EvidenceSource>();

  const register = (src: EvidenceSource, chapterNum?: number) => {
    if (!src || !src.title?.trim()) return;
    const key = normalizeSourceDedupKey(src);
    const safeUrl = sanitizeSafeHttpUrl(src.url);
    const resolvedCh = chapterNum ?? src.chapterNumber;
    const existing = byKey.get(key);

    if (existing) {
      const chSet = new Set<number>([
        ...(existing.citedInChapters ?? []),
        ...(existing.chapterNumber ? [existing.chapterNumber] : []),
        ...(src.citedInChapters ?? []),
        ...(resolvedCh ? [resolvedCh] : []),
      ]);
      byKey.set(key, {
        ...existing,
        authors: existing.authors || src.authors,
        year: existing.year || src.year,
        publisherOrVenue: existing.publisherOrVenue || src.publisherOrVenue,
        url: existing.url || safeUrl,
        verifiedBySearch: existing.verifiedBySearch || Boolean(src.verifiedBySearch && safeUrl),
        snippet: existing.snippet || src.snippet,
        confidence:
          existing.confidence === 'high' || src.confidence === 'high'
            ? 'high'
            : existing.confidence === 'moderate' || src.confidence === 'moderate'
              ? 'moderate'
              : 'needs-review',
        citedInChapters: Array.from(chSet).sort((a, b) => a - b),
      });
      return;
    }

    const chSet = new Set<number>([
      ...(src.citedInChapters ?? []),
      ...(resolvedCh ? [resolvedCh] : []),
    ]);
    byKey.set(key, {
      ...src,
      title: src.title.trim(),
      authors: src.authors?.trim() || undefined,
      year: src.year?.trim() || undefined,
      publisherOrVenue: src.publisherOrVenue?.trim() || undefined,
      url: safeUrl,
      verifiedBySearch: Boolean(src.verifiedBySearch && safeUrl),
      citedInChapters: Array.from(chSet).sort((a, b) => a - b),
    });
  };

  if (Array.isArray(book.bibliography)) {
    for (const s of book.bibliography) {
      register(s, s.chapterNumber);
    }
  }

  for (const ch of book.chapters ?? []) {
    const sources = ch.evidencePack?.sources;
    if (Array.isArray(sources)) {
      for (const s of sources) {
        register(s, ch.chapterNumber);
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const aVerified = a.verifiedBySearch ? 0 : 1;
    const bVerified = b.verifiedBySearch ? 0 : 1;
    if (aVerified !== bVerified) return aVerified - bVerified;
    const aKey = (a.authors || a.title).toLowerCase();
    const bKey = (b.authors || b.title).toLowerCase();
    return aKey.localeCompare(bKey);
  });
}

export function computeBookEvidenceStats(book: GeneratedBook): {
  groundedChapters: number;
  totalChapters: number;
  totalSources: number;
  verifiedSearchSources: number;
  totalClaims: number;
  supportedClaims: number;
  contestedClaims: number;
  counterArgumentsCount: number;
  limitationsCount: number;
} {
  const bib = compileBookBibliography(book);
  let groundedChapters = 0;
  let totalClaims = 0;
  let supportedClaims = 0;
  let contestedClaims = 0;
  let counterArgumentsCount = 0;
  let limitationsCount = 0;

  for (const ch of book.chapters ?? []) {
    const ep = ch.evidencePack;
    if (!ep) continue;
    groundedChapters += 1;
    for (const c of ep.claims ?? []) {
      totalClaims += 1;
      if (c.status === 'supported') supportedClaims += 1;
      if (c.status === 'contested') contestedClaims += 1;
    }
    counterArgumentsCount += (ep.counterArguments ?? []).length;
    limitationsCount += (ep.limitations ?? []).length;
  }

  return {
    groundedChapters,
    totalChapters: book.chapters?.length ?? 0,
    totalSources: bib.length,
    verifiedSearchSources: bib.filter((s) => s.verifiedBySearch).length,
    totalClaims,
    supportedClaims,
    contestedClaims,
    counterArgumentsCount,
    limitationsCount,
  };
}

export function formatCitation(
  source: EvidenceSource,
  style: CitationFormatStyle = 'apa',
  index = 1
): string {
  const authors = source.authors?.trim() || 'Unknown Author / Organization';
  const year = source.year?.trim() || 'n.d.';
  const title = source.title.trim().replace(/\.$/, '');
  const venue = source.publisherOrVenue?.trim();
  const safeUrl = sanitizeSafeHttpUrl(source.url);

  switch (style) {
    case 'mla': {
      const parts = [
        `${authors}.`,
        source.sourceType === 'book' ? `${title}.` : `"${title}."`,
        venue ? `${venue},` : '',
        `${year}.`,
        safeUrl ? `${safeUrl}.` : '',
      ];
      return parts.filter(Boolean).join(' ');
    }
    case 'chicago': {
      const parts = [
        `${authors}.`,
        source.sourceType === 'book' ? `${title}.` : `"${title}."`,
        venue ? `${venue},` : '',
        `${year}.`,
        safeUrl ? `${safeUrl}.` : '',
      ];
      return parts.filter(Boolean).join(' ');
    }
    case 'harvard': {
      const parts = [
        `${authors} (${year})`,
        `${title}.`,
        venue ? `${venue}.` : '',
        safeUrl ? `Available at: ${safeUrl}.` : '',
      ];
      return parts.filter(Boolean).join(' ');
    }
    case 'ieee': {
      const parts = [
        `[${index}]`,
        `${authors},`,
        `"${title},"`,
        venue ? `${venue},` : '',
        `${year}.`,
        safeUrl ? `[Online]. Available: ${safeUrl}` : '',
      ];
      return parts.filter(Boolean).join(' ');
    }
    case 'apa':
    default: {
      const parts = [
        `${authors}. (${year}).`,
        `${title}.`,
        venue ? `${venue}.` : '',
        safeUrl ? `${safeUrl}` : '',
      ];
      return parts.filter(Boolean).join(' ');
    }
  }
}

export function formatBibliographyText(
  sources: EvidenceSource[],
  style: CitationFormatStyle = 'apa'
): string {
  if (!sources.length) return '';
  return sources
    .map((src, idx) => formatCitation(src, style, idx + 1))
    .join('\n');
}

function escapeBibValue(val: string): string {
  return val.replace(/\\/g, '').replace(/[{}]/g, '').trim();
}

export function formatBibTeX(sources: EvidenceSource[]): string {
  if (!sources.length) return '';
  return sources
    .map((src, idx) => {
      const entryType =
        src.sourceType === 'peer-reviewed'
          ? 'article'
          : src.sourceType === 'book'
            ? 'book'
            : src.sourceType === 'report'
              ? 'techreport'
              : 'misc';
      const authorSlug = (src.authors || 'ref')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 14);
      const yearSlug = (src.year || '').replace(/[^0-9]/g, '').slice(0, 4) || 'nd';
      const citeKey = `${authorSlug || 'source'}_${yearSlug}_${idx + 1}`;
      const safeUrl = sanitizeSafeHttpUrl(src.url);

      const fields: string[] = [
        `  title = {${escapeBibValue(src.title)}}`,
      ];
      if (src.authors) fields.push(`  author = {${escapeBibValue(src.authors)}}`);
      if (src.year && /^\d{4}/.test(src.year)) {
        fields.push(`  year = {${src.year.slice(0, 4)}}`);
      }
      if (src.publisherOrVenue) {
        const key = entryType === 'article' ? 'journal' : 'publisher';
        fields.push(`  ${key} = {${escapeBibValue(src.publisherOrVenue)}}`);
      }
      if (safeUrl) {
        fields.push(`  howpublished = {\\url{${safeUrl}}}`);
      }
      if (src.verifiedBySearch) {
        fields.push('  note = {Search-verified web reference}');
      }
      return `@${entryType}{${citeKey},\n${fields.join(',\n')}\n}`;
    })
    .join('\n\n');
}
