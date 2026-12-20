import type { LexiconEntry, SupportedLanguage } from '../types/studio';

const LEXICON_STORAGE_KEY = 'qubee_fidel_pronunciation_lexicon_v1';

export const DEFAULT_LEXICON_ENTRIES: LexiconEntry[] = [
  {
    id: 'lex_finfinnee',
    term: 'Finfinnee',
    phonetic: 'Fin-fin-neh',
    language: 'om',
    notes: 'Capital city in Afaan Oromoo (long final ee)',
  },
  {
    id: 'lex_sof_umar',
    term: 'Soof Umar',
    phonetic: 'Sohf Oo-mar',
    language: 'om',
    notes: 'Bale limestone cave system',
  },
  {
    id: 'lex_aboolii',
    term: 'Aboolii',
    phonetic: 'Ah-boh-lee',
    language: 'om',
    notes: 'First round of Ethiopian coffee ceremony',
  },
  {
    id: 'lex_sirna_gadaa',
    term: 'Sirna Gadaa',
    phonetic: 'Sir-na Gah-daa',
    language: 'om',
    notes: 'Indigenous Oromo democratic system',
  },
  {
    id: 'lex_ethiopia_am',
    term: 'ኢትዮጵያ',
    phonetic: 'Ee-tyoh-pyah',
    language: 'am',
    notes: 'Ethiopia in Amharic Fidel',
  },
  {
    id: 'lex_lalibela_am',
    term: 'ላሊበላ',
    phonetic: 'Lah-li-be-lah',
    language: 'am',
    notes: 'Historic rock-hewn churches town',
  },
];

export function loadPronunciationLexicon(): LexiconEntry[] {
  try {
    const raw = localStorage.getItem(LEXICON_STORAGE_KEY);
    if (!raw) return DEFAULT_LEXICON_ENTRIES;
    const parsed = JSON.parse(raw) as LexiconEntry[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_LEXICON_ENTRIES;
  } catch {
    return DEFAULT_LEXICON_ENTRIES;
  }
}

export function savePronunciationLexicon(entries: LexiconEntry[]): void {
  try {
    localStorage.setItem(LEXICON_STORAGE_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // ignore storage errors
  }
}

export function getLexiconFingerprint(entries?: LexiconEntry[]): string {
  const list = entries ?? loadPronunciationLexicon();
  return list.map((e) => `${e.language}:${e.term}=${e.phonetic}`).join('|');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const BUILTIN_LEXICON_IDS = new Set(DEFAULT_LEXICON_ENTRIES.map((e) => e.id));

export function applyPronunciationLexicon(
  text: string,
  language: SupportedLanguage,
  entries?: LexiconEntry[],
  options?: { forNeuralTts?: boolean }
): string {
  const forNeuralTts = options?.forNeuralTts ?? false;
  const list = (entries ?? loadPronunciationLexicon()).filter((e) => {
    if (e.language !== language || !e.term.trim() || !e.phonetic.trim()) {
      return false;
    }
    // Skip English-hyphenated built-in approximations when sending to native Neural TTS
    // so Gemini reads authentic Qubee / Fidel directly. Keep user-added custom overrides.
    if (forNeuralTts && BUILTIN_LEXICON_IDS.has(e.id)) {
      return false;
    }
    return true;
  });
  if (list.length === 0) return text;

  let out = text;
  const sorted = [...list].sort((a, b) => b.term.length - a.term.length);
  for (const item of sorted) {
    const term = item.term.trim();
    const isAscii = /^[a-zA-Z0-9'’\s-]+$/.test(term);
    const pattern = isAscii
      ? new RegExp(`\\b${escapeRegExp(term)}\\b`, 'gi')
      : new RegExp(escapeRegExp(term), 'g');
    out = out.replace(pattern, item.phonetic.trim());
  }
  return out;
}
