import type { SupportedLanguage } from '../types/studio';

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  om: 'Afaan Oromoo',
  am: 'Amharic (አማርኛ)',
  ti: 'Tigrinya (ትግርኛ)',
  sid: 'Sidama (Sidaamu Afoo)',
  wal: 'Wolaytta (Wolayttatto)',
  aa: 'Afar (Qafar af)',
  en: 'English',
};

export const LANGUAGE_SHORT: Record<SupportedLanguage, string> = {
  om: 'OM',
  am: 'AM',
  ti: 'TI',
  sid: 'SID',
  wal: 'WAL',
  aa: 'AA',
  en: 'EN',
};

const OROMO_STOP_WORDS = new Set([
  'fi', 'kan', 'akka', 'irra', 'irratti', 'keessa', 'keessatti', 'garuu',
  'malee', 'jiru', 'jira', 'akkam', 'galatoomi', 'galatoomaa', 'nagaa',
  'nagaan', 'oromoo', 'afaan', 'biyya', 'namni', 'nama', 'yeroo', 'hojii',
  'barnoota', 'kitaaba', 'dubbii', 'dhugaa', 'fayyaa', 'hubannoo', 'qophii',
  'sagalee', 'vidiyoo', 'barreeffama', 'isaanii', 'keenya', 'keessan', 'hunda',
  'hundi', 'tokko', 'lama', 'sadii', 'afur', 'shan', 'kun', 'sun', 'kana',
  'sana', 'yoo', 'ykn', 'waan', 'isaa', 'ishii', 'isaan', 'ani', 'ati', 'nuti',
  'isin', 'bira', 'wajjin', 'dura', 'booda', 'gadi', 'oli', 'itti', 'irraa',
  'gara', 'har', 'amma', 'akkasumas', 'sababa', 'haala', 'bu', 'jirtu',
  'nagayaan', 'maaliif', 'eessa', 'yoom', 'eenyu', 'maal', 'akkas', 'sirrii',
  'gaarii', 'guddaa', 'xinnoo', 'haaraa', 'dheeraa', 'gabaabaa', 'barbaachisaa',
  'qaba', 'qabdu', 'qabna', 'ta', 'taa', 'tae', 'jedha', 'jedhu', 'godha',
  'ta\'e', 'ta\'a', 'ta\'uu', 'har\'a', 'boru', 'kaleessa', 'ganama', 'galgala',
  'waaqayyo', 'waaqa', 'seenaa', 'aadaa', 'ummatni', 'uummata', 'mootummaa',
  'barataa', 'barsiisaa', 'qorannoo', 'dhaloota', 'walitti', 'walqixa',
  'gammachuu', 'jaalala', 'kabaja', 'bilisummaa', 'haqa', 'dhimma', 'karoora',
  'bu\'aa', 'rakkoo', 'furmaata', 'yaada', 'beekumsa', 'ogummaa', 'haadha',
  'abbaa', 'ilma', 'intala', 'obboleessa', 'obboleettii', 'maatii', 'hiriyyaa',
  'mana', 'buna', 'bishaan', 'lafa', 'rooba', 'aduu', 'ji\'a', 'urjii',
  'gaara', 'laga', 'muka', 'biqiltuu', 'bineensa', 'simbira', 'nyaata',
  'dhugaatii', 'uffata', 'kitaabota', 'jechoota', 'hima', 'boqonnaa', 'fuula',
  'akkaataa', 'hanga', 'osoo', 'ykn', 'waan', 'ta\'eef', 'sababni', 'jechuun',
  'keessummaa', 'gargaarsa', 'hirmannaa', 'qabsoo', 'mul\'ata', 'milkaa\'ina',
]);

const ENGLISH_STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'what', 'all', 'when', 'your', 'can',
  'said', 'there', 'use', 'each', 'which', 'their', 'will', 'other', 'about',
  'out', 'many', 'then', 'them', 'these', 'some', 'would', 'make', 'like',
  'into', 'time', 'look', 'two', 'more', 'write', 'see', 'number', 'way',
  'could', 'people', 'than', 'first', 'water', 'been', 'call', 'who', 'its',
  'now', 'find', 'long', 'down', 'day', 'did', 'get', 'come', 'made', 'may',
  'document', 'audio', 'video', 'convert', 'converter', 'local', 'developer',
]);

