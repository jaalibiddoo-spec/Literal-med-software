import type { GeminiVoiceName, OromoTonePresetId } from '../types/studio';

export type ReaderLanguageChoice = 'om' | 'en' | 'am';

export interface ReaderLanguageOption {
  order: 1 | 2 | 3;
  id: ReaderLanguageChoice;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  defaultWord: string;
  engineLabel: string;
  inspectorTitle: string;
}

export const READER_LANGUAGE_CHOICES: ReaderLanguageOption[] = [
  {
    order: 1,
    id: 'om',
    label: 'Afaan Oromoo',
    nativeLabel: 'Afaan Oromoo · Qubee Addaa',
    shortLabel: 'Afaan Oromoo',
    defaultWord: 'dhugaa',
    engineLabel: 'Sagalee Gemini Afaan Oromoo',
    inspectorTitle: 'Xiinxala Jechoota Qubee',
  },
  {
    order: 2,
    id: 'en',
    label: 'English',
    nativeLabel: 'English · Storytelling',
    shortLabel: 'English',
    defaultWord: 'luminous',
    engineLabel: 'Gemini Neural English',
    inspectorTitle: 'English Word Inspector',
  },
  {
    order: 3,
    id: 'am',
    label: 'Amharic',
    nativeLabel: 'አማርኛ · Ethiopic Fidel',
    shortLabel: 'Amharic',
    defaultWord: 'ኢትዮጵያ',
    engineLabel: 'Gemini Neural Amharic',
    inspectorTitle: 'Fidel Word Inspector',
  },
];

export const READER_LANGUAGE_BY_ID: Record<ReaderLanguageChoice, ReaderLanguageOption> = {
  om: READER_LANGUAGE_CHOICES[0],
  en: READER_LANGUAGE_CHOICES[1],
  am: READER_LANGUAGE_CHOICES[2],
};

/**
 * Best default flagship narrator voice for Afaan Oromoo (Qubee).
 * Charon + gemini-3.8-flash-tts Voice Design produces the deepest, warmest,
 * most authentic Ethiopian Oromo oral-storyteller grounding.
 */
export const DEFAULT_OROMO_READER_VOICE: GeminiVoiceName = 'Charon';

export const DEFAULT_OROMO_TONE_PRESET: OromoTonePresetId = 'native-storyteller';

export const OROMO_READER_VOICES: Array<{
  id: GeminiVoiceName;
  label: string;
  shortLabel: string;
  role: string;
  isDefault?: boolean;
}> = [
  {
    id: 'Charon',
    label: 'Charon — Best Native Storyteller (Default)',
    shortLabel: 'Charon (Storyteller Default)',
    role: 'Deep highland narrator · rich articulation & oral warmth',
    isDefault: true,
  },
  {
    id: 'Kore',
    label: 'Kore — Warm Literary Female',
    shortLabel: 'Kore (Warm Literary)',
    role: 'Poised, expressive literary female narrator',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir — Dramatic Oral Epic',
    shortLabel: 'Fenrir (Oral Epic)',
    role: 'Resonant dramatic storytelling & historical epics',
  },
  {
    id: 'Puck',
    label: 'Puck — Crisp Broadcast Reader',
    shortLabel: 'Puck (Crisp Broadcast)',
    role: 'Clear contemporary broadcast journalism & study reader',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr — Calm Lyric & Poetic',
    shortLabel: 'Zephyr (Gentle Poetic)',
    role: 'Gentle unhurried poetic and reflective reading voice',
  },
];

export const OROMO_TONE_PRESETS: Record<
  OromoTonePresetId,
  {
    id: OromoTonePresetId;
    label: string;
    shortLabel: string;
    prompt: string;
    englishPrompt: string;
    amharicPrompt: string;
  }
> = {
  'native-storyteller': {
    id: 'native-storyteller',
    label: 'Native Storyteller (Natural Warm · Default)',
    shortLabel: 'Native Storyteller',
    prompt:
      'Authentic native Ethiopian Afaan Oromoo speaker delivering warm, unhurried highland oral-storyteller cadence (Oduu-Durii)',
    englishPrompt:
      'Expressive literary English audiobook narrator with warm, vivid pacing and natural emotional clarity',
    amharicPrompt:
      'Authentic native Ethiopian Amharic (አማርኛ) storyteller speaking with warm highland literary cadence and poised narrative flow',
  },
  'native-broadcast': {
    id: 'native-broadcast',
    label: 'Native Broadcast (Crisp / News)',
    shortLabel: 'Native Broadcast',
    prompt:
      'Authentic native Ethiopian Afaan Oromoo broadcast anchor speaking crisp, authoritative, balanced journalistic Qubee prose',
    englishPrompt:
      'Crisp, authoritative English broadcast reader with balanced editorial pacing and clean diction',
    amharicPrompt:
      'Authentic native Ethiopian Amharic (አማርኛ) broadcast anchor speaking crisp, authoritative, clear Fidel prose',
  },
  'native-poetic': {
    id: 'native-poetic',
    label: 'Native Poetic (Lyric)',
    shortLabel: 'Native Poetic',
    prompt:
      'Authentic native Ethiopian Afaan Oromoo literary poet reading with lyrical warmth, measured phrase breathing, and resonant melody',
    englishPrompt:
      'Lyrical English poet reading with measured phrase breathing, imagery resonance, and soft musical cadence',
    amharicPrompt:
      'Authentic native Ethiopian Amharic (አማርኛ) Qene/literary poet reading with lyrical warmth, measured phrasing, and resonant melody',
  },
  'native-elder': {
    id: 'native-elder',
    label: 'Native Elder (Wise & Calm)',
    shortLabel: 'Native Elder',
    prompt:
      'Authentic native Ethiopian Afaan Oromoo elder speaking slowly with dignified warmth, proverb weight, and calm ancestral cadence',
    englishPrompt:
      'Wise, unhurried elder narrator speaking with dignified warmth, proverb gravity, and calm storytelling presence',
    amharicPrompt:
      'Authentic native Ethiopian Amharic (አማርኛ) elder speaking deliberately with dignified warmth, proverb weight, and ancestral wisdom',
  },
};

