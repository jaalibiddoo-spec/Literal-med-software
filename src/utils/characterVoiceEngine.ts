import type {
  CharacterAgeGroup,
  CharacterGender,
  CharacterVoiceProfile,
  GeminiVoiceName,
  OromoTonePresetId,
  SegmentItem,
  SupportedLanguage,
} from '../types/studio';
import { LANGUAGE_LABELS } from './languageEngine';
import {
  buildEnglishReaderSpeechStyle,
  buildNativeAmharicSpeechStyle,
  buildNativeOromoSpeechStyle,
  DEFAULT_OROMO_READER_VOICE,
} from './oromoReaderProfile';

export interface VoiceTurn {
  id: string;
  speakerName: string;
  isNarrator: boolean;
  gender: CharacterGender;
  ageGroup: CharacterAgeGroup;
  voiceName: GeminiVoiceName;
  voiceStyle: string;
  pitchHz: number;
  formantScale: number;
  browserPitch: number;
  browserRate: number;
  text: string;
  language: SupportedLanguage;
}

export interface PersonaAcousticSpec {
  voiceName: GeminiVoiceName;
  voiceStyle: string;
  pitchHz: number;
  formantScale: number;
  browserPitch: number;
  browserRate: number;
}

const MALE_VOICES: GeminiVoiceName[] = ['Puck', 'Fenrir', 'Charon'];
const FEMALE_VOICES: GeminiVoiceName[] = ['Zephyr', 'Kore'];

const KNOWN_FEMALE_NAMES = new Set([
  'caaltuu', 'chaltu', 'bontuu', 'bontu', 'lensa', 'leensaa', 'ayyaantuu', 'ayantu',
  'toltuu', 'toltu', 'sifan', 'siifan', 'biftuu', 'biiftuu', 'meti', 'meetii',
  'daraartuu', 'derartu', 'kuulanii', 'kulani', 'margee', 'hawi', 'hawwii',
  'simbo', 'simboo', 'ebise', 'ebisee', 'obsee', 'obsii', 'gaddisee',
  'sara', 'sarah', 'hana', 'hannah', 'mary', 'meron', 'tigist', 'selam',
  'bethlehem', 'rahel', 'aster', 'hirut', 'abeba', 'mekdes', 'emily', 'anna',
  'sophia', 'claire', 'elena', 'aisha', 'fatima', 'halima', 'amina',
  'ሳራ', 'ሃና', 'ሀና', 'ሜሮን', 'ትግስት', 'ሰላም', 'ራሄል', 'አበባ', 'መቅደስ', 'አስቴር',
]);

const KNOWN_MALE_NAMES = new Set([
  'gadaa', 'gada', 'tolaa', 'tola', 'bilisaa', 'bilisa', 'bultii', 'bulti',
  'kumaa', 'kuma', 'boonaa', 'bona', 'abdiisaa', 'abdisa', 'caalaa', 'chala',
  'roobaa', 'roba', 'dhugaa', 'galataa', 'gamachuu', 'gammachuu', 'qabataa',
  'hirphaa', 'birraa', 'waaqoo', 'wako', 'barisoo', 'leencoo', 'lencho',
  'dawit', 'david', 'abebe', 'kebede', 'bekele', 'samuel', 'daniel', 'michael',
  'john', 'alex', 'omar', 'ibrahim', 'ahmed', 'tariku', 'tesfaye', 'girum',
  'ዳዊት', 'አበበ', 'ከበደ', 'በቀለ', 'ሳሙኤል', 'ዳንኤል', 'ተስፋዬ', 'ታሪኩ', 'ግሩም',
]);