const TIGRINYA_MARKERS = new Set([
  'ኣብ', 'ናይ', 'ከም', 'ምስ', 'እዩ', 'እያ', 'እዮም', 'እየን', 'ን', 'ዝ', 'ትግርኛ',
  'ኣሎ', 'ኣላ', 'ኣለዉ', 'ከኣ', 'ግና', 'ወይ', 'ስለዚ', 'ብዛዕባ', 'ሰላም', 'የቐንየለይ',
]);

const SIDAMA_MARKERS = new Set([
  'sidaama', 'sidaamu', 'afoo', 'haaro', 'baatto', 'keere', 'busha', 'dancha',
  'mannu', 'qooxxo', 'rosaano', 'gobbate', 'hawaasa', 'tenne', 'kuni',
]);

const WOLAYTTA_MARKERS = new Set([
  'wolaytta', 'wolayttatto', 'taani', 'neeni', 'hegaa', 'hagee', 'asay', 'biittaa',
  'lo’o', 'saro', 'galatays', 'xossaa', 'doonaa', 'maxaafaa',
]);

const AFAR_MARKERS = new Set([
  'qafar', 'af', 'inkih', 'anuu', 'atu', 'usuk', 'nagay', 'gadda', 'meqe',
  'baaxo', 'samara', 'maruw', 'kay', 'taqabi',
]);