export const OROMO_PHONOLOGY_DIRECTIVE =
  "Pure native Ethiopian Afaan Oromoo pronunciation with zero English or foreign accent: clearly contrast short vs doubled long vowels (a/aa, e/ee, i/ii, o/oo, u/uu), crisp retroflex implosive 'dh', true ejective 'q', 'x', 'ph', 'c', alveopalatal 'ch' and 'ny', natural geminated consonants (tt, dd, ll, mm, nn, rr), and light glottal stop (') separation. CRITICAL VERBATIM RULE: Read ONLY the exact Afaan Oromoo (Qubee) text word-for-word as written. NEVER translate, paraphrase, gloss, explain, or switch into English, Amharic, or any other language.";

export const AMHARIC_PHONOLOGY_DIRECTIVE =
  'Pure native Ethiopian Amharic (አማርኛ) Fidel pronunciation with zero foreign accent: crisp ejective consonants (ጠ, ጨ, ጰ, ጸ, ቀ), clear natural consonant gemination, authentic 6th-order (ሳድስ) schwa balance, and natural Addis Ababa literary cadence.';

export function buildNativeOromoSpeechStyle(
  tonePreset?: OromoTonePresetId,
  customOrPersonaCue?: string,
  isWordPronunciation = false
): string {
  const preset =
    OROMO_TONE_PRESETS[tonePreset ?? DEFAULT_OROMO_TONE_PRESET] ??
    OROMO_TONE_PRESETS['native-storyteller'];

  if (isWordPronunciation) {
    return `Authentic native Ethiopian Afaan Oromoo speaker pronouncing single Qubee words clearly verbatim without translating. ${OROMO_PHONOLOGY_DIRECTIVE}`;
  }

  const cue = customOrPersonaCue?.trim();
  if (cue) {
    return `${preset.prompt}. ${cue}. ${OROMO_PHONOLOGY_DIRECTIVE}`;
  }

  return `${preset.prompt}. ${OROMO_PHONOLOGY_DIRECTIVE}`;
}

export function buildNativeAmharicSpeechStyle(
  tonePreset?: OromoTonePresetId,
  customOrPersonaCue?: string,
  isWordPronunciation = false
): string {
  const preset =
    OROMO_TONE_PRESETS[tonePreset ?? DEFAULT_OROMO_TONE_PRESET] ??
    OROMO_TONE_PRESETS['native-storyteller'];

  if (isWordPronunciation) {
    return `Authentic native Ethiopian Amharic (አማርኛ) speaker pronouncing individual Fidel words clearly and naturally at study pace. ${AMHARIC_PHONOLOGY_DIRECTIVE}`;
  }

  const cue = customOrPersonaCue?.trim();
  if (cue) {
    return `${preset.amharicPrompt}. ${cue}. ${AMHARIC_PHONOLOGY_DIRECTIVE}`;
  }

  return `${preset.amharicPrompt}. ${AMHARIC_PHONOLOGY_DIRECTIVE}`;
}

export function buildEnglishReaderSpeechStyle(
  tonePreset?: OromoTonePresetId,
  customOrPersonaCue?: string,
  isWordPronunciation = false
): string {
  const preset =
    OROMO_TONE_PRESETS[tonePreset ?? DEFAULT_OROMO_TONE_PRESET] ??
    OROMO_TONE_PRESETS['native-storyteller'];

  if (isWordPronunciation) {
    return 'Clear, articulate native English speaker pronouncing an individual vocabulary word calmly at study pace.';
  }

  const cue = customOrPersonaCue?.trim();
  if (cue) {
    return `${preset.englishPrompt}. ${cue}. Language: English.`;
  }

  return `${preset.englishPrompt}. Language: English.`;
}

export function buildReaderSpeechStyle(
  language: ReaderLanguageChoice,
  tonePreset?: OromoTonePresetId,
  customOrPersonaCue?: string,
  isWordPronunciation = false
): string {
  if (language === 'am') {
    return buildNativeAmharicSpeechStyle(tonePreset, customOrPersonaCue, isWordPronunciation);
  }
  if (language === 'en') {
    return buildEnglishReaderSpeechStyle(tonePreset, customOrPersonaCue, isWordPronunciation);
  }
  return buildNativeOromoSpeechStyle(tonePreset, customOrPersonaCue, isWordPronunciation);
}

