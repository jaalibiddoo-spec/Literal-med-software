import type { GeminiVoiceName, SupportedLanguage } from '../types/studio';
import {
  AMHARIC_PHONOLOGY_DIRECTIVE,
  OROMO_PHONOLOGY_DIRECTIVE,
} from './oromoReaderProfile';

export interface NativeSpeakerProfile {
  id: string;
  name: string;
  language: SupportedLanguage;
  regionDialect: string;
  gender: 'male' | 'female';
  ageGroup: 'young' | 'adult' | 'elder';
  voiceName: GeminiVoiceName;
  stylePrompt: string;
  sampleText: string;
  isCustom?: boolean;
}

const CUSTOM_SPEAKERS_KEY = 'qubee_fidel_custom_native_speakers_v1';

export const BUILTIN_NATIVE_SPEAKERS: NativeSpeakerProfile[] = [
  // Afaan Oromoo (Qubee) Native Speakers
  {
    id: 'om-boonaa',
    name: 'Boonaa',
    language: 'om',
    regionDialect: 'Wallaga · Highland Storyteller',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Ethiopian Afaan Oromoo male storyteller from Wallaga highlands, deep resonant voice, warm Oduu-Durii cadence, crystal-clear Qubee articulation',
    sampleText:
      'Baga nagaan dhuftan. Seenaan kun dhugaa, jaalalaa fi beekumsa gadi fagoo Afaan Oromootiin isiniif dhiyaata.',
  },
  {
    id: 'om-caaltuu',
    name: 'Caaltuu',
    language: 'om',
    regionDialect: 'Shawa · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Ethiopian Afaan Oromoo female literary narrator from Shawa, poised warm voice, expressive emotional clarity, natural vowel-length rhythm',
    sampleText:
      'Barii ganamaa yeroo aduun gaara irratti baatu, abdiin haaraan sammuu namaa keessatti ni dhalata.',
  },
  {
    id: 'om-jaalalaa',
    name: 'Jaalalaa',
    language: 'om',
    regionDialect: 'Borana · Abbaa Gadaa Elder',
    gender: 'male',
    ageGroup: 'elder',
    voiceName: 'Fenrir',
    stylePrompt:
      'Authentic native Ethiopian Afaan Oromoo elder from Borana, slow dignified ancestral gravity, proverb wisdom, calm steady highland pacing',
    sampleText:
      'Muka Odaa jalatti dhugaan hin dhokatu; obsi fi hayyumni karaa nagaa nu agarsiisu.',
  },
  {
    id: 'om-leensaa',
    name: 'Leensaa',
    language: 'om',
    regionDialect: 'Arsi · Broadcast Anchor',
    gender: 'female',
    ageGroup: 'young',
    voiceName: 'Puck',
    stylePrompt:
      'Authentic native Ethiopian Afaan Oromoo broadcast anchor with crisp clear diction, energetic journalistic pacing, and balanced radio cadence',
    sampleText:
      'Oduu fi qophii har’aa keessatti yaada haarawaa fi seenaa ajaa’ibsiisaa waliin ilaalla.',
  },
  {
    id: 'om-dirribaa',
    name: 'Dirribaa',
    language: 'om',
    regionDialect: 'Jimma · Lyric Poet',
    gender: 'male',
    ageGroup: 'young',
    voiceName: 'Zephyr',
    stylePrompt:
      'Authentic native Ethiopian Afaan Oromoo poet from Jimma, gentle lyrical voice, tender emotional melody, soft breath phrasing',
    sampleText:
      'Fooliin buna barii fi sagaleen roobaa yoomiyyuu seenaa jaalalaa keenya nu yaadachiisu.',
  },

  // Amharic (አማርኛ) Native Speakers
  {
    id: 'am-dawit',
    name: 'Dawit',
    language: 'am',
    regionDialect: 'Addis Ababa · Storyteller',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Ethiopian Amharic male storyteller from Addis Ababa, warm literary baritone, poised dramatic pacing',
    sampleText: 'እንኳን በደህና መጡ። ይህ ታሪክ በንጹህ የአማርኛ ድምፅ እና በጥልቅ ስሜት ይቀርባል።',
  },
  {
    id: 'am-selam',
    name: 'Selam',
    language: 'am',
    regionDialect: 'Addis Ababa · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Ethiopian Amharic female literary narrator, warm articulate timbre, graceful poetic expression',
    sampleText: 'መልካም ቃል ልብን ያበራል፤ እውነተኛ ታሪክም ትውልድን ያገናኛል።',
  },
  {
    id: 'am-bekele',
    name: 'Abba Bekele',
    language: 'am',
    regionDialect: 'Highland · Elder Wisdom',
    gender: 'male',
    ageGroup: 'elder',
    voiceName: 'Fenrir',
    stylePrompt:
      'Authentic native Ethiopian Amharic elder speaking slowly with proverb gravity, calm dignified warmth, and ancestral wisdom',
    sampleText: 'ትዕግሥት እና ጥበብ የሕይወትን ረጅም ጉዞ በሰላም እንድንጓዝ ይመሩናል።',
  },

  // Tigrigna (ትግርኛ)
  {
    id: 'ti-yohannes',
    name: 'Yohannes',
    language: 'ti',
    regionDialect: 'Highland · Narrator',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Tigrigna male storyteller, crisp pharyngeal articulation, dignified highland narrative pace',
    sampleText: 'እንቋዕ ብደሓን መጻእኩም። እዚ ዛንታ ብንጹህ ትግርኛ ይቀርብ ኣሎ።',
  },
  {
    id: 'ti-rahel',
    name: 'Rahel',
    language: 'ti',
    regionDialect: 'Literary · Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Tigrigna female literary reader, warm clear tone, poised natural phrasing',
    sampleText: 'ጽቡቕ ቃል ልቢ የብርህ፣ ታሪኽ ድማ ወለዶታት የራኽብ።',
  },

  // Sidaamu Afoo
  {
    id: 'sid-tadesse',
    name: 'Tadesse',
    language: 'sid',
    regionDialect: 'Sidama · Storyteller',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Sidaamu Afoo male narrator with warm highland oral storytelling cadence and clear vowel length',
    sampleText: 'Keerunni dagginoonni. Konni maxaafira halaalu xawunni kullanni.',
  },
  {
    id: 'sid-aster',
    name: 'Aster',
    language: 'sid',
    regionDialect: 'Sidama · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Sidaamu Afoo female narrator with warm clear tone and graceful literary pacing',
    sampleText: 'Danchu qaali wodana xawisanno; egenno danna agartanno.',
  },

  // Wolayttatto
  {
    id: 'wal-abraham',
    name: 'Abraham',
    language: 'wal',
    regionDialect: 'Wolaytta · Storyteller',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Wolayttatto male narrator with warm resonant tone and natural Omotic cadence',
    sampleText: 'Saro yiideta. Ha taarikee tumaanne eratettaa qonccissees.',
  },
  {
    id: 'wal-martha',
    name: 'Martha',
    language: 'wal',
    regionDialect: 'Wolaytta · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Wolayttatto female reader, poised clear diction, warm storytelling rhythm',
    sampleText: 'Lo’’o qaalay wozanaa poyyees; eratettay wodaayssaa naagees.',
  },

  // Qafaraf (Afar)
  {
    id: 'aa-ibrahim',
    name: 'Ibrahim',
    language: 'aa',
    regionDialect: 'Afar · Storyteller',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Authentic native Qafaraf (Afar) male narrator with resonant warm timbre and crisp pharyngeal articulation',
    sampleText: 'Maqaanin tinnikiteeni. Ta xaagi numma kee ixxiga baahe.',
  },
  {
    id: 'aa-amina',
    name: 'Amina',
    language: 'aa',
    regionDialect: 'Afar · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Authentic native Qafaraf (Afar) female narrator, clear expressive diction, poised rhythmic pace',
    sampleText: 'Meqe yaabi sorkocobaxa ifisa; ixxiga ummatta dacrissa.',
  },

  // English
  {
    id: 'en-prestige',
    name: 'Marcus',
    language: 'en',
    regionDialect: 'Cinema · Warm Baritone',
    gender: 'male',
    ageGroup: 'adult',
    voiceName: 'Charon',
    stylePrompt:
      'Prestige cinema and documentary English narrator with warm resonant depth, natural pacing, and emotional restraint',
    sampleText:
      'Every enduring story begins in silence, waiting for a voice brave enough to carry it forward.',
  },
  {
    id: 'en-literary',
    name: 'Elena',
    language: 'en',
    regionDialect: 'Audiobook · Literary Female',
    gender: 'female',
    ageGroup: 'adult',
    voiceName: 'Kore',
    stylePrompt:
      'Expressive literary English audiobook narrator with poise, clarity, and warm dramatic nuance',
    sampleText:
      'Beneath the golden ridges of the highlands, memory lingers in every spoken word.',
  },
];