export function detectLanguage(text: string): {
  language: SupportedLanguage;
  confidence: number;
} {
  const cleaned = text.trim();
  if (!cleaned) {
    return { language: 'en', confidence: 0.5 };
  }

  // 1. Check Ethiopic Unicode block (Amharic / Tigrinya Fidel)
  const ethiopicMatches = cleaned.match(/[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/g);
  const nonSpaceChars = cleaned.replace(/\s+/g, '');
  if (ethiopicMatches && nonSpaceChars.length > 0) {
    const ratio = ethiopicMatches.length / nonSpaceChars.length;
    if (ratio >= 0.15) {
      const ethWords = cleaned.split(/\s+/).filter(Boolean);
      let tiHits = 0;
      for (const w of ethWords) {
        if (TIGRINYA_MARKERS.has(w) || /[ቐቑቒቓቔቕቖ]/.test(w)) {
          tiHits += 1;
        }
      }
      if (tiHits >= 2 || (ethWords.length <= 6 && tiHits >= 1)) {
        return {
          language: 'ti',
          confidence: Math.min(0.96, 0.72 + ratio * 0.22),
        };
      }
      return {
        language: 'am',
        confidence: Math.min(0.99, 0.72 + ratio * 0.27),
      };
    }
  }

  // 2. Score Latin-script Ethiopian languages (Afaan Oromoo, Sidama, Wolaytta, Afar) vs English
  const words = cleaned
    .toLowerCase()
    .split(/[\s,.;:!?()[\]"{}]+/)
    .filter(Boolean);

  let oromoScore = 0;
  let sidamaScore = 0;
  let wolayttaScore = 0;
  let afarScore = 0;
  let englishScore = 0;

  for (const rawWord of words) {
    const stripped = rawWord.replace(/'/g, '');
    if (OROMO_STOP_WORDS.has(rawWord) || OROMO_STOP_WORDS.has(stripped)) {
      oromoScore += 3;
    }
    if (SIDAMA_MARKERS.has(rawWord) || SIDAMA_MARKERS.has(stripped)) {
      sidamaScore += 4;
    }
    if (WOLAYTTA_MARKERS.has(rawWord) || WOLAYTTA_MARKERS.has(stripped)) {
      wolayttaScore += 4;
    }
    if (AFAR_MARKERS.has(rawWord) || AFAR_MARKERS.has(stripped)) {
      afarScore += 4;
    }
    if (ENGLISH_STOP_WORDS.has(rawWord)) {
      englishScore += 2.5;
    }

    // Qubee phonetic markers: doubled vowels, digraphs, internal apostrophes
    if (/(aa|ee|ii|oo|uu)/.test(rawWord)) {
      oromoScore += 1.4;
      sidamaScore += 0.4;
      wolayttaScore += 0.4;
    }
    if (/(dh|ny|ph)/.test(rawWord)) {
      oromoScore += 1.6;
    }
    if (/[a-z]'[a-z]/i.test(rawWord)) {
      oromoScore += 1.8;
    }
    if (/(chuu|dha|ttii|oota|eenya|ummaa)$/.test(rawWord)) {
      oromoScore += 2.2;
    }
    if (/(tion|ing|ment|ness|ould|ght)$/.test(rawWord)) {
      englishScore += 1.6;
    }
  }

  const candidates: Array<{ lang: SupportedLanguage; score: number }> = [
    { lang: 'om' as SupportedLanguage, score: oromoScore },
    { lang: 'sid' as SupportedLanguage, score: sidamaScore },
    { lang: 'wal' as SupportedLanguage, score: wolayttaScore },
    { lang: 'aa' as SupportedLanguage, score: afarScore },
    { lang: 'en' as SupportedLanguage, score: englishScore },
  ].sort((a, b) => b.score - a.score);

  const top = candidates[0];
  const sum = candidates.reduce((acc, c) => acc + c.score, 0) + 0.01;
  if (top.score > 1.2) {
    return {
      language: top.lang,
      confidence: Math.min(0.98, Math.max(0.58, top.score / sum)),
    };
  }

  return {
    language: 'en',
    confidence: 0.55,
  };
}

// Complete Ethiopic (Amharic Fidel) base consonant series starting at U+1200
// Each row in the standard 8-column Ge'ez table shares base + offset 0..7:
// 0: ä (e), 1: u, 2: i, 3: a, 4: e (ē), 5: ə (i/schwa), 6: o, 7: wa
const FIDEL_BASE_CONSONANTS: Record<number, string> = {
  0x1200: 'h',   // ሀ
  0x1208: 'l',   // ለ
  0x1210: 'h',   // ሐ
  0x1218: 'm',   // መ
  0x1220: 's',   // ሠ
  0x1228: 'r',   // ረ
  0x1230: 's',   // ሰ
  0x1238: 'sh',  // ሸ
  0x1240: 'q',   // ቀ
  0x1250: 'qh',  // ቐ
  0x1260: 'b',   // በ
  0x1268: 'v',   // ቨ
  0x1270: 't',   // ተ
  0x1278: 'ch',  // ቸ
  0x1280: 'h',   // ኀ
  0x1290: 'n',   // ነ
  0x1298: 'ny',  // ኘ
  0x12a0: '',    // አ (glottal onset + vowel)
  0x12a8: 'k',   // ከ
  0x12b8: 'kh',  // ኸ
  0x12c8: 'w',   // ወ
  0x12d0: '',    // ዐ
  0x12d8: 'z',   // ዘ
  0x12e0: 'zh',  // ዠ
  0x12e8: 'y',   // የ
  0x12f0: 'd',   // ደ
  0x12f8: 'j',   // ጀ
  0x1308: 'g',   // ገ
  0x1318: 'gg',  // ጘ
  0x1320: 't',   // ጠ (ejective)
  0x1328: 'ch',  // ጨ (ejective)
  0x1330: 'p',   // ጰ (ejective)
  0x1338: 'ts',  // ጸ
  0x1340: 'ts',  // ፀ
  0x1348: 'f',   // ፈ
  0x1350: 'p',   // ፐ
};

const FIDEL_VOWELS = ['e', 'u', 'i', 'a', 'ee', 'i', 'o', 'wa'];

const FIDEL_SPECIAL_LABIALIZED: Record<number, string> = {
  0x1248: 'qwe', 0x124a: 'qwi', 0x124b: 'qwa', 0x124c: 'qwee', 0x124d: 'qwi',
  0x1288: 'hwe', 0x128a: 'hwi', 0x128b: 'hwa', 0x128c: 'hwee', 0x128d: 'hwi',
  0x12b0: 'kwe', 0x12b2: 'kwi', 0x12b3: 'kwa', 0x12b4: 'kwee', 0x12b5: 'kwi',
  0x1310: 'gwe', 0x1312: 'gwi', 0x1313: 'gwa', 0x1314: 'gwee', 0x1315: 'gwi',
};

const ETHIOPIC_PUNCTUATION: Record<string, string> = {
  '፡': ' ',
  '።': '. ',
  '፣': ', ',
  '፤': '; ',
  '፥': ': ',
  '፦': ': ',
  '፧': '? ',
  '፨': '. ',
};

export function transliterateAmharicToPhonetic(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ETHIOPIC_PUNCTUATION[ch]) {
      out += ETHIOPIC_PUNCTUATION[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if (FIDEL_SPECIAL_LABIALIZED[code]) {
      out += FIDEL_SPECIAL_LABIALIZED[code];
      continue;
    }

    // Ethiopic numerals U+1369..U+137C
    if (code >= 0x1369 && code <= 0x1371) {
      out += String(code - 0x1368);
      continue;
    }

    if (code >= 0x1200 && code <= 0x1357) {
      // Find base row aligned by 8
      const offset = code % 8;
      const base = code - offset;
      const consonant = FIDEL_BASE_CONSONANTS[base];
      if (consonant !== undefined) {
        const vowel = FIDEL_VOWELS[offset] ?? '';
        // 6th order (sads) at end of syllable acts as consonant or short schwa
        if (offset === 5) {
          out += consonant === '' ? 'i' : `${consonant}i`;
        } else {
          out += `${consonant}${vowel}`;
        }
        continue;
      }
    }

    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function oromoToPhonetic(text: string): string {
  // Preserve authentic Qubee Afaan Oromoo verbatim without converting apostrophes or injecting foreign spelling
  return text.replace(/\s+/g, ' ').trim();
}

export function buildPhoneticText(text: string, lang: SupportedLanguage): string {
  if (lang === 'am' || lang === 'ti') {
    return transliterateAmharicToPhonetic(text);
  }
  if (lang === 'om' || lang === 'sid' || lang === 'wal' || lang === 'aa') {
    return oromoToPhonetic(text);
  }
  return text.trim();
}

export function estimateDurationSeconds(
  text: string,
  language: SupportedLanguage,
  speechRate = 1.0
): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Base words per minute: Ethiopic Fidel tokens tend to be slightly denser per word
  const baseWpm = language === 'am' || language === 'ti' ? 115 : language === 'en' ? 145 : 125;
  const effectiveWpm = baseWpm * Math.max(0.5, Math.min(2.0, speechRate));
  const rawSeconds = (words / effectiveWpm) * 60;
  return Math.max(2.4, Number(rawSeconds.toFixed(1)));
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export interface QubeeGuideItem {
  symbol: string;
  name: string;
  soundHint: string;
  example: string;
}

export const QUBEE_PRONUNCIATION_GUIDE: QubeeGuideItem[] = [
  {
    symbol: 'dh',
    name: 'Dha (Qubee Dachaa)',
    soundHint: "Sagalee 'd' keessoo afaaniitiin gara keessatti harkifamu",
    example: 'dhugaa',
  },
  {
    symbol: 'ny',
    name: 'Nya (Qubee Dachaa)',
    soundHint: 'Sagalee walitti hidhame kan arraba gara oliitti butu',
    example: 'nyaata',
  },
  {
    symbol: 'ch',
    name: 'Cha (Qubee Dachaa)',
    soundHint: 'Sagalee caccabaa fi jabaa qulqulluu',
    example: 'jecha',
  },
  {
    symbol: 'ph',
    name: 'Pha (Qubee Dachaa)',
    soundHint: "Sagalee 'p' hidhii irraa dhoohu (kan 'f' miti)",
    example: 'buphaa',
  },
  {
    symbol: 'sh',
    name: 'Sha (Qubee Dachaa)',
    soundHint: 'Sagalee lallaafaa qilleensa baasu',
    example: 'shan',
  },
  {
    symbol: 'q',
    name: 'Qa (Dubbifamaa)',
    soundHint: 'Sagalee qoonqoo duubaa jabaatee ba’u',
    example: 'qalama',
  },
  {
    symbol: 'x',
    name: 'Xa (Dubbifamaa)',
    soundHint: "Sagalee 't' dhoohu kan Afaan Oromoo",
    example: 'xalayaa',
  },
  {
    symbol: 'c',
    name: 'Ca (Dubbifamaa)',
    soundHint: 'Sagalee jabaatee qillisu',
    example: 'caaltuu',
  },
  {
    symbol: "'",
    name: 'Hudhaa',
    soundHint: 'Boqonnaa gabaabaa dubbachiiftuu lama gidduutti',
    example: "har'a",
  },
  {
    symbol: 'aa ee ii oo uu',
    name: 'Dubbachiiftuu Dheeraa',
    soundHint: 'Sagalee dheerina dachaa qabuun sirriitti dheeressuu',
    example: 'galatoomaa',
  },
];

interface QubeeToken {
  text: string;
  kind: 'C' | 'V' | 'H';
}

function tokenizeQubeeWord(word: string): QubeeToken[] {
  const lower = word.toLowerCase();
  const tokens: QubeeToken[] = [];
  let i = 0;
  const digraphs = new Set(['dh', 'ny', 'ch', 'ph', 'sh', 'ts', 'zh']);

  while (i < lower.length) {
    const ch = lower[i];
    const pair = lower.slice(i, i + 2);

    if (ch === "'" || ch === '’') {
      tokens.push({ text: "'", kind: 'H' });
      i += 1;
      continue;
    }

    if (digraphs.has(pair)) {
      tokens.push({ text: word.slice(i, i + 2), kind: 'C' });
      i += 2;
      continue;
    }

    if (
      pair === 'aa' ||
      pair === 'ee' ||
      pair === 'ii' ||
      pair === 'oo' ||
      pair === 'uu'
    ) {
      tokens.push({ text: word.slice(i, i + 2), kind: 'V' });
      i += 2;
      continue;
    }

    if ('aeiou'.includes(ch)) {
      tokens.push({ text: word[i], kind: 'V' });
      i += 1;
      continue;
    }

    if (/[a-z]/.test(ch)) {
      tokens.push({ text: word[i], kind: 'C' });
      i += 1;
      continue;
    }

    i += 1;
  }

  return tokens;
}

export function syllabifyOromoWord(rawWord: string): string[] {
  const cleaned = rawWord.replace(/^[^a-zA-Z'’]+|[^a-zA-Z'’]+$/g, '');
  if (!cleaned) return [];
  const tokens = tokenizeQubeeWord(cleaned);
  if (tokens.length === 0) return [cleaned];

  const syllables: string[] = [];
  let current = '';

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    if (tok.kind === 'H') {
      if (current) {
        syllables.push(current);
        current = '';
      }
      current += "'";
      continue;
    }

    current += tok.text;

    if (tok.kind === 'V') {
      const nextIsC = next?.kind === 'C';
      const afterNextIsC = tokens[i + 2]?.kind === 'C' || tokens[i + 2]?.kind === 'H';
      if (nextIsC && afterNextIsC) {
        current += next.text;
        i += 1;
      }
      syllables.push(current);
      current = '';
    }
  }

  if (current) {
    if (syllables.length > 0 && !/[aeiouAEIOU]/.test(current)) {
      syllables[syllables.length - 1] += current;
    } else {
      syllables.push(current);
    }
  }

  return syllables;
}

export interface OromoWordAnalysis {
  word: string;
  syllables: string[];
  features: Array<{ token: string; hint: string }>;
  vowelPattern?: string;
  morphology?: { stem: string; suffix: string; label: string };
}

const OROMO_MORPH_SUFFIXES: Array<{ suffix: string; label: string }> = [
  { suffix: 'ummaa', label: 'Maqaa yaadaa (-ummaa)' },
  { suffix: 'eenya', label: 'Maqaa haalaa (-eenya)' },
  { suffix: 'oota', label: 'Baay’ina (-oota)' },
  { suffix: 'wwan', label: 'Baay’ina (-wwan)' },
  { suffix: 'chuu', label: 'Gocha xumura (-chuu)' },
  { suffix: 'dhaan', label: 'Meeshaa / sababa (-dhaan)' },
  { suffix: 'keessatti', label: 'Iddoo keessaa (-keessatti)' },
  { suffix: 'keenya', label: 'Abbummaa (-keenya)' },
  { suffix: 'keessan', label: 'Abbummaa (-keessan)' },
  { suffix: 'isaanii', label: 'Abbummaa (-isaanii)' },
  { suffix: 'irraa', label: 'Ka’umsa (-irraa)' },
  { suffix: 'irratti', label: 'Iddoo irraa (-irratti)' },
  { suffix: 'tti', label: 'Kallattii / iddoo (-tti)' },
  { suffix: 'dha', label: 'Himaa (-dha)' },
];

export function analyzeOromoWord(rawWord: string): OromoWordAnalysis {
  const word = rawWord.replace(/^[^a-zA-Z'’]+|[^a-zA-Z'’]+$/g, '');
  const syllables = syllabifyOromoWord(word);
  const lower = word.toLowerCase();
  const features: Array<{ token: string; hint: string }> = [];
  const seen = new Set<string>();

  const checks: Array<{ regex: RegExp; token: string; hint: string }> = [
    { regex: /dh/, token: 'dh', hint: "Qubee dachaa 'dh' (gara keessatti harkifama)" },
    { regex: /ny/, token: 'ny', hint: "Qubee dachaa 'ny' (sagalee lafaa olii)" },
    { regex: /ch/, token: 'ch', hint: "Qubee dachaa 'ch' (caccabaa qulqulluu)" },
    { regex: /ph/, token: 'ph', hint: "Qubee dachaa 'ph' (hidhii irraa dhoohu)" },
    { regex: /sh/, token: 'sh', hint: "Qubee dachaa 'sh' (sagalee lallaafaa)" },
    { regex: /q/, token: 'q', hint: "Dubbifamaa 'q' (qoonqoo duubaa jabaa)" },
    { regex: /x/, token: 'x', hint: "Dubbifamaa 'x' (dhoohaa qulqulluu)" },
    { regex: /(?<!s|c)c(?!h)/, token: 'c', hint: "Dubbifamaa 'c' (sagalee jabaa Qubee)" },
    { regex: /['’]/, token: "'", hint: 'Hudhaa (boqonnaa gabaabaa gidduu)' },
    { regex: /aa/, token: 'aa', hint: 'Dubbachiiftuu dheeraa (aa)' },
    { regex: /ee/, token: 'ee', hint: 'Dubbachiiftuu dheeraa (ee)' },
    { regex: /ii/, token: 'ii', hint: 'Dubbachiiftuu dheeraa (ii)' },
    { regex: /oo/, token: 'oo', hint: 'Dubbachiiftuu dheeraa (oo)' },
    { regex: /uu/, token: 'uu', hint: 'Dubbachiiftuu dheeraa (uu)' },
    { regex: /(bb|dd|gg|kk|ll|mm|nn|pp|qq|rr|ss|tt|xx)/, token: 'jabina', hint: 'Jabina dubbifamaa (qubee walfakkaataa lama)' },
  ];

  for (const chk of checks) {
    if (chk.regex.test(lower) && !seen.has(chk.token)) {
      seen.add(chk.token);
      features.push({ token: chk.token, hint: chk.hint });
    }
  }

  const vowelPattern = syllables
    .map((s) => (/(aa|ee|ii|oo|uu)/i.test(s) ? 'Dheeraa' : 'Gabaabaa'))
    .join(' · ');

  let morphology: OromoWordAnalysis['morphology'];
  for (const entry of OROMO_MORPH_SUFFIXES) {
    if (lower.length > entry.suffix.length + 2 && lower.endsWith(entry.suffix)) {
      morphology = {
        stem: word.slice(0, word.length - entry.suffix.length),
        suffix: `-${entry.suffix}`,
        label: entry.label,
      };
      break;
    }
  }

  return { word, syllables, features, vowelPattern: vowelPattern || undefined, morphology };
}

export function syllabifyEnglishWord(rawWord: string): string[] {
  const cleaned = rawWord.replace(/^[^a-zA-Z'’]+|[^a-zA-Z'’]+$/g, '');
  if (!cleaned) return [];
  const lower = cleaned.toLowerCase();
  if (lower.length <= 3) return [cleaned];

  const vowelGroupRegex = /[aeiouy]+/gi;
  const groups: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = vowelGroupRegex.exec(lower)) !== null) {
    groups.push({ start: m.index, end: m.index + m[0].length });
  }
  if (groups.length <= 1) return [cleaned];

  // Ignore trailing silent 'e' when >=2 vowel nuclei exist
  if (
    groups.length > 1 &&
    lower.endsWith('e') &&
    !lower.endsWith('le') &&
    groups[groups.length - 1].start === lower.length - 1
  ) {
    groups.pop();
  }
  if (groups.length <= 1) return [cleaned];

  const parts: string[] = [];
  let sliceStart = 0;
  for (let i = 0; i < groups.length - 1; i++) {
    const gapStart = groups[i].end;
    const gapEnd = groups[i + 1].start;
    const consonantCount = gapEnd - gapStart;
    const cutPoint =
      consonantCount <= 1 ? gapStart : gapStart + Math.floor(consonantCount / 2);
    parts.push(cleaned.slice(sliceStart, cutPoint));
    sliceStart = cutPoint;
  }
  parts.push(cleaned.slice(sliceStart));
  return parts.filter(Boolean);
}

export function syllabifyReaderWord(
  rawWord: string,
  lang: 'om' | 'en' | 'am'
): string[] {
  const hasFidel = /[\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]/.test(rawWord);
  if (lang === 'am' || hasFidel) {
    const clean = rawWord.replace(
      /^[^\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]+|[^\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]+$/g,
      ''
    );
    return Array.from(clean);
  }
  if (lang === 'en') {
    return syllabifyEnglishWord(rawWord);
  }
  return syllabifyOromoWord(rawWord);
}

export function analyzeReaderWord(
  rawWord: string,
  lang: 'om' | 'en' | 'am'
): OromoWordAnalysis {
  const hasFidel = /[\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]/.test(rawWord);
  if (lang === 'am' || hasFidel) {
    const word = rawWord.replace(
      /^[^\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]+|[^\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]+$/g,
      ''
    );
    const syllables = Array.from(word);
    const phonetic = transliterateAmharicToPhonetic(word);
    const features: Array<{ token: string; hint: string }> = [];
    if (phonetic) {
      features.push({
        token: phonetic,
        hint: 'Ethiopic Fidel phonetic pronunciation guide',
      });
    }
    if (/[ቀቁቁቂቃቄቅቆ]/.test(word)) {
      features.push({ token: 'ቀ (q)', hint: 'Uvular ejective k' });
    }
    if (/[ጠጡጢጣጤጥጦ]/.test(word)) {
      features.push({ token: 'ጠ (ṭ)', hint: 'Sharp ejective t' });
    }
    if (/[ጨጩጪጫጬጭጮ]/.test(word)) {
      features.push({ token: 'ጨ (č̣)', hint: 'Ejective ch burst' });
    }
    if (/[ጸጹጺጻጼጽጾፀ]/.test(word)) {
      features.push({ token: 'ጸ (ṣ)', hint: 'Sharp ejective ts' });
    }
    if (/[ጰጱጲጳጴጵጶ]/.test(word)) {
      features.push({ token: 'ጰ (p̣)', hint: 'Bursting ejective p' });
    }
    return { word, syllables, features };
  }

  if (lang === 'en') {
    const word = rawWord.replace(/^[^a-zA-Z'’]+|[^a-zA-Z'’]+$/g, '');
    const syllables = syllabifyEnglishWord(word);
    const lower = word.toLowerCase();
    const features: Array<{ token: string; hint: string }> = [];
    if (/th/.test(lower)) features.push({ token: 'th', hint: 'Interdental "th" fricative' });
    if (/sh/.test(lower)) features.push({ token: 'sh', hint: 'Soft postalveolar "sh"' });
    if (/ch/.test(lower)) features.push({ token: 'ch', hint: 'Crisp "ch" affricate' });
    if (/(tion|sion)$/.test(lower)) {
      features.push({ token: '-tion', hint: 'Unstressed "-shən" ending' });
    }
    if (/ough/.test(lower)) features.push({ token: 'ough', hint: 'Context-dependent vowel cluster' });
    return { word, syllables, features };
  }

  return analyzeOromoWord(rawWord);
}