const MALE_SPEECH_VERBS_RE =
  /\b(jedhe|jedheen|gaafate|deebise|dubbate|iyye|kolfee|kolfe|haasa'e|seene|waame|ajaje|gorse|said\s+he|he\s+said|he\s+asked|he\s+replied|he\s+whispered|he\s+shouted)\b|(?:አለ|ጠየቀ|መለሰ|ተናገረ|ጮኸ|ሳቀ)(?=$|[\s።፣!?.])/i;

const FEMALE_SPEECH_VERBS_RE =
  /\b(jette|jetteen|gaafatte|deebiste|dubbatte|iyyite|kolfiti|kolfite|haasofte|seente|waamte|ajajje|gorsite|said\s+she|she\s+said|she\s+asked|she\s+replied|she\s+whispered|she\s+shouted)\b|(?:አለች|ጠየቀች|መለሰች|ተናገረች|ጮኸች|ሳቀች)(?=$|[\s።፣!?.])/i;

const CHILD_CLUE_RE =
  /\b(mucaa\w*|daa'im\w*|ijoollee\w*|mucaayyoo|mucaicha|xiqoo\w*|xiqqaa\w*|xiqqoo\w*|xiqnoo\w*|xiqqayyoo|ilma\s+xiqq|intala\s+xiqq|gurbaa\s+xiqq|durba\s+xiqq|child|kid|toddler|little\s+boy|little\s+girl|young\s+boy|young\s+girl|schoolboy|schoolgirl|boy\b|girl\b)\b|(?:ልጅ|ህጻን|ሕፃን|ታናሽ|ትንሹ|ትንሿ|ብላቴና)/i;

const ELDER_CLUE_RE =
  /\b(jaarsa\w*|jaarsi\w*|jaarsich\w*|jaartii\w*|jaartitti\w*|maanguddoo\w*|manguddoo\w*|akaakayyuu\w*|akkoo\w*|abaabayyuu\w*|aayyoo\w*|dulloom\w*|old\s+man|old\s+woman|elder\w*|grandpa\w*|grandfather|grandma\w*|grandmother|aged|sage|ancient)\b|(?:ሽማግሌ|አዛውንት|አያት|አባባ|እማማ|አሮጊት|አረጋዊ)/i;

const YOUNG_CLUE_RE =
  /\b(dargaggoo\w*|dargaggeess\w*|dargaggeett\w*|shamarree\w*|shamarran\w*|barataa\w*|barattuu\w*|gurbaa\w*|durba\w*|young\s+man|young\s+woman|young\s+adult|youth|teen\w*|student|young)\b|(?:ወጣት|ጎረምሳ|ኮረዳ|ተማሪ)/i;

const MALE_CLUE_RE =
  /\b(dhiira\w*|dhiirri|abbaa\w*|obboleess\w*|ilma\w*|ilmi|gurbaa\w*|jaarsa\w*|jaarsi|akaakayyuu\w*|abaabayyuu\w*|dargaggeess\w*|barataa\w*|obbo|mootii\w*|qoteebulaa|ogeessa\b|man\b|men\b|boy\b|father|dad|brother|uncle|grandfather|grandpa|husband|son\b|mr\.?|sir|king|he\b|him\b|his\b)\b|(?:ወንድ|አባት|ወንድም|ልጁ|ሽማግሌው|አቶ|ንጉሥ|እሱ)/i;

const FEMALE_CLUE_RE =
  /\b(dhalaa\w*|dubartii\w*|dubartiin|haadha\w*|haati|haadhaaf|obboleett\w*|intala\w*|intalli|durba\w*|shamarree\w*|jaartii\w*|akkoo\w*|aayyoo\w*|dargaggeett\w*|barattuu\w*|aadde|giiftii\w*|niitii\w*|woman\b|women\b|girl\b|mother|mom|mama|sister|aunt|grandmother|grandma|wife|daughter|mrs\.?|ms\.?|queen|lady|she\b|her\b|hers\b)\b|(?:ሴት|እናት|እህት|ትንሿ|አሮጊት|ወይዘሮ|ንግሥት|እሷ)/i;

export function normalizeCharacterKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['’".,:;!?()[\]]/g, '')
    .replace(/\s+/g, ' ');
}

function stripOromoCaseSuffix(key: string): string {
  if (key.length <= 3) return key;
  if (key.endsWith('ni') && key.length > 4) return key.slice(0, -2);
  if (key.endsWith('n') && key.length > 3) return key.slice(0, -1);
  if (key.endsWith('i') && key.length > 4) return key.slice(0, -1);
  return key;
}

export function formatCharacterBadge(
  gender: CharacterGender,
  ageGroup: CharacterAgeGroup
): string {
  const ageLabel =
    ageGroup === 'child'
      ? 'Child'
      : ageGroup === 'young'
        ? 'Young'
        : ageGroup === 'elder'
          ? 'Elder'
          : 'Adult';
  const genderLabel =
    gender === 'male'
      ? 'Male · Dhiira'
      : gender === 'female'
        ? 'Female · Dhalaa'
        : 'Narrator';
  return gender === 'neutral' ? 'Narrator' : `${ageLabel} · ${genderLabel}`;
}

export function assignVoiceForPersona(
  gender: CharacterGender,
  ageGroup: CharacterAgeGroup,
  indexOffset = 0,
  narratorVoice: GeminiVoiceName = DEFAULT_OROMO_READER_VOICE
): PersonaAcousticSpec {
  if (gender === 'neutral') {
    return {
      voiceName: narratorVoice,
      voiceStyle: 'Warm, expressive storyteller and clear narrator',
      pitchHz: narratorVoice === 'Puck' || narratorVoice === 'Charon' || narratorVoice === 'Fenrir' ? 120 : 185,
      formantScale: 1.0,
      browserPitch: 1.0,
      browserRate: 1.0,
    };
  }

  let voiceName: GeminiVoiceName;
  if (gender === 'male') {
    if (ageGroup === 'child') {
      voiceName = 'Puck';
    } else if (ageGroup === 'young') {
      voiceName = indexOffset % 2 === 0 ? 'Puck' : 'Fenrir';
    } else if (ageGroup === 'elder') {
      voiceName = 'Charon';
    } else {
      voiceName = MALE_VOICES[(indexOffset + 1) % MALE_VOICES.length];
    }
  } else {
    if (ageGroup === 'child') {
      voiceName = 'Zephyr';
    } else if (ageGroup === 'young') {
      voiceName = FEMALE_VOICES[indexOffset % FEMALE_VOICES.length];
    } else if (ageGroup === 'elder') {
      voiceName = 'Kore';
    } else {
      voiceName = indexOffset % 2 === 0 ? 'Kore' : 'Zephyr';
    }
  }

  if (gender === 'male') {
    switch (ageGroup) {
      case 'child':
        return {
          voiceName,
          voiceStyle:
            'Young boy child (age 7-10), higher-pitched bright innocent childlike male voice, energetic playful tone',
          pitchHz: 256,
          formantScale: 1.18,
          browserPitch: 1.48,
          browserRate: 1.06,
        };
      case 'young':
        return {
          voiceName,
          voiceStyle:
            'Young adult man (age 18-26), vibrant expressive youthful male voice, clear energetic articulation',
          pitchHz: 136,
          formantScale: 0.97,
          browserPitch: 1.06,
          browserRate: 1.03,
        };
      case 'elder':
        return {
          voiceName,
          voiceStyle:
            'Elderly grandfather (age 72+), deep weathered wise old man voice, measured unhurried elder cadence',
          pitchHz: 92,
          formantScale: 0.87,
          browserPitch: 0.72,
          browserRate: 0.86,
        };
      default:
        return {
          voiceName,
          voiceStyle:
            'Mature adult man (age 35-48), steady warm resonant masculine voice',
          pitchHz: 112,
          formantScale: 0.92,
          browserPitch: 0.88,
          browserRate: 0.98,
        };
    }
  }

  // Female
  switch (ageGroup) {
    case 'child':
      return {
        voiceName,
        voiceStyle:
          'Young girl child (age 7-10), light bright sweet childlike female voice, playful innocent tone',
        pitchHz: 278,
        formantScale: 1.2,
        browserPitch: 1.58,
        browserRate: 1.06,
      };
    case 'young':
      return {
        voiceName,
        voiceStyle:
          'Young adult woman (age 18-26), bright expressive lively youthful female voice',
        pitchHz: 226,
        formantScale: 1.1,
        browserPitch: 1.24,
        browserRate: 1.03,
      };
    case 'elder':
      return {
        voiceName,
        voiceStyle:
          'Elderly grandmother (age 72+), warm gentle aged old woman voice, wise unhurried storyteller cadence',
        pitchHz: 174,
        formantScale: 1.0,
        browserPitch: 0.9,
        browserRate: 0.86,
      };
    default:
      return {
        voiceName,
        voiceStyle:
          'Mature adult woman (age 35-48), poised warm clear feminine voice',
        pitchHz: 198,
        formantScale: 1.05,
        browserPitch: 1.09,
        browserRate: 0.98,
      };
  }
}

export function inferGenderAndAgeFromContext(
  contextText: string,
  speakerName = ''
): { gender: CharacterGender; ageGroup: CharacterAgeGroup } {
  const combined = `${speakerName} ${contextText}`.trim();
  const cleanName = normalizeCharacterKey(speakerName);
  const baseName = stripOromoCaseSuffix(cleanName);

  let gender: CharacterGender = 'neutral';
  const hasFemaleVerb = FEMALE_SPEECH_VERBS_RE.test(contextText);
  const hasMaleVerb = MALE_SPEECH_VERBS_RE.test(contextText);
  const hasFemaleWord = FEMALE_CLUE_RE.test(combined);
  const hasMaleWord = MALE_CLUE_RE.test(combined);

  if (hasFemaleVerb && !hasMaleVerb) {
    gender = 'female';
  } else if (hasMaleVerb && !hasFemaleVerb) {
    gender = 'male';
  } else if (hasFemaleWord && !hasMaleWord) {
    gender = 'female';
  } else if (hasMaleWord && !hasFemaleWord) {
    gender = 'male';
  } else if (KNOWN_FEMALE_NAMES.has(cleanName) || KNOWN_FEMALE_NAMES.has(baseName)) {
    gender = 'female';
  } else if (KNOWN_MALE_NAMES.has(cleanName) || KNOWN_MALE_NAMES.has(baseName)) {
    gender = 'male';
  } else if (
    /(tuu|ttii|eetti)$/i.test(baseName) ||
    (/(ee)$/i.test(baseName) && !KNOWN_MALE_NAMES.has(baseName))
  ) {
    gender = 'female';
  } else if (/(aa|oo|uu)$/i.test(baseName) && !KNOWN_FEMALE_NAMES.has(baseName)) {
    // Soft heuristic for Oromo masculine names ending in -aa / -oo (e.g., Tolaa, Gadaa, Boonaa)
    gender = 'male';
  }

  let ageGroup: CharacterAgeGroup = 'adult';
  if (CHILD_CLUE_RE.test(combined)) {
    ageGroup = 'child';
  } else if (ELDER_CLUE_RE.test(combined)) {
    ageGroup = 'elder';
  } else if (YOUNG_CLUE_RE.test(combined)) {
    ageGroup = 'young';
  }

  // Also detect numeric age clues like "8-year-old", "age 75", "waggaa 8", "waggaa 70"
  const ageMatch = combined.match(
    /(?:age\s*|waggaa\s*|umrii\s*|ዓመት\s*)(\d{1,3})|(\d{1,3})[-\s]*(?:year|years|yr)[-\s]*old/i
  );
  if (ageMatch) {
    const yrs = Number(ageMatch[1] || ageMatch[2]);
    if (Number.isFinite(yrs)) {
      if (yrs <= 13) ageGroup = 'child';
      else if (yrs <= 27) ageGroup = 'young';
      else if (yrs >= 60) ageGroup = 'elder';
      else ageGroup = 'adult';
    }
  }

  return { gender, ageGroup };
}

function findBestCharacterInCast(
  rawName: string,
  cast: CharacterVoiceProfile[]
): CharacterVoiceProfile | undefined {
  const norm = normalizeCharacterKey(rawName);
  const stripped = stripOromoCaseSuffix(norm);
  if (!norm) return undefined;

  // Exact or case-stripped match
  const exact = cast.find((c) => {
    const ck = normalizeCharacterKey(c.name);
    return ck === norm || ck === stripped || stripOromoCaseSuffix(ck) === stripped;
  });
  if (exact) return exact;

  // Multi-word partial match (e.g., "Jaarsa Tolaa" vs "Tolaa")
  return cast.find((c) => {
    const parts = normalizeCharacterKey(c.name).split(/\s+/);
    return parts.some(
      (p) => p.length >= 3 && (p === norm || p === stripped || stripOromoCaseSuffix(p) === stripped)
    );
  });
}

function cleanSpeakerLabel(raw: string): string {
  return raw
    .replace(/^(?:obbo|aadde|jaarsa|jaartii|akaakayyuu|akkoo|abbaa|haadha|mr\.?|mrs\.?|ms\.?|dr\.?|አቶ|ወይዘሮ)\s+/i, (m) => m)
    .replace(/['’".,:;!?()[\]]+$/g, '')
    .trim();
}

const NON_NAME_STOPWORDS = new Set([
  'the', 'and', 'then', 'when', 'while', 'after', 'before', 'suddenly', 'with',
  'in', 'on', 'at', 'of', 'for', 'from', 'into', 'this', 'that', 'these',
  'akkasumas', 'yeroo', 'booda', 'garuu', 'kanaaf', 'ergasii', 'immoo', 'sana',
  'chapter', 'section', 'slide', 'part', 'note', 'example',
]);

function extractAttributionAfterQuote(
  afterText: string,
  cast: CharacterVoiceProfile[]
): { speakerName: string; gender: CharacterGender; ageGroup: CharacterAgeGroup } | null {
  const snippet = afterText.slice(0, 140).trim();
  if (!snippet) return null;

  // Pattern 1: Afaan Oromoo verb + Subject (e.g. "jedhe Tolaan", "jette jaartiin", "gaafate mucaan xiqnoon")
  const omVerbFirst = snippet.match(
    /^(?:[-–—,\s]*)(jedhe|jette|jedheen|jetteen|gaafate|gaafatte|deebise|deebiste|dubbate|dubbatte|iyye|iyyite|kolfe|kolfite|haasa'e|haasofte)\s+([^\n.,!?;"”»]{2,45})/i
  );
  if (omVerbFirst) {
    const verb = omVerbFirst[1];
    const subjectPhrase = omVerbFirst[2].trim();
    const firstWord = subjectPhrase.split(/\s+/)[0] || subjectPhrase;
    const matched = findBestCharacterInCast(subjectPhrase, cast) ?? findBestCharacterInCast(firstWord, cast);
    const inferred = inferGenderAndAgeFromContext(`${verb} ${subjectPhrase}`, matched?.name ?? firstWord);
    return {
      speakerName: matched?.name ?? cleanSpeakerLabel(subjectPhrase.split(/\s+/).slice(0, 2).join(' ')),
      gender: matched?.gender && matched.gender !== 'neutral' ? matched.gender : inferred.gender,
      ageGroup: matched?.ageGroup ?? inferred.ageGroup,
    };
  }

  // Pattern 2: Subject + verb in Oromo/English/Amharic ("Tolaan jedhe", "Caaltuun jette", "Sarah said", "said the old man", "አለ ዳዊት", "አለች ሳራ")
  const verbAfter = snippet.match(
    /^(?:[-–—,\s]*)([^\n.,!?;"”»]{2,40}?)\s+(jedhe|jette|gaafate|gaafatte|deebise|deebiste|said|asked|replied|whispered|shouted|answered)\b/i
  );
  if (verbAfter) {
    const subj = verbAfter[1].trim();
    const verb = verbAfter[2];
    const matched = findBestCharacterInCast(subj, cast);
    const inferred = inferGenderAndAgeFromContext(`${subj} ${verb}`, matched?.name ?? subj);
    return {
      speakerName: matched?.name ?? cleanSpeakerLabel(subj),
      gender: matched?.gender && matched.gender !== 'neutral' ? matched.gender : inferred.gender,
      ageGroup: matched?.ageGroup ?? inferred.ageGroup,
    };
  }

  const amharicVerb = snippet.match(
    /^(?:[-–—,\s]*)(አለ|አለች|ጠየቀ|ጠየቀች|መለሰ|መለሰች|ተናገረ|ተናገረች)\s*([^\n።፣!?;"”»]{1,35})?/
  );
  if (amharicVerb) {
    const verb = amharicVerb[1];
    const subj = (amharicVerb[2] ?? '').trim();
    const matched = subj ? findBestCharacterInCast(subj, cast) : undefined;
    const inferred = inferGenderAndAgeFromContext(`${verb} ${subj}`, matched?.name ?? subj);
    return {
      speakerName: matched?.name ?? (subj ? cleanSpeakerLabel(subj.split(/\s+/).slice(0, 2).join(' ')) : inferred.gender === 'female' ? 'Dubartii' : 'Dhiira'),
      gender: matched?.gender && matched.gender !== 'neutral' ? matched.gender : inferred.gender,
      ageGroup: matched?.ageGroup ?? inferred.ageGroup,
    };
  }

  const enVerbFirst = snippet.match(
    /^(?:[-–—,\s]*)(?:said|asked|replied|whispered|murmured|shouted|answered|cried)\s+(?:the\s+)?([^\n.,!?;"”»]{2,40})/i
  );
  if (enVerbFirst) {
    const subj = enVerbFirst[1].trim();
    const matched = findBestCharacterInCast(subj, cast);
    const inferred = inferGenderAndAgeFromContext(subj, matched?.name ?? subj);
    return {
      speakerName: matched?.name ?? cleanSpeakerLabel(subj.split(/\s+/).slice(0, 2).join(' ')),
      gender: matched?.gender && matched.gender !== 'neutral' ? matched.gender : inferred.gender,
      ageGroup: matched?.ageGroup ?? inferred.ageGroup,
    };
  }

  return null;
}

function extractAttributionBeforeQuote(
  beforeText: string,
  cast: CharacterVoiceProfile[]
): { speakerName: string; gender: CharacterGender; ageGroup: CharacterAgeGroup } | null {
  const tail = beforeText.slice(-140).trim();
  if (!tail) return null;

  // Match any known cast name near the quote
  for (const ch of cast) {
    const tokens = normalizeCharacterKey(ch.name).split(/\s+/).filter((t) => t.length >= 2);
    const lowerTail = tail.toLowerCase();
    if (tokens.some((t) => lowerTail.includes(t))) {
      return {
        speakerName: ch.name,
        gender: ch.gender,
        ageGroup: ch.ageGroup,
      };
    }
  }

  // Oromo/English pre-quote verb: "Gadaan akkas jedhe:", "Old woman whispered,"
  const preMatch = tail.match(
    /([A-Z\u1200-\u137F][^\n.!?]{1,50}?)(?:[:,]\s*)$/
  );
  if (preMatch) {
    const phrase = preMatch[1].trim();
    const firstWord = phrase.split(/\s+/)[0].toLowerCase();
    if (!NON_NAME_STOPWORDS.has(firstWord)) {
      const inferred = inferGenderAndAgeFromContext(phrase, phrase);
      if (inferred.gender !== 'neutral' || inferred.ageGroup !== 'adult') {
        return {
          speakerName: cleanSpeakerLabel(phrase.split(/\s+/).slice(0, 2).join(' ')),
          gender: inferred.gender,
          ageGroup: inferred.ageGroup,
        };
      }
    }
  }

  return null;
}

export function extractCharacterCastFromTexts(
  texts: string[],
  existingCast: CharacterVoiceProfile[] = [],
  narratorVoice: GeminiVoiceName = 'Kore'
): CharacterVoiceProfile[] {
  const byKey = new Map<string, CharacterVoiceProfile>();

  const upsert = (
    name: string,
    gender: CharacterGender,
    ageGroup: CharacterAgeGroup,
    role?: string,
    explicitVoice?: GeminiVoiceName,
    explicitStyle?: string
  ) => {
    const clean = cleanSpeakerLabel(name);
    const key = stripOromoCaseSuffix(normalizeCharacterKey(clean));
    if (!key || NON_NAME_STOPWORDS.has(key) || key.length < 2) return;

    const existing = byKey.get(key);
    const resolvedGender =
      existing && existing.gender !== 'neutral'
        ? existing.gender
        : gender;
    const resolvedAge =
      existing && existing.ageGroup !== 'adult'
        ? existing.ageGroup
        : ageGroup;

    const spec = assignVoiceForPersona(
      resolvedGender,
      resolvedAge,
      byKey.size,
      narratorVoice
    );

    byKey.set(key, {
      id: existing?.id ?? `char_${key.replace(/\s+/g, '_')}`,
      name: existing?.name ?? clean,
      gender: resolvedGender,
      ageGroup: resolvedAge,
      role: existing?.role || role,
      voiceName: explicitVoice || existing?.voiceName || spec.voiceName,
      voiceStyle: explicitStyle || existing?.voiceStyle || spec.voiceStyle,
    });
  };

  for (const ch of existingCast) {
    upsert(ch.name, ch.gender, ch.ageGroup, ch.role, ch.voiceName, ch.voiceStyle);
  }

  const currentList = () => Array.from(byKey.values());

  for (const rawText of texts) {
    const text = rawText.trim();
    if (!text) continue;

    // 1. Check screenplay / script lines ("Caaltuu: ...", "Mucaa (child): ...")
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const scriptMatch = line.match(
        /^\s*\[?([A-Za-z\u1200-\u137F'’][A-Za-z\u1200-\u137F\s'’.-]{1,32}?)(?:\s*\(([^)]+)\))?\]?\s*:\s*(.+)$/
      );
      if (scriptMatch) {
        const speakerRaw = scriptMatch[1].trim();
        const parenMeta = scriptMatch[2] ?? '';
        const spokenLine = scriptMatch[3].trim();
        const word = speakerRaw.toLowerCase();
        if (!NON_NAME_STOPWORDS.has(word) && !/^(chapter|section|note|title|slide)$/i.test(word)) {
          const inferred = inferGenderAndAgeFromContext(`${parenMeta} ${spokenLine}`, speakerRaw);
          upsert(speakerRaw, inferred.gender, inferred.ageGroup, parenMeta || undefined);
        }
      }
    }

    // 2. Scan quoted dialogue attributions
    const quoteRegex = /["“«]([^"”»]{2,})["”»]/g;
    let match: RegExpExecArray | null;
    while ((match = quoteRegex.exec(text)) !== null) {
      const after = text.slice(match.index + match[0].length);
      const before = text.slice(0, match.index);
      const attr =
        extractAttributionAfterQuote(after, currentList()) ??
        extractAttributionBeforeQuote(before, currentList());
      if (attr && attr.speakerName) {
        upsert(attr.speakerName, attr.gender, attr.ageGroup);
      }
    }
  }

  return Array.from(byKey.values());
}

function formatTurnVoiceStyle(
  language: SupportedLanguage,
  personaStyle: string,
  isNarrator: boolean,
  options?: {
    oromoTonePreset?: OromoTonePresetId;
    customNarratorStyle?: string;
  }
): string {
  const langLabel = LANGUAGE_LABELS[language];
  const cue = isNarrator
    ? options?.customNarratorStyle &&
      !/Warm, expressive fiction storyteller/i.test(options.customNarratorStyle)
      ? options.customNarratorStyle
      : undefined
    : personaStyle;
  if (language === 'om') {
    return buildNativeOromoSpeechStyle(options?.oromoTonePreset, cue);
  }
  if (language === 'am') {
    return buildNativeAmharicSpeechStyle(options?.oromoTonePreset, cue);
  }
  if (language === 'en') {
    return buildEnglishReaderSpeechStyle(options?.oromoTonePreset, cue);
  }
  const base =
    isNarrator && options?.customNarratorStyle?.trim()
      ? options.customNarratorStyle.trim()
      : personaStyle;
  return `${base}. Language: ${langLabel}.`;
}

export function splitSegmentIntoVoiceTurns(
  segment: SegmentItem,
  cast: CharacterVoiceProfile[],
  narratorVoice: GeminiVoiceName = DEFAULT_OROMO_READER_VOICE,
  options?: {
    oromoTonePreset?: OromoTonePresetId;
    customNarratorStyle?: string;
  }
): VoiceTurn[] {
  const cleanText = segment.text.trim();
  if (!cleanText) return [];

  // If the segment already has an explicit speaker attached (and isn't mixed screenplay lines)
  if (segment.speakerName && !/^\s*[A-Za-z\u1200-\u137F\s'’.-]{2,30}:/m.test(cleanText)) {
    const matched = findBestCharacterInCast(segment.speakerName, cast);
    const inferred = inferGenderAndAgeFromContext(cleanText, segment.speakerName);
    const gender = segment.speakerGender ?? matched?.gender ?? inferred.gender;
    const ageGroup = segment.speakerAgeGroup ?? matched?.ageGroup ?? inferred.ageGroup;
    const spec = assignVoiceForPersona(gender, ageGroup, 0, narratorVoice);
    const isNarr = gender === 'neutral' && segment.speakerName.toLowerCase() === 'narrator';
    return [
      {
        id: `${segment.id}_t0`,
        speakerName: matched?.name ?? segment.speakerName,
        isNarrator: isNarr,
        gender,
        ageGroup,
        voiceName: matched?.voiceName ?? spec.voiceName,
        voiceStyle: formatTurnVoiceStyle(
          segment.language,
          matched?.voiceStyle ?? spec.voiceStyle,
          isNarr,
          options
        ),
        pitchHz: spec.pitchHz,
        formantScale: spec.formantScale,
        browserPitch: spec.browserPitch,
        browserRate: spec.browserRate,
        text: cleanText,
        language: segment.language,
      },
    ];
  }

  // 1. Check for screenplay / multi-line "Speaker: dialogue" format
  const rawLines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const screenplayMatches = rawLines.map((line) =>
    line.match(
      /^\[?([A-Za-z\u1200-\u137F'’][A-Za-z\u1200-\u137F\s'’.-]{1,32}?)(?:\s*\(([^)]+)\))?\]?\s*:\s*(.+)$/
    )
  );
  if (rawLines.length > 0 && screenplayMatches.some(Boolean)) {
    const turns: VoiceTurn[] = [];
    rawLines.forEach((line, idx) => {
      const m = screenplayMatches[idx];
      if (m) {
        const speakerRaw = cleanSpeakerLabel(m[1]);
        const parenMeta = m[2] ?? '';
        const spoken = m[3].trim();
        if (!spoken) return;
        const matched = findBestCharacterInCast(speakerRaw, cast);
        const inferred = inferGenderAndAgeFromContext(`${parenMeta} ${spoken}`, speakerRaw);
        const isNarr = /^(narrator|seeneessaa|ተራኪ)$/i.test(speakerRaw);
        const gender: CharacterGender = isNarr
          ? 'neutral'
          : matched?.gender && matched.gender !== 'neutral'
            ? matched.gender
            : inferred.gender;
        const ageGroup: CharacterAgeGroup = isNarr
          ? 'adult'
          : matched?.ageGroup ?? inferred.ageGroup;
        const spec = assignVoiceForPersona(gender, ageGroup, idx, narratorVoice);
        turns.push({
          id: `${segment.id}_t${idx}`,
          speakerName: matched?.name ?? speakerRaw,
          isNarrator: isNarr,
          gender,
          ageGroup,
          voiceName: matched?.voiceName ?? spec.voiceName,
          voiceStyle: formatTurnVoiceStyle(
            segment.language,
            matched?.voiceStyle ?? spec.voiceStyle,
            isNarr,
            options
          ),
          pitchHz: spec.pitchHz,
          formantScale: spec.formantScale,
          browserPitch: spec.browserPitch,
          browserRate: spec.browserRate,
          text: spoken,
          language: segment.language,
        });
      } else {
        const spec = assignVoiceForPersona('neutral', 'adult', 0, narratorVoice);
        turns.push({
          id: `${segment.id}_t${idx}`,
          speakerName: 'Narrator',
          isNarrator: true,
          gender: 'neutral',
          ageGroup: 'adult',
          voiceName: spec.voiceName,
          voiceStyle: formatTurnVoiceStyle(
            segment.language,
            spec.voiceStyle,
            true,
            options
          ),
          pitchHz: spec.pitchHz,
          formantScale: spec.formantScale,
          browserPitch: spec.browserPitch,
          browserRate: spec.browserRate,
          text: line,
          language: segment.language,
        });
      }
    });
    if (turns.length > 0) return turns;
  }

  // 2. Prose narrative with inline quoted dialogue ("..." / “...” / «...»)
  const quoteRegex = /["“«]([^"”»]{2,})["”»]/g;
  const quotes: Array<{ start: number; end: number; spoken: string }> = [];
  let qMatch: RegExpExecArray | null;
  while ((qMatch = quoteRegex.exec(cleanText)) !== null) {
    quotes.push({
      start: qMatch.index,
      end: qMatch.index + qMatch[0].length,
      spoken: qMatch[1].trim(),
    });
  }

  if (quotes.length === 0) {
    const spec = assignVoiceForPersona('neutral', 'adult', 0, narratorVoice);
    return [
      {
        id: `${segment.id}_t0`,
        speakerName: 'Narrator',
        isNarrator: true,
        gender: 'neutral',
        ageGroup: 'adult',
        voiceName: spec.voiceName,
        voiceStyle: formatTurnVoiceStyle(
          segment.language,
          spec.voiceStyle,
          true,
          options
        ),
        pitchHz: spec.pitchHz,
        formantScale: spec.formantScale,
        browserPitch: spec.browserPitch,
        browserRate: spec.browserRate,
        text: cleanText,
        language: segment.language,
      },
    ];
  }

  const turns: VoiceTurn[] = [];
  let cursor = 0;

  quotes.forEach((q, idx) => {
    const preText = cleanText.slice(cursor, q.start).trim();
    if (preText && /[a-zA-Z\u1200-\u137F0-9]/.test(preText)) {
      const narrSpec = assignVoiceForPersona('neutral', 'adult', 0, narratorVoice);
      turns.push({
        id: `${segment.id}_n${idx}`,
        speakerName: 'Narrator',
        isNarrator: true,
        gender: 'neutral',
        ageGroup: 'adult',
        voiceName: narrSpec.voiceName,
        voiceStyle: formatTurnVoiceStyle(
          segment.language,
          narrSpec.voiceStyle,
          true,
          options
        ),
        pitchHz: narrSpec.pitchHz,
        formantScale: narrSpec.formantScale,
        browserPitch: narrSpec.browserPitch,
        browserRate: narrSpec.browserRate,
        text: preText,
        language: segment.language,
      });
    }

    const afterSlice = cleanText.slice(q.end);
    const beforeSlice = cleanText.slice(0, q.start);
    const attr =
      extractAttributionAfterQuote(afterSlice, cast) ??
      extractAttributionBeforeQuote(beforeSlice, cast);

    const matched = attr ? findBestCharacterInCast(attr.speakerName, cast) : undefined;
    const fallbackInferred = inferGenderAndAgeFromContext(
      `${beforeSlice.slice(-80)} ${afterSlice.slice(0, 80)}`,
      attr?.speakerName ?? ''
    );
    const gender: CharacterGender =
      matched?.gender && matched.gender !== 'neutral'
        ? matched.gender
        : attr?.gender && attr.gender !== 'neutral'
          ? attr.gender
          : fallbackInferred.gender !== 'neutral'
            ? fallbackInferred.gender
            : idx % 2 === 0
              ? 'female'
              : 'male';

    const ageGroup: CharacterAgeGroup =
      matched?.ageGroup ?? attr?.ageGroup ?? fallbackInferred.ageGroup;
    const speakerName = matched?.name ?? attr?.speakerName ?? `Character ${idx + 1}`;
    const spec = assignVoiceForPersona(gender, ageGroup, idx, narratorVoice);

    turns.push({
      id: `${segment.id}_q${idx}`,
      speakerName,
      isNarrator: false,
      gender,
      ageGroup,
      voiceName: matched?.voiceName ?? spec.voiceName,
      voiceStyle: formatTurnVoiceStyle(
        segment.language,
        matched?.voiceStyle ?? spec.voiceStyle,
        false,
        options
      ),
      pitchHz: spec.pitchHz,
      formantScale: spec.formantScale,
      browserPitch: spec.browserPitch,
      browserRate: spec.browserRate,
      text: q.spoken,
      language: segment.language,
    });

    cursor = q.end;
  });

  const tailText = cleanText.slice(cursor).trim();
  if (tailText && /[a-zA-Z\u1200-\u137F0-9]{2,}/.test(tailText)) {
    const narrSpec = assignVoiceForPersona('neutral', 'adult', 0, narratorVoice);
    turns.push({
      id: `${segment.id}_ntail`,
      speakerName: 'Narrator',
      isNarrator: true,
      gender: 'neutral',
      ageGroup: 'adult',
      voiceName: narrSpec.voiceName,
      voiceStyle: formatTurnVoiceStyle(
        segment.language,
        narrSpec.voiceStyle,
        true,
        options
      ),
      pitchHz: narrSpec.pitchHz,
      formantScale: narrSpec.formantScale,
      browserPitch: narrSpec.browserPitch,
      browserRate: narrSpec.browserRate,
      text: tailText,
      language: segment.language,
    });
  }

  return turns;
}

export function pickOsVoiceForTurn(
  turn: VoiceTurn,
  voices: SpeechSynthesisVoice[],
  lang: SupportedLanguage,
  preferredVoiceUri?: string
): { voice: SpeechSynthesisVoice | null; usePhoneticFallback: boolean } {
  const langPrefix = lang;
  const nativePool = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const vowelPurePool =
    lang === 'om' || lang === 'sid' || lang === 'wal' || lang === 'aa'
      ? voices.filter((v) => /^(sw|id|ms|it|es|pt|fi)\b/i.test(v.lang))
      : [];
  const enPool = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool =
    nativePool.length > 0
      ? nativePool
      : vowelPurePool.length > 0
        ? vowelPurePool
        : enPool.length > 0
          ? enPool
          : voices;

  const isVirtualBuiltin =
    preferredVoiceUri === 'builtin-om-neural-os' ||
    preferredVoiceUri === 'builtin-om-formant-os';

  if (turn.isNarrator || turn.gender === 'neutral' || pool.length <= 1) {
    if (preferredVoiceUri && !isVirtualBuiltin) {
      const exact = voices.find(
        (v) => `${v.voiceURI}::${v.name}::${v.lang}` === preferredVoiceUri || v.voiceURI === preferredVoiceUri
      );
      if (exact) {
        return {
          voice: exact,
          usePhoneticFallback: !exact.lang.toLowerCase().startsWith(langPrefix) && lang !== 'en',
        };
      }
    }
    const chosen = pool[0] ?? null;
    return {
      voice: chosen,
      usePhoneticFallback: chosen ? !chosen.lang.toLowerCase().startsWith(langPrefix) && lang !== 'en' : lang !== 'en',
    };
  }

  const femaleVoiceHint = /(female|woman|girl|zira|samantha|victoria|karen|serena|susan|hazel|linda|kate|fiona|tessa|veena|moira|aria|jenny|sonia|natasha|google uk english female|kore|zephyr)/i;
  const maleVoiceHint = /(male|man|boy|david|daniel|mark|george|alex|fred|oliver|arthur|thomas|ryan|guy|chris|eric|liam|google uk english male|charon|fenrir|puck)/i;

  const matchedByGender = pool.find((v) => {
    const label = `${v.name} ${v.voiceURI}`;
    return turn.gender === 'female' ? femaleVoiceHint.test(label) : maleVoiceHint.test(label);
  });

  const chosen = matchedByGender ?? pool[0] ?? null;
  return {
    voice: chosen,
    usePhoneticFallback: chosen ? !chosen.lang.toLowerCase().startsWith(langPrefix) && lang !== 'en' : lang !== 'en',
  };
}