export function loadCustomNativeSpeakers(): NativeSpeakerProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SPEAKERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NativeSpeakerProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomNativeSpeaker(
  speaker: Omit<NativeSpeakerProfile, 'id' | 'isCustom'>
): NativeSpeakerProfile {
  const existing = loadCustomNativeSpeakers();
  const created: NativeSpeakerProfile = {
    ...speaker,
    id: `custom_${speaker.language}_${Date.now().toString(36)}`,
    isCustom: true,
  };
  const next = [created, ...existing].slice(0, 40);
  try {
    localStorage.setItem(CUSTOM_SPEAKERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota error
  }
  return created;
}

export function deleteCustomNativeSpeaker(id: string): void {
  const next = loadCustomNativeSpeakers().filter((s) => s.id !== id);
  try {
    localStorage.setItem(CUSTOM_SPEAKERS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function getAllNativeSpeakers(): NativeSpeakerProfile[] {
  return [...loadCustomNativeSpeakers(), ...BUILTIN_NATIVE_SPEAKERS];
}

export function getNativeSpeakersForLanguage(lang: SupportedLanguage): NativeSpeakerProfile[] {
  const all = getAllNativeSpeakers();
  const matching = all.filter((s) => s.language === lang);
  return matching.length > 0 ? matching : all.filter((s) => s.language === 'om');
}

export function getDefaultNativeSpeaker(lang: SupportedLanguage): NativeSpeakerProfile {
  return getNativeSpeakersForLanguage(lang)[0] ?? BUILTIN_NATIVE_SPEAKERS[0];
}

export function buildNativeSpeakerSpeechStyle(
  speaker: NativeSpeakerProfile,
  extraCue?: string
): string {
  const cue = extraCue?.trim() ? `${speaker.stylePrompt}. ${extraCue.trim()}` : speaker.stylePrompt;
  switch (speaker.language) {
    case 'om':
      return `${cue}. ${OROMO_PHONOLOGY_DIRECTIVE}`;
    case 'am':
      return `${cue}. ${AMHARIC_PHONOLOGY_DIRECTIVE} CRITICAL VERBATIM RULE: Read ONLY the exact input Amharic text verbatim without translating.`;
    case 'ti':
      return `${cue}. Pure native Tigrigna pronunciation with zero foreign accent: crisp pharyngeal consonants (ሐ, ዓ), sharp ejectives (ጠ, ጨ, ጰ, ጸ, ቀ), clear consonant gemination. CRITICAL VERBATIM RULE: Read ONLY the exact input Tigrigna text verbatim without translating.`;
    case 'sid':
      return `${cue}. Pure native Sidaamu Afoo pronunciation with zero foreign accent: clear short vs long vowels, crisp implosive dh, ejectives q/x/ph/c, and natural consonant gemination. CRITICAL VERBATIM RULE: Read ONLY the exact input Sidaamu Afoo text verbatim without translating.`;
    case 'wal':
      return `${cue}. Pure native Wolayttatto pronunciation with zero foreign accent: accurate vowel length contrast, crisp ejectives and glottal stops, and warm natural Omotic rhythm. CRITICAL VERBATIM RULE: Read ONLY the exact input Wolayttatto text verbatim without translating.`;
    case 'aa':
      return `${cue}. Pure native Qafaraf (Afar) pronunciation with zero foreign accent: clear pharyngeal c and q, accurate short vs long vowel contrast, and natural tapped r. CRITICAL VERBATIM RULE: Read ONLY the exact input Afar text verbatim without translating.`;
    default:
      return `${cue}. Language: English.`;
  }
}

let activePreviewAudio: HTMLAudioElement | null = null;
let activePreviewUrl: string | null = null;

export function stopNativeSpeakerPreview(): void {
  if (activePreviewAudio) {
    activePreviewAudio.pause();
    activePreviewAudio = null;
  }
  if (activePreviewUrl) {
    URL.revokeObjectURL(activePreviewUrl);
    activePreviewUrl = null;
  }
}

export async function previewNativeSpeakerSample(
  speaker: NativeSpeakerProfile,
  customSampleText?: string
): Promise<void> {
  stopNativeSpeakerPreview();
  const sample = (customSampleText?.trim() || speaker.sampleText || '').slice(0, 260);
  if (!sample) throw new Error('Sample text is required to audition this native speaker.');

  const res = await fetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: sample,
      voiceName: speaker.voiceName,
      style: buildNativeSpeakerSpeechStyle(speaker),
      useVoiceDesign: true,
      language: speaker.language,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody && typeof errBody === 'object' && 'error' in errBody
        ? String(errBody.error)
        : `Voice preview failed (${res.status})`
    );
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  activePreviewUrl = url;
  const audio = new Audio(url);
  activePreviewAudio = audio;
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      stopNativeSpeakerPreview();
      resolve();
    };
    audio.onerror = () => {
      stopNativeSpeakerPreview();
      reject(new Error('Could not play native speaker preview audio.'));
    };
    audio.play().catch((playErr) => {
      stopNativeSpeakerPreview();
      reject(playErr);
    });
  });
}
