import 'dotenv/config';
import express from 'express';
import { execFile } from 'child_process';
import dns from 'dns/promises';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteGitHubSession,
  getGitHubSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveGitHubSession,
} from './server/oauthHelpers.ts';
import { getGeneratedDeployFiles } from './server/deployTemplates.ts';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

let cachedAiKey: string | undefined;
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in the Secrets panel or use Local Ollama mode.'
    );
  }
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedTtsClient = null;
  }
  return cachedAiClient;
}

// Dedicated v1beta client for Gemini 3.8 TTS (speechMetadata & speechConfig require v1beta)
function getGeminiTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Gemini Neural Voice narration.'
    );
  }
  if (!cachedTtsClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

function parseModelJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function getLanguageInstruction(language: string): string {
  switch (language) {
    case 'om':
      return 'Write exclusively in authentic, natural, grammatically accurate Afaan Oromoo (Qubee script, using proper doubled vowels aa/ee/ii/oo/uu, digraphs dh/ny/ch/ph/sh, and glottal stops). Do not translate into English.';
    case 'am':
      return 'Write exclusively in fluent, natural Amharic using Ge\'ez Ethiopic Fidel script (አማርኛ) with standard Ethiopic punctuation (። and ፣). Do not transliterate into Latin letters.';
    case 'ti':
      return 'Write exclusively in fluent, natural Tigrinya using Ge\'ez Ethiopic Fidel script (ትግርኛ) with authentic Tigrinya grammar and Ethiopic punctuation (። and ፣). Do not transliterate into Latin letters.';
    case 'sid':
      return 'Write exclusively in natural Sidaamu Afoo (Sidama language) using authentic Ethiopian Latin orthography (sh, ch, ph, dh, ny, ts, doubled vowels aa/ee/ii/oo/uu, and glottal stops). Do not translate into English.';
    case 'wal':
      return 'Write exclusively in natural Wolayttatto (Wolaytta language) using standard Ethiopian Wolaytta Latin orthography (sh, ch, dh, ph, ts, doubled long vowels). Do not translate into English.';
    case 'aa':
      return 'Write exclusively in natural Qafar Af (Afar language) using standard Qafar orthography (e.g., q, c, dh, doubled long vowels aa/ee/ii/oo/uu). Do not translate into English.';
    case 'trilingual':
      return 'Write in all three languages: for each section or beat, provide rich parallel content in Afaan Oromoo (Qubee), Amharic (Ethiopic Fidel አማርኛ), and English clearly labeled.';
    default:
      return 'Write in clear, publication-grade English.';
  }
}

function getFormatStyleInstruction(formatStyle: string): string {
  switch (formatStyle) {
    case 'griot-oral-epic':
      return 'Structure each chapter in an elevated oral-epic cadence inspired by highland storytelling traditions—opening with an invocation or proverb, rhythmic scene transitions, choral echoes, and resonant closing wisdom.';
    case 'audio-drama-screenplay':
      return 'Format scenes with atmospheric stage/setting directions followed by dramatic, tightly paced dialogue exchanges where every spoken line is explicitly attributed to a named character for multi-voice performance.';
    case 'epistolary-chronicle':
      return 'Craft chapters through layered primary-source storytelling—dated journal entries, letters, traveler field notes, or oral testimonies interwoven with intimate narrative reflection.';
    case 'parallel-bilingual':
      return 'Present narrative beats in clean, literary parallel movement so cultural idioms, imagery, and emotional subtext remain unmistakable and voice-ready.';
    case 'exemplary-treatise':
      return 'Structure each chapter in an exemplary interdisciplinary personal-development treatise format: opening philosophical/scientific epigraph, deep analytical exposition synthesizing Psychology, Critical Thinking, Sociology, Philosophy, and Economics, 5 dedicated Discipline Insight Cards, an Exemplary Case Study analyzed across multiple lenses, and a concrete Weekly Mastery Protocol with a Socratic reflection question.';
    case 'novel-acts':
    default:
      return 'Structure as a formal literary novel partitioned into purposeful dramatic scenes with rising interior tension, sensory world-building, subtext-rich dialogue, and resonant chapter-ending turns.';
  }
}

function getLiteraryRegisterInstruction(register: string): string {
  switch (register) {
    case 'poetic-symbolic':
      return 'Adopt a poetic, symbolic register rich with recurring natural imagery, seasonal metaphors, lyrical cadence, and emotional restraint.';
    case 'modern-contemporary':
      return 'Adopt a sharp, modern literary register with crisp psychology, realistic urban/highland voices, understated irony, and vivid contemporary textures.';
    case 'folklore-proverbial':
      return 'Adopt a folklore-steeped register grounded in ancestral proverbs, elders’ counsel, communal ceremonies, and moral allegory.';
    case 'scholarly-synthesis':
      return 'Adopt a luminous, authoritative, exemplary interdisciplinary register uniting empirical psychology, disciplined critical reasoning, sociological insight, classical philosophy, and economic logic with razor-sharp clarity and zero hollow clichés.';
    case 'classical-literary':
    default:
      return 'Adopt a dignified classical-literary register with sculptural sentences, nuanced character psychology, measured pacing, and enduring thematic depth.';
  }
}

function buildInterdisciplinaryDirective(disciplinesRaw: unknown): string {
  const defaultList = [
    'psychology',
    'critical-thinking',
    'sociology',
    'philosophy',
    'economics',
  ];
  const active =
    Array.isArray(disciplinesRaw) && disciplinesRaw.length > 0
      ? disciplinesRaw.map((d) => String(d).toLowerCase())
      : defaultList;
  const pillars: string[] = [];
  if (active.includes('psychology')) {
    pillars.push(
      'Psychology (cognitive biases, System 1/System 2 dual-process theory, emotion regulation, neuroplasticity, self-efficacy, intrinsic motivation, habit loops)'
    );
  }
  if (active.includes('critical-thinking')) {
    pillars.push(
      'Critical Thinking (first-principles decomposition, Bayesian probability updating, steelmanning, cognitive humility, causal vs. correlational inference, second-order consequences)'
    );
  }
  if (active.includes('sociology')) {
    pillars.push(
      'Sociology (social capital & Bourdieu habitus, institutional incentives, status hierarchies, reference-group norms, collective action, cultural transmission)'
    );
  }
  if (active.includes('philosophy')) {
    pillars.push(
      'Philosophy (Aristotelian eudaimonia & practical wisdom phronesis, Stoic dichotomy of control, existential responsibility, epistemic virtue, Kantian duty & indigenous ethical wisdom such as Safuu)'
    );
  }
  if (active.includes('economics')) {
    pillars.push(
      'Economics (opportunity cost, marginal utility, comparative advantage, compounding, asymmetric risk/convexity, principal-agent misalignment, time-preference discounting)'
    );
  }
  return `Interdisciplinary Synthesis Pillars (treat each with genuine scholarly rigor and clear practical power): ${pillars.join('; ')}.`;
}

function getSophisticatedLanguageCraft(language: string, depth: string): string {
  if (depth !== 'sophisticated') return '';
  switch (language) {
    case 'om':
      return 'Afaan Oromoo Literary Craft: Employ rich Oromoo idioms, authentic mammaaksa (proverbs) as chapter epigraphs, nuanced verb morphology, evocative nature imagery (tulamaa, lagaa, bosona, urjii), and precise speaker attribution using gender-accurate dialogue tags ("..." jedhe / "..." jette CharacterName). Maintain flawless Qubee spelling throughout.';
    case 'am':
      return 'Amharic Literary Craft: Employ elevated Amharic literary prose (ሥነ ጽሑፋዊ አማርኛ) with Subtle ሰምና ወርቅ (wax-and-gold) figurative nuance, authentic ምሳሌያዊ አነጋገር (proverbs) in epigraphs, proper Ethiopic punctuation (። ፣ ፤ ፡), and clear speaker attribution (CharacterName «...» አለ / አለች).';
    case 'trilingual':
      return 'Trilingual Literary Craft: Match literary elevation evenly across Afaan Oromoo (Qubee), Amharic (Ethiopic Fidel), and English—preserve distinct idioms and proverbs in each language rather than flat literal translation, labeling each voice cleanly.';
    case 'en':
      return 'English Literary Craft: Write luminous, publication-grade literary fiction with rhythmic sentence variety, deep interiority, concrete sensory specificity, subtext in dialogue, and resonant thematic motifs.';
    default:
      return 'High-Literary Craft: Prioritize rich cultural specificity, layered character interiority, idiomatic accuracy, and distinct attributed dialogue suitable for literary publication and multi-voice narration.';
  }
}

const EXHAUSTED_MODEL_TTL_MS = 15 * 60_000;
const exhaustedFreeTierModels = new Map<
  string,
  { key: string; expiresAt: number; reason: 'rate-limit' | 'daily-quota' }
>();

const ESTIMATED_FREE_TIER_RPD: Record<string, number> = {
  'gemini-3.5-flash-lite': 1000,
  'gemini-4-hydrogen': 250,
};

type QuotaStrategy = 'max-daily' | 'balanced';

function getPacificDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
    dateKey: `${map.year}-${String(map.month).padStart(2, '0')}-${String(map.day).padStart(2, '0')}`,
  };
}

function getPacificResetInfo(nowMs = Date.now()): {
  ptDateKey: string;
  nextDailyResetIso: string;
  dailyResetRemainingSec: number;
} {
  const cur = getPacificDateParts(new Date(nowMs));
  const approxSecLeft =
    (23 - cur.hour) * 3600 + (59 - cur.minute) * 60 + (60 - cur.second);
  let candidateMs = Math.ceil((nowMs + approxSecLeft * 1000) / 1000) * 1000;
  for (let step = 0; step < 3; step++) {
    const p = getPacificDateParts(new Date(candidateMs));
    if (p.hour === 0 && p.minute === 0) break;
    if (p.hour >= 22) {
      candidateMs += (24 - p.hour) * 3600_000 - p.minute * 60_000;
    } else if (p.hour > 0 && p.hour <= 3) {
      candidateMs -= p.hour * 3600_000 + p.minute * 60_000;
    }
  }
  return {
    ptDateKey: cur.dateKey,
    nextDailyResetIso: new Date(candidateMs).toISOString(),
    dailyResetRemainingSec: Math.max(0, Math.ceil((candidateMs - nowMs) / 1000)),
  };
}

const dailyQuotaTracker = {
  dateUtc: getPacificDateParts(new Date()).dateKey,
  keySignature: '',
  requestsByModel: new Map<string, number>(),
  observedDailyLimitByModel: new Map<string, number>(),
  failoversToday: 0,
  cacheHitsToday: 0,
  quotaErrorsToday: 0,
};

const maxDailyTranslationCache = new Map<string, string[]>();

type DailyBookTrack =
  | 'alternating'
  | 'personal-dev'
  | 'oromo-love'
  | 'oromo-classical'
  | 'multilingual-treatise';

interface DailyAvoidBookSummary {
  title: string;
  genre?: string;
  formatStyle?: string;
  themesOrMotifs?: string;
  synopsis?: string;
  dateKey?: string;
}

interface DailyBookHistoryEntry {
  dateKey: string;
  bookId: string;
  title: string;
  track: DailyBookTrack;
  language: string;
  formatStyle?: string;
  setting?: string;
  synopsis?: string;
  seedId?: string;
  createdAtIso: string;
}

interface DailyBookConfigRecord {
  configVersion?: number;
  enabled: boolean;
  track: DailyBookTrack;
  languagePreference: 'auto' | 'om' | 'am' | 'ti' | 'sid' | 'wal' | 'aa' | 'en' | 'trilingual';
  targetPages: number;
  preferredModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  quotaMode: 'max-daily' | 'balanced';
  autoPublishToCloud?: boolean;
  lastRunDateKey?: string;
  lastBookId?: string;
  lastBookTitle?: string;
  lastGeneratedAtIso?: string;
  lastError?: string | null;
  history: DailyBookHistoryEntry[];
  knownLibraryBooks?: DailyAvoidBookSummary[];
}

interface DailyBookSeedBlueprint {
  seedId: string;
  track: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>;
  language: string;
  genre: string;
  formatStyle: string;
  literaryRegister: string;
  narrativePov: string;
  tone: string;
  personalDevMode: boolean;
  themesOrMotifs: string;
  charactersOrSetting: string;
  titleOrStory: string;
  preferredBookTitle?: string;
  preferredSubtitle?: string;
}

interface DailyCreativeLens {
  lensId: string;
  track: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>;
  genre: string;
  angleTitle: string;
  settingCue: string;
  themeSeeds: string;
  preferredFormats: string[];
  preferredRegisters: string[];
  preferredTones: string[];
  personalDevMode: boolean;
}

const DAILY_BOOK_STORE_PATH = path.join(os.tmpdir(), 'qubee-fidel-daily-books.json');
const CURRENT_DAILY_CONFIG_VERSION = 3;
const MIN_DAILY_BOOK_PAGES = 205;
const DEFAULT_DAILY_BOOK_PAGES = 220;

const CURATED_DAILY_BLUEPRINTS: DailyBookSeedBlueprint[] = [
  {
    seedId: 'pd-guddina-sammuu-om',
    track: 'personal-dev',
    language: 'om',
    genre: 'Personal Development & Interdisciplinary Mastery',
    formatStyle: 'exemplary-treatise',
    literaryRegister: 'scholarly-synthesis',
    narrativePov: 'Expository / Instructional',
    tone: 'Clear Academic',
    personalDevMode: true,
    themesOrMotifs:
      'Xiin-sammuu (Psychology), Xiinxala Gadi Fageenyaa (Critical Thinking), Saayinsii Hawaasaa (Sociology), Falaasama Safuu fi Gadaa (Philosophy), fi Diinagdee Tarsiimoo (Economics)',
    charactersOrSetting:
      'Barsiistota, dargaggoota kalaqaa, qorattoota, fi hawaasa Oromoo ammayyaa Finfinnee, Adaamaa, fi Jimmaa keessatti',
    titleOrStory:
      'Bilchina Sammuu fi Guddina Dhuunfaa: Kitaaba Gadi Fageenyaa Bal’aa kan Xiin-sammuu, Xiinxala Sababaawaa, Saayinsii Hawaasaa, Falaasama, fi Diinagdee walitti fiduun nama dubbisu gara yaada qulqulluu, murtoo cimaa, fi milkaa’ina itti fufiinsa qabuutti qajeelchu',
  },
  {
    seedId: 'oromo-love-waadaa',
    track: 'oromo-love',
    language: 'om',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'novel-acts',
    literaryRegister: 'poetic-symbolic',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    personalDevMode: false,
    themesOrMotifs:
      'Jaalala dhugaa (devoted love), waadaa (sacred vow), obsa, safuu fi araara | Mammaaksa: "Onneen jaallatte daangaa hin beektu"',
    charactersOrSetting:
      'Caaltuu (botanist, young female), Boonaa (architect, young male), Haadha Gammachuu (elder counselor), Abbaa Tolaa (elder), Gaara Baalee fi Finfinnee',
    titleOrStory:
      'Waadaa Gaara Baalee: Asoosama dheeraa seenaa jaalala cimaa Caaltuu fi Boonaa gidduutti dhalatee fageenya, seenaa maatii, fi qormaata jireenyaa obsaan moo’atee gara araaraa fi abdii haaraatti ceehe',
  },
  {
    seedId: 'pd-ijaarsa-jireenyaa-om',
    track: 'personal-dev',
    language: 'om',
    genre: 'Personal Development & Interdisciplinary Mastery',
    formatStyle: 'exemplary-treatise',
    literaryRegister: 'scholarly-synthesis',
    narrativePov: 'Expository / Instructional',
    tone: 'Clear Academic',
    personalDevMode: true,
    themesOrMotifs:
      'To’annoo miiraa fi amaloota sammuu, yaada Bayesian fi sababa dhugaa, caasaa hawaasaa fi hoggansa, falaasama jireenya gaarii (Eudaimonia & Safuu), fi carraa diinagdee wal-kuufatu',
    charactersOrSetting:
      'Hayyoota addunyaa (Kahneman, Aristotle, Bourdieu, Amartya Sen, Epictetus) fi ogummaa marii Gadaa Oromoo',
    titleOrStory:
      'Arsiteektii Sammuu Bilisaa: Kitaaba Bal’aa Guddina Dhuunfaa fi Ogummaa Jireenyaa kan Xiin-sammuu Ammayyaa, Xiinxala Yaadaa, Hawaasummaa, Falaasama, fi Diinagdee Gadi Fageenyaan Barsiisu',
  },
  {
    seedId: 'oromo-classical-buna',
    track: 'oromo-classical',
    language: 'om',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'folklore-proverbial',
    narrativePov: 'Third Person Omniscient',
    tone: 'Warm Folklore',
    personalDevMode: false,
    themesOrMotifs:
      'Safuu, ogummaa Gadaa, eegumsa bosona bunaa durii, waadaa dhalootaa | Mammaaksa: "Muka tokko kophaa hin dhaabatu"',
    charactersOrSetting:
      'Akaakayyuu Tolaa (elder guardian), Leensaa (young seed keeper, female), Gadaa (historian, male), Haadha Simee (elder), Bosona Kafaa fi Jimmaa',
    titleOrStory:
      'Urgaa Bunaa fi Gaaddisa Odaa: Asoosama seenaa dheeraa dhaloota sanyii bunaa durii fi ogummaa aadaa Oromoo obsa, amanamummaa, fi wal-gargaarsaan dhaloota dhufuuf tiksan',
  },
  {
    seedId: 'pd-ogummaa-murtoo-om',
    track: 'personal-dev',
    language: 'om',
    genre: 'Personal Development & Interdisciplinary Mastery',
    formatStyle: 'exemplary-treatise',
    literaryRegister: 'scholarly-synthesis',
    narrativePov: 'Expository / Instructional',
    tone: 'Clear Academic',
    personalDevMode: true,
    themesOrMotifs:
      'Dandeettii sammuu of-sirreessuu (Metacognition), dhugaa adda baasuu (Critical Reasoning), walitti dhufeenya hawaasaa (Social Capital), safuu fi haqa (Philosophy), fi qabeenya itti fufiinsa qabu (Economics)',
    charactersOrSetting:
      'Hojjettoota kalaqaa, barsiistota, geggeessitoota hawaasaa, fi dargaggoota Oromiyaa fi addunyaa',
    titleOrStory:
      'Humna Yaada Qulqulluu fi Jireenya Hiika Qabu: Qorannoo Bal’aa Guddina Dhuunfaa kan Beekumsa Xiin-sammuu, Xiinxala Gadi Fageenyaa, Saayinsii Hawaasaa, Falaasama, fi Diinagdee Gabaabina Malee Dhiyeessu',
  },
  {
    seedId: 'oromo-love-laga-gibee',
    track: 'oromo-love',
    language: 'om',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'epistolary-chronicle',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    personalDevMode: false,
    themesOrMotifs:
      'Xalayaa jaalalaa (devoted letters), yaaddoo fi obsa, abdii barii | Mammaaksa: "Jaalalli dhugaa akka bishaan laga gannaa hin gogu"',
    charactersOrSetting:
      'Birraa (poet, female), Tulluu (physician, male), Haadha Caaltuu (elder), Obbo Raggaasaa (elder), Sulula Laga Gibee fi Jimmaa',
    titleOrStory:
      'Xalayaawwan Laga Gibee: Asoosama dheeraa jaalala qulqulluu xalayaawwan waggaa shanii keessatti ijaaramee dhugaa garaa, obsa, fi amanamummaan walitti deebi’e',
  },
];

const DAILY_CREATIVE_LENSES: DailyCreativeLens[] = [
  // Personal Development & Interdisciplinary Mastery (12 distinct domains)
  {
    lensId: 'pd-decision-uncertainty',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Decision Science Under Uncertainty & Probabilistic Judgment',
    settingCue: 'Everyday high-stakes choices, entrepreneurship, public service, and family crossroads',
    themeSeeds: 'Bayesian updating, reversibility vs. irreversibility, base rates, pre-mortems, calibration, epistemic humility',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Clear Academic'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-attention-deep-work',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Attention Ecology, Deep Mastery & Intellectual Craftsmanship',
    settingCue: 'Modern digital distraction, classrooms, research studios, and creative workshops',
    themeSeeds: 'Cognitive load, deliberate practice, flow states, slow reading, solitude vs. hyper-connectivity, compounding skill',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Clear Academic'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-emotional-resilience',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Emotional Architecture, Grief, Adversity & Inner Equanimity',
    settingCue: 'Personal setbacks, cross-generational expectations, migration transitions, and rebuilding trust',
    themeSeeds: 'Affect labeling, cognitive reappraisal, attachment patterns, Stoic dichotomy of control, post-traumatic growth',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Warm & Reflective'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-systems-institutions',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Systems Thinking, Social Incentives & Institutional Wisdom',
    settingCue: 'Cooperatives, civic organizations, municipal governance, schools, and growing enterprises',
    themeSeeds: 'Feedback loops, Goodhart’s law, tragedy of the commons, Ostrom polycentric governance, Gadaa accountability',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Clear Academic'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-behavioral-economics',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Behavioral Economics, Resource Stewardship & Long-Term Wealth',
    settingCue: 'Household budgeting, agricultural markets, savings circles (Equb), and capital building',
    themeSeeds: 'Time preference, hyperbolic discounting, opportunity cost, risk asymmetry, comparative advantage, productive assets',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Clear Academic'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-ethics-civic-courage',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Moral Philosophy, Safuu & Principled Civic Courage',
    settingCue: 'Ethical dilemmas in professions, community arbitration, media integrity, and leadership under pressure',
    themeSeeds: 'Virtue ethics, veil of ignorance, moral courage, Safuu balance, reciprocity, resisting tribal conformity',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Dignified & Philosophical'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-learning-memory',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Meta-Learning, Memory Architecture & Lifelong Intellectual Renewal',
    settingCue: 'Self-directed study, multilingual fluency, scientific curiosity, and teaching others',
    themeSeeds: 'Retrieval practice, spaced repetition, mental models, schema building, Feynman distillation, intellectual curiosity',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Clear Academic'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-mediation-trust',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Persuasion, Conflict Mediation & High-Trust Communication',
    settingCue: 'Family dialogues, cross-cultural negotiations, Jaarsummaa reconciliation, and team alignment',
    themeSeeds: 'Steelmanning, nonviolent inquiry, game theory of trust, iterated cooperation, rhetorical clarity, status awareness',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Calm & Authoritative'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-energy-habits',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Biological Rhythm, Habit Design & Sustainable Human Vitality',
    settingCue: 'Daily routines, rest, endurance during demanding seasons, and long-horizon productivity',
    themeSeeds: 'Circadian alignment, friction engineering, keystone habits, willpower limits, recovery science, identity-based change',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Grounded & Practical'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-creativity-taste',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Originality, Creative Synthesis & Aesthetic Judgment',
    settingCue: 'Storytelling, engineering design, architecture, music, and cultural innovation',
    themeSeeds: 'Combinatorial creativity, constraint-driven invention, iterative prototyping, signal vs. noise, cultural synthesis',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Inventive & Lucid'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-identity-meaning',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Purpose, Generational Legacy & Meaningful Self-Authorship',
    settingCue: 'Mid-life pivots, youth mentorship, diaspora identity, and building work that outlasts applause',
    themeSeeds: 'Eudaimonia, self-determination theory, status vs. craft, mortality awareness, stewardship, narrative identity',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Poetic & Philosophical'],
    personalDevMode: true,
  },
  {
    lensId: 'pd-technology-wisdom',
    track: 'personal-dev',
    genre: 'Personal Development & Interdisciplinary Mastery',
    angleTitle: 'Human Judgment & Agency in an Age of Intelligent Machines',
    settingCue: 'Contemporary work, education, information verification, and community resilience',
    themeSeeds: 'Media literacy, epistemic traps, automation economics, human comparative advantage, ethical stewardship of tools',
    preferredFormats: ['exemplary-treatise'],
    preferredRegisters: ['scholarly-synthesis'],
    preferredTones: ['Sharp & Contemporary'],
    personalDevMode: true,
  },

  // Oromo Love & Romance Fiction (10 distinct settings, professions, formats)
  {
    lensId: 'love-rift-lake-ferry',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Rift Valley Lake Cartographer & Night Ferry Captain',
    settingCue: 'Lake Ziway / Dambal & Batu dawn waters, mist islands, wooden ferry landings',
    themeSeeds: 'Silent devotion, mapping hidden shores, patience across storm seasons, choosing home vs. horizon',
    preferredFormats: ['novel-acts', 'epistolary-chronicle'],
    preferredRegisters: ['poetic-symbolic'],
    preferredTones: ['Lyrical & Tender'],
    personalDevMode: false,
  },
  {
    lensId: 'love-dire-dawa-railway',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'An Archivist of Lost Train Songs & a Violin Restorer',
    settingCue: 'Dire Dawa historic station district, warm bougainvillea courtyards, evening rail yards',
    themeSeeds: 'Second-chance love, memory preserved in melody, family pride vs. forgiveness, letters left on trains',
    preferredFormats: ['epistolary-chronicle', 'novel-acts'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Nostalgic & Intimate'],
    personalDevMode: false,
  },
  {
    lensId: 'love-harar-spice-rain',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Young Coffee Roaster & a Visiting Rain-Harvest Engineer',
    settingCue: 'Eastern highlands near Harar & Babile, terraced hillsides, evening coffee ceremonies',
    themeSeeds: 'Craftsmanship, quiet respect, cultural bridge-building, longing during drought and monsoon return',
    preferredFormats: ['novel-acts', 'epistolary-chronicle'],
    preferredRegisters: ['modern-contemporary'],
    preferredTones: ['Warm & Sensuous'],
    personalDevMode: false,
  },
  {
    lensId: 'love-arsi-wheat-skies',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Rural Schoolteacher & a Highland Meteorologist',
    settingCue: 'Golden Arsi plateaus, Asalla ridges, chalk dust classrooms, sweeping windbreak farms',
    themeSeeds: 'Unspoken admiration, building a future together, honest ambition, humor amid rural winter rains',
    preferredFormats: ['novel-acts'],
    preferredRegisters: ['modern-contemporary'],
    preferredTones: ['Hopeful & Grounded'],
    personalDevMode: false,
  },
  {
    lensId: 'love-wollega-gold-weaver',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Textile Weaver’s Daughter & a Returning Historian',
    settingCue: 'Naqamtee and western green hills, loom workshops, lantern-lit river crossings',
    themeSeeds: 'Heirloom vows, reconciling old family feuds, courage to speak truth, weaving two lives',
    preferredFormats: ['novel-acts', 'griot-oral-epic'],
    preferredRegisters: ['poetic-symbolic'],
    preferredTones: ['Poetic & Reflective'],
    personalDevMode: false,
  },
  {
    lensId: 'love-bale-starlight',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Highland Radio Host & a Wildlife Ranger Under Starry Ridges',
    settingCue: 'Sanetti plateau mist nights, remote radio relay station, juniper valleys',
    themeSeeds: 'Voice before sight, longing across distance, protective courage, gentle discovery',
    preferredFormats: ['epistolary-chronicle', 'novel-acts'],
    preferredRegisters: ['poetic-symbolic'],
    preferredTones: ['Atmospheric & Deeply Romantic'],
    personalDevMode: false,
  },
  {
    lensId: 'love-finfinnee-bookshop',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Rare Book Restorer & a Documentary Photographer in the City',
    settingCue: 'Rainy Finfinnee bookshops, jazz cafés, morning commuter avenues, sunlit library stairs',
    themeSeeds: 'Serendipity, annotated margins, vulnerability of modern love, balancing art and belonging',
    preferredFormats: ['epistolary-chronicle', 'novel-acts'],
    preferredRegisters: ['modern-contemporary'],
    preferredTones: ['Witty & Heartfelt'],
    personalDevMode: false,
  },
  {
    lensId: 'love-borena-well-songs',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Singing-Well Water Keeper & a Mobile Clinic Midwife',
    settingCue: 'Southern Borena acacia plains, ancient stone wells, starlit cattle camps',
    themeSeeds: 'Shared service, devotion shaped by hardship, ancestral blessing, rhythmic song promises',
    preferredFormats: ['griot-oral-epic', 'novel-acts'],
    preferredRegisters: ['folklore-proverbial'],
    preferredTones: ['Dignified & Tender'],
    personalDevMode: false,
  },
  {
    lensId: 'love-amarti-bridge',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'A Civil Bridge Designer & a Cooperative Beekeeper',
    settingCue: 'Highland canyon river crossing, terraced acacia apiaries, amber honey markets',
    themeSeeds: 'Crossing old divides, slow trust, patience like raw honey, protecting beauty while building progress',
    preferredFormats: ['novel-acts'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Warm & Reflective'],
    personalDevMode: false,
  },
  {
    lensId: 'love-bishoftu-seasons',
    track: 'oromo-love',
    genre: 'Love & Romance Fiction (Jaalala)',
    angleTitle: 'Two Childhood Neighbors Reunited Over an Old Orchard',
    settingCue: 'Crater-lake morning walkways, Bishoftu fig trees, seasonal autumn Irreecha lanterns',
    themeSeeds: 'Time transforming affection, forgiving youthful misunderstandings, quiet maturity, lasting joy',
    preferredFormats: ['novel-acts', 'epistolary-chronicle'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Tender & Celebratory'],
    personalDevMode: false,
  },

  // Oromo Classical & Cultural Epic (8 distinct eras, traditions, conflicts)
  {
    lensId: 'epic-caravan-salt-road',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'The Salt & Amber Caravan That Held Peace Between Rival Valleys',
    settingCue: '19th-century highland trade passes, night campfires, cliffside lookout posts',
    themeSeeds: 'Honor of safe passage, clever diplomacy, loyalty among merchants, price of greed vs. generosity',
    preferredFormats: ['griot-oral-epic', 'novel-acts'],
    preferredRegisters: ['folklore-proverbial'],
    preferredTones: ['Grand & Mythic'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-gadaa-assembly',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'A Crucial Constitutional Debate Beneath the Sacred Sycamore Assembly',
    settingCue: 'Historic Chaffee assembly grounds, dawn trumpets, councils of elders and youth leaders',
    themeSeeds: 'Justice over power, generational handover, truth-speaking under oath, civic harmony',
    preferredFormats: ['novel-acts', 'griot-oral-epic'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Stately & Dramatic'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-urjii-star-keepers',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'Apprentice Star-Scholars Reading the Highland Sky Calendar',
    settingCue: 'Ancient stone hilltops, lunar observation vigils, seasonal rain-reckoning festivals',
    themeSeeds: 'Cosmic rhythm, discipline of observation, humility before nature, passing fragile knowledge',
    preferredFormats: ['griot-oral-epic', 'epistolary-chronicle'],
    preferredRegisters: ['poetic-symbolic'],
    preferredTones: ['Wonder-filled & Classical'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-healers-drought-year',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'Mountain Herb-Healers Journeying Through a Three-Season Drought',
    settingCue: 'Hidden juniper ravines, village springs, healing courtyards under copper skies',
    themeSeeds: 'Compassion in scarcity, empirical observation vs. superstition, sacrifice for strangers',
    preferredFormats: ['novel-acts', 'griot-oral-epic'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Resilient & Stirring'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-river-bridge-pact',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'Two Divided River Clans Forced to Build One Flood-Season Crossing',
    settingCue: 'Swollen gorge rapids, timber scaffolds, elder council tents on opposite banks',
    themeSeeds: 'Reconciliation (Araara), shared labor melting old hatred, courageous mediators',
    preferredFormats: ['novel-acts'],
    preferredRegisters: ['folklore-proverbial'],
    preferredTones: ['Dramatic & Moving'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-song-keepers-journey',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'A Wandering Geerarsaa Poet Carrying Memory Across Seven Provinces',
    settingCue: 'Market squares, harvest feasts, dusty mountain trails, winter hearth circles',
    themeSeeds: 'Power of oral memory, humor healing sorrow, truth told through verse, enduring dignity',
    preferredFormats: ['griot-oral-epic', 'epistolary-chronicle'],
    preferredRegisters: ['poetic-symbolic'],
    preferredTones: ['Musical & Evocative'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-peace-envoy',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'A Young Envoy Carrying the Siqqee Peace Staff Into a Taut Valley',
    settingCue: 'Dawn borderlands, silent pasture ridges, negotiation firelight',
    themeSeeds: 'Unarmed moral authority, listening before judging, preventing senseless bloodshed, legacy of peace',
    preferredFormats: ['novel-acts', 'griot-oral-epic'],
    preferredRegisters: ['classical-literary'],
    preferredTones: ['Noble & Tense'],
    personalDevMode: false,
  },
  {
    lensId: 'epic-blacksmith-weaver-guild',
    track: 'oromo-classical',
    genre: 'Historical & Cultural Epic',
    angleTitle: 'Chronicle of the Highland Artisans Whose Tools Transformed a Valley',
    settingCue: 'Bellows-lit iron forges, cotton dye vats, bustling seasonal trade fairs',
    themeSeeds: 'Dignity of craft, envy vs. mentorship, innovation honoring tradition, community prosperity',
    preferredFormats: ['epistolary-chronicle', 'novel-acts'],
    preferredRegisters: ['folklore-proverbial'],
    preferredTones: ['Vivid & Celebratory'],
    personalDevMode: false,
  },
];

interface DailyBookDraftCheckpoint {
  dateKey: string;
  blueprintSeedId: string;
  resolvedTrack: DailyBookTrack;
  language: string;
  targetPages: number;
  title: string;
  subtitle: string;
  synopsis: string;
  characterCast: unknown[];
  plannedChapters: Array<{
    chapterNumber: number;
    chapterTitle: string;
    summary: string;
    narrativeArcBeat?: string;
    settingCue?: string;
    epigraphPrompt?: string;
    targetPagesForChapter: number;
    sections: string[];
  }>;
  completedChapters: Record<string, unknown>[];
  previousSummary: string;
  plannedPagesSoFar: number;
  volumeNumber: number;
  updatedAtIso: string;
  // Server-local concept metadata for seamless resume without altering Firestore schema
  conceptSpec?: DailyBookSeedBlueprint;
}

interface PersistedDailyStore {
  config: DailyBookConfigRecord;
  booksByDate: Record<string, Record<string, unknown>>;
  draftsByDate: Record<string, DailyBookDraftCheckpoint>;
}

function estimateUnitsForTextServer(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const words = clean.split(/\s+/).filter(Boolean).length;
  return Math.max(words, Math.ceil(clean.length / 5.5));
}

function estimateBookFormattedPagesServer(
  chapters: Array<Record<string, unknown>>,
  synopsis = ''
): number {
  const unitsPerPage = 250;
  let pages = 1; // Cover page
  if (chapters.length > 0) {
    pages += Math.max(1, Math.ceil(chapters.length / 22)); // TOC pages
  }
  if (synopsis.trim()) {
    // synopsis sits on cover card, counted above
  }

  for (const ch of chapters) {
    let currentUnits = 26; // Chapter heading
    let hasBlocks = true;

    const settingCue = String(ch.settingCue ?? '').trim();
    if (settingCue) currentUnits += 12;

    const epigraph = ch.epigraph as { quote?: string } | undefined;
    if (epigraph?.quote?.trim()) {
      currentUnits += estimateUnitsForTextServer(epigraph.quote) + 8;
    }

    const flushPage = () => {
      if (hasBlocks) pages += 1;
      currentUnits = 0;
      hasBlocks = false;
    };

    const sections = Array.isArray(ch.sections)
      ? (ch.sections as Array<{ heading?: string; paragraphs?: string[] }>)
      : [];
    for (const sec of sections) {
      if (currentUnits + 16 > unitsPerPage && hasBlocks) flushPage();
      if (sec.heading) {
        currentUnits += 16;
        hasBlocks = true;
      }
      const paragraphs = Array.isArray(sec.paragraphs) ? sec.paragraphs : [];
      for (const p of paragraphs) {
        const clean = String(p ?? '').trim();
        if (!clean) continue;
        const pUnits = estimateUnitsForTextServer(clean);
        if (currentUnits + pUnits > unitsPerPage && hasBlocks) flushPage();
        currentUnits += pUnits;
        hasBlocks = true;
      }
    }

    const insights = Array.isArray(ch.disciplineInsights)
      ? (ch.disciplineInsights as Array<{
          explanation?: string;
          practicalApplication?: string;
        }>)
      : [];
    if (insights.length > 0) {
      if (currentUnits + 20 > unitsPerPage && hasBlocks) flushPage();
      currentUnits += 16;
      hasBlocks = true;
      for (const ins of insights) {
        const txt = `${ins.explanation ?? ''}${ins.practicalApplication ? ` Practice: ${ins.practicalApplication}` : ''}`;
        const u = estimateUnitsForTextServer(txt) + 10;
        if (currentUnits + u > unitsPerPage && hasBlocks) flushPage();
        currentUnits += u;
        hasBlocks = true;
      }
    }

    const cs = ch.caseStudy as {
      scenario?: string;
      interdisciplinaryAnalysis?: string;
    } | null;
    if (cs?.scenario) {
      const u =
        estimateUnitsForTextServer(
          `${cs.scenario}\nAnalysis: ${cs.interdisciplinaryAnalysis ?? ''}`
        ) + 14;
      if (currentUnits + u > unitsPerPage && hasBlocks) flushPage();
      currentUnits += u;
      hasBlocks = true;
    }

    const ap = ch.actionProtocol as {
      steps?: string[];
      socraticQuestion?: string;
    } | null;
    if (ap && ((ap.steps?.length ?? 0) > 0 || ap.socraticQuestion)) {
      const txt = `${(ap.steps ?? []).join('\n')}\n${ap.socraticQuestion ?? ''}`;
      const u = estimateUnitsForTextServer(txt) + 14;
      if (currentUnits + u > unitsPerPage && hasBlocks) flushPage();
      currentUnits += u;
      hasBlocks = true;
    }

    const notes = Array.isArray(ch.culturalNotes)
      ? (ch.culturalNotes as Array<{ term?: string; meaning?: string }>)
      : [];
    for (const note of notes) {
      const u =
        estimateUnitsForTextServer(`${note.term ?? ''} — ${note.meaning ?? ''}`) + 4;
      if (currentUnits + u > unitsPerPage && hasBlocks) flushPage();
      currentUnits += u;
      hasBlocks = true;
    }

    if (hasBlocks) flushPage();
  }

  return pages;
}

function getDefaultDailyConfig(): DailyBookConfigRecord {
  return {
    configVersion: CURRENT_DAILY_CONFIG_VERSION,
    enabled: true,
    track: 'alternating',
    languagePreference: 'om',
    targetPages: DEFAULT_DAILY_BOOK_PAGES,
    preferredModel: 'gemini-3.5-flash-lite',
    quotaMode: 'max-daily',
    autoPublishToCloud: true,
    lastError: null,
    history: [],
  };
}

function loadDailyBookStore(): PersistedDailyStore {
  try {
    if (fs.existsSync(DAILY_BOOK_STORE_PATH)) {
      const raw = fs.readFileSync(DAILY_BOOK_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedDailyStore>;
      const rawCfg = parsed.config ?? ({} as Partial<DailyBookConfigRecord>);
      const needsMigration =
        !rawCfg.configVersion || rawCfg.configVersion < CURRENT_DAILY_CONFIG_VERSION;

      const migratedTrack: DailyBookTrack =
        rawCfg.track === 'multilingual-treatise'
          ? 'alternating'
          : (rawCfg.track as DailyBookTrack) || 'alternating';

      const upgradedPages = needsMigration && Number(rawCfg.targetPages || 0) <= 205
        ? DEFAULT_DAILY_BOOK_PAGES
        : Math.max(
            MIN_DAILY_BOOK_PAGES,
            Math.min(500, Number(rawCfg.targetPages || DEFAULT_DAILY_BOOK_PAGES))
          );

      const migratedConfig: DailyBookConfigRecord = {
        ...getDefaultDailyConfig(),
        ...rawCfg,
        configVersion: CURRENT_DAILY_CONFIG_VERSION,
        track: migratedTrack,
        languagePreference: needsMigration
          ? 'om'
          : rawCfg.languagePreference === 'auto'
            ? 'om'
            : (rawCfg.languagePreference ?? 'om'),
        targetPages: upgradedPages,
        preferredModel: needsMigration
          ? 'gemini-3.5-flash-lite'
          : (rawCfg.preferredModel ?? 'gemini-3.5-flash-lite'),
        quotaMode: needsMigration ? 'max-daily' : (rawCfg.quotaMode ?? 'max-daily'),
        history: Array.isArray(rawCfg.history) ? rawCfg.history.slice(0, 120) : [],
        knownLibraryBooks: Array.isArray(rawCfg.knownLibraryBooks)
          ? rawCfg.knownLibraryBooks.slice(0, 120)
          : [],
      };

      const booksByDate: Record<string, Record<string, unknown>> = {};
      if (parsed.booksByDate && typeof parsed.booksByDate === 'object') {
        for (const [k, bk] of Object.entries(parsed.booksByDate)) {
          if (!bk || typeof bk !== 'object') continue;
          const chaps = Array.isArray((bk as { chapters?: unknown[] }).chapters)
            ? ((bk as { chapters?: Record<string, unknown>[] }).chapters ?? [])
            : [];
          const estPages = estimateBookFormattedPagesServer(
            chaps,
            String((bk as { synopsis?: string }).synopsis ?? '')
          );
          const bkLang = String((bk as { language?: string }).language ?? '');
          if (needsMigration && (estPages < 201 || bkLang !== 'om')) {
            continue;
          }
          booksByDate[k] = bk;
        }
      }

      if (needsMigration && migratedConfig.lastRunDateKey && !booksByDate[migratedConfig.lastRunDateKey]) {
        migratedConfig.lastRunDateKey = undefined;
        migratedConfig.lastBookId = undefined;
        migratedConfig.lastBookTitle = undefined;
        migratedConfig.lastError = null;
      }

      return {
        config: migratedConfig,
        booksByDate,
        draftsByDate:
          !needsMigration && parsed.draftsByDate && typeof parsed.draftsByDate === 'object'
            ? parsed.draftsByDate
            : {},
      };
    }
  } catch {
    // ignore corrupt temp cache and rebuild clean default
  }
  return {
    config: getDefaultDailyConfig(),
    booksByDate: {},
    draftsByDate: {},
  };
}

const dailyBookStore: PersistedDailyStore = loadDailyBookStore();
const dailyBookRuntime: {
  inFlightPromise: Promise<Record<string, unknown> | null> | null;
  activeStatusMessage: string | null;
  activeProgress: {
    completedChapters: number;
    totalChapters: number;
    estimatedPagesGenerated: number;
    targetPages: number;
  } | null;
  nextAutoRetryAtMs: number;
} = {
  inFlightPromise: null,
  activeStatusMessage: null,
  activeProgress: null,
  nextAutoRetryAtMs: 0,
};

function saveDailyBookStore(): void {
  try {
    const keys = Object.keys(dailyBookStore.booksByDate).sort().reverse();
    if (keys.length > 7) {
      const keep = new Set(keys.slice(0, 7));
      for (const k of keys) {
        if (!keep.has(k)) delete dailyBookStore.booksByDate[k];
      }
    }
    const draftKeys = Object.keys(dailyBookStore.draftsByDate).sort().reverse();
    if (draftKeys.length > 2) {
      const keepDrafts = new Set(draftKeys.slice(0, 2));
      for (const dk of draftKeys) {
        if (!keepDrafts.has(dk)) delete dailyBookStore.draftsByDate[dk];
      }
    }
    fs.writeFileSync(DAILY_BOOK_STORE_PATH, JSON.stringify(dailyBookStore), 'utf8');
  } catch {
    // ignore disk write issues in ephemeral fs
  }
}

const DAILY_TITLE_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'under', 'that', 'this', 'your', 'our',
  'of', 'in', 'on', 'to', 'at', 'by', 'as', 'an', 'a', 'or', 'is', 'are',
  'fi', 'kan', 'tti', 'irra', 'irraa', 'keessa', 'keessaa', 'gidduu', 'wala', 'akka', 'waan',
  'kitaaba', 'asoosama', 'seenaa', 'qorannoo', 'dhuunfaa', 'guddina', 'ogummaa', 'jireenyaa',
  'jireenya', 'jaalala', 'jaalalaa', 'dhugaa', 'bal', 'gadi', 'fageenyaa', 'dheeraa', 'guyyaa',
  'boqonnaa', 'kutaa',
]);

function normalizeDailyTitleKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`"“”]/g, '')
    .replace(/[^a-z0-9\u1200-\u137f\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDailyTitleTokens(raw: string): string[] {
  const base = normalizeDailyTitleKey(raw.split(':')[0] || raw);
  return Array.from(
    new Set(
      base
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 3 && !DAILY_TITLE_STOP_WORDS.has(t))
    )
  );
}

function areDailyTitlesTooSimilar(candidate: string, existing: string): boolean {
  const candFull = normalizeDailyTitleKey(candidate);
  const exFull = normalizeDailyTitleKey(existing);
  if (!candFull || !exFull) return false;
  if (candFull === exFull) return true;

  const candLead = normalizeDailyTitleKey(candidate.split(':')[0] || candidate);
  const exLead = normalizeDailyTitleKey(existing.split(':')[0] || existing);
  if (candLead && exLead && (candLead === exLead || (candLead.length >= 8 && exLead.includes(candLead)) || (exLead.length >= 8 && candLead.includes(exLead)))) {
    return true;
  }

  const candTokens = extractDailyTitleTokens(candidate);
  const exTokens = extractDailyTitleTokens(existing);
  if (candTokens.length === 0 || exTokens.length === 0) return false;

  const exSet = new Set(exTokens);
  let overlap = 0;
  for (const tok of candTokens) {
    if (exSet.has(tok)) overlap += 1;
  }
  const minLen = Math.min(candTokens.length, exTokens.length);
  const union = new Set([...candTokens, ...exTokens]).size;
  const jaccard = union > 0 ? overlap / union : 0;
  if (overlap >= 2 && (overlap / minLen >= 0.66 || jaccard >= 0.5)) {
    return true;
  }
  if (minLen === 1 && overlap === 1 && candTokens[0].length >= 6) {
    return true;
  }
  return false;
}

function sanitizeDailyBookTitleAndSubtitle(
  rawTitle: string,
  rawSubtitle: string
): { title: string; subtitle: string } {
  let cleanTitle = String(rawTitle || '')
    .replace(/^["“”'`]+|["“”'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  let cleanSubtitle = String(rawSubtitle || '')
    .replace(/^["“”'`]+|["“”'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // If the AI stuffed a long tagline after ":" or " — ", split it neatly into subtitle
  const colonIdx = cleanTitle.indexOf(':');
  if (colonIdx > 3 && (cleanTitle.length > 52 || cleanTitle.split(/\s+/).length > 7)) {
    const lead = cleanTitle.slice(0, colonIdx).trim();
    const rest = cleanTitle.slice(colonIdx + 1).trim();
    if (lead.length >= 4 && rest.length >= 4) {
      cleanTitle = lead;
      if (!cleanSubtitle) {
        cleanSubtitle = rest;
      } else if (!cleanSubtitle.toLowerCase().includes(rest.toLowerCase().slice(0, 20))) {
        cleanSubtitle = `${rest} — ${cleanSubtitle}`;
      }
    }
  }

  const dashParts = cleanTitle.split(/\s+[—–-]\s+/);
  if (dashParts.length >= 2 && cleanTitle.length > 56) {
    const lead = dashParts[0].trim();
    const rest = dashParts.slice(1).join(' — ').trim();
    if (lead.length >= 4 && rest.length >= 4) {
      cleanTitle = lead;
      if (!cleanSubtitle) cleanSubtitle = rest;
    }
  }

  return {
    title: cleanTitle.slice(0, 90),
    subtitle: cleanSubtitle.slice(0, 240),
  };
}

function sanitizeAvoidBooksList(raw: unknown): DailyAvoidBookSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: DailyAvoidBookSummary[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title ?? '').trim().slice(0, 160);
    if (!title) continue;
    const key = normalizeDailyTitleKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      genre: typeof obj.genre === 'string' ? obj.genre.trim().slice(0, 100) : undefined,
      formatStyle:
        typeof obj.formatStyle === 'string' ? obj.formatStyle.trim().slice(0, 60) : undefined,
      themesOrMotifs:
        typeof obj.themesOrMotifs === 'string'
          ? obj.themesOrMotifs.trim().slice(0, 240)
          : undefined,
      synopsis:
        typeof obj.synopsis === 'string' ? obj.synopsis.trim().slice(0, 260) : undefined,
      dateKey:
        typeof obj.dateKey === 'string' ? obj.dateKey.trim().slice(0, 24) : undefined,
    });
    if (out.length >= 120) break;
  }
  return out;
}

function mergeKnownLibraryBooks(extra: DailyAvoidBookSummary[]): void {
  if (extra.length === 0) return;
  const existing = Array.isArray(dailyBookStore.config.knownLibraryBooks)
    ? dailyBookStore.config.knownLibraryBooks
    : [];
  const seen = new Set<string>();
  const merged: DailyAvoidBookSummary[] = [];
  for (const item of [...extra, ...existing]) {
    const key = normalizeDailyTitleKey(item.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 120) break;
  }
  dailyBookStore.config.knownLibraryBooks = merged;
}

function collectAvoidedDailyBooks(
  extraAvoidBooks?: DailyAvoidBookSummary[]
): DailyAvoidBookSummary[] {
  const merged: DailyAvoidBookSummary[] = [];
  const seen = new Set<string>();
  const pushItem = (entry: DailyAvoidBookSummary | null | undefined) => {
    if (!entry?.title?.trim()) return;
    const key = normalizeDailyTitleKey(entry.title);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push({
      title: entry.title.trim().slice(0, 160),
      genre: entry.genre,
      formatStyle: entry.formatStyle,
      themesOrMotifs: entry.themesOrMotifs,
      synopsis: entry.synopsis,
      dateKey: entry.dateKey,
    });
  };

  if (Array.isArray(extraAvoidBooks)) {
    for (const item of extraAvoidBooks) pushItem(item);
  }
  for (const bk of Object.values(dailyBookStore.booksByDate)) {
    if (!bk || typeof bk !== 'object') continue;
    pushItem({
      title: String(bk.title ?? ''),
      genre: typeof bk.genre === 'string' ? bk.genre : undefined,
      formatStyle: typeof bk.formatStyle === 'string' ? bk.formatStyle : undefined,
      themesOrMotifs: typeof bk.themesOrMotifs === 'string' ? bk.themesOrMotifs : undefined,
      synopsis: typeof bk.synopsis === 'string' ? bk.synopsis.slice(0, 260) : undefined,
      dateKey: typeof bk.dailyEditionDateKey === 'string' ? bk.dailyEditionDateKey : undefined,
    });
  }
  for (const h of dailyBookStore.config.history || []) {
    pushItem({
      title: h.title,
      formatStyle: h.formatStyle,
      themesOrMotifs: h.setting,
      synopsis: h.synopsis,
      dateKey: h.dateKey,
    });
  }
  for (const k of dailyBookStore.config.knownLibraryBooks || []) {
    pushItem(k);
  }
  // Include legacy seed lead titles only if history has entries referencing them
  if (dailyBookStore.config.lastBookTitle) {
    pushItem({ title: dailyBookStore.config.lastBookTitle });
  }
  return merged.slice(0, 120);
}

function chooseFreshCreativeLens(
  dateKey: string,
  config: DailyBookConfigRecord,
  resolvedTrack: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>,
  avoidedBooks: DailyAvoidBookSummary[],
  variationNonce: number
): { lens: DailyCreativeLens; preferredFormat: string } {
  const pool = DAILY_CREATIVE_LENSES.filter((l) => l.track === resolvedTrack);
  const candidates = pool.length > 0 ? pool : DAILY_CREATIVE_LENSES;

  const recentSeedIds = new Set(
    (config.history || [])
      .slice(0, Math.max(4, candidates.length - 1))
      .map((h) => String(h.seedId || ''))
      .filter(Boolean)
  );
  const recentCorpus = avoidedBooks
    .slice(0, 20)
    .map((b) => normalizeDailyTitleKey(`${b.title} ${b.themesOrMotifs ?? ''} ${b.synopsis ?? ''}`))
    .join(' ');

  // Score each lens: strongly penalize recently used seedIds & keyword overlaps with past books
  const scored = candidates.map((lens, idx) => {
    let score = 0;
    for (const r of recentSeedIds) {
      if (r.includes(lens.lensId)) score += 100;
    }
    const lensTokens = extractDailyTitleTokens(`${lens.angleTitle} ${lens.settingCue}`);
    for (const tok of lensTokens) {
      if (tok.length >= 5 && recentCorpus.includes(tok)) score += 6;
    }
    // Slight deterministic tie-break spread by date + nonce
    const seedStr = `${dateKey}:${variationNonce}:${lens.lensId}`;
    let h = idx;
    for (let i = 0; i < seedStr.length; i++) {
      h = (h * 33 + seedStr.charCodeAt(i)) >>> 0;
    }
    return { lens, score, tie: h % 17 };
  });

  scored.sort((a, b) => a.score - b.score || a.tie - b.tie);
  const bestPool = scored.slice(0, Math.min(3, scored.length));
  const pickIdx =
    Math.abs((variationNonce + Date.now() % 97)) % Math.max(1, bestPool.length);
  const lens = bestPool[pickIdx].lens;

  const recentFormats = (config.history || [])
    .filter((h) => h.track === resolvedTrack && h.formatStyle)
    .slice(0, 2)
    .map((h) => String(h.formatStyle));
  const freshFormat =
    lens.preferredFormats.find((f) => !recentFormats.includes(f)) ||
    lens.preferredFormats[0] ||
    (lens.personalDevMode ? 'exemplary-treatise' : 'novel-acts');

  return { lens, preferredFormat: freshFormat };
}

function resolveDailyTrackAndLanguage(
  dateKey: string,
  config: DailyBookConfigRecord,
  forceRun: boolean
): { resolvedTrack: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>; language: string } {
  const effectiveTrack =
    config.track === 'multilingual-treatise' ? 'alternating' : config.track;
  let resolvedTrack: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>;

  if (effectiveTrack === 'alternating') {
    const order: Array<Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>> = [
      'personal-dev',
      'oromo-love',
      'oromo-classical',
    ];
    const lastTrack = config.history?.[0]?.track;
    const lastIdx = order.indexOf(
      lastTrack as Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>
    );
    if (lastIdx >= 0) {
      resolvedTrack = order[(lastIdx + 1) % order.length];
    } else {
      let dayHash = 0;
      for (let i = 0; i < dateKey.length; i++) {
        dayHash = (dayHash * 31 + dateKey.charCodeAt(i)) >>> 0;
      }
      resolvedTrack = order[(dayHash + (forceRun ? 1 : 0)) % order.length];
    }
  } else {
    resolvedTrack = effectiveTrack;
  }

  const language =
    config.languagePreference && config.languagePreference !== 'auto'
      ? config.languagePreference
      : 'om';

  return { resolvedTrack, language };
}

function selectDailySeedForDate(
  dateKey: string,
  config: DailyBookConfigRecord
): { blueprint: DailyBookSeedBlueprint; resolvedTrack: DailyBookTrack; language: string } {
  const { resolvedTrack, language } = resolveDailyTrackAndLanguage(dateKey, config, false);
  const candidates = CURATED_DAILY_BLUEPRINTS.filter((b) => b.track === resolvedTrack);
  const pool = candidates.length > 0 ? candidates : CURATED_DAILY_BLUEPRINTS;
  let dayHash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    dayHash = (dayHash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const chosen = pool[dayHash % pool.length];
  return { blueprint: chosen, resolvedTrack, language };
}

function syncDailyQuotaDay(activeKey: string): void {
  const ptDayKey = getPacificDateParts(new Date()).dateKey;
  const sig = activeKey ? activeKey.slice(-6) : '';
  if (dailyQuotaTracker.dateUtc !== ptDayKey || dailyQuotaTracker.keySignature !== sig) {
    dailyQuotaTracker.dateUtc = ptDayKey;
    dailyQuotaTracker.keySignature = sig;
    dailyQuotaTracker.requestsByModel.clear();
    dailyQuotaTracker.observedDailyLimitByModel.clear();
    dailyQuotaTracker.failoversToday = 0;
    dailyQuotaTracker.cacheHitsToday = 0;
    dailyQuotaTracker.quotaErrorsToday = 0;
    exhaustedFreeTierModels.clear();
  }
}

function extractRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  const minSecMatch = msg.match(/(?:retry in|retryDelay["']?\s*[:=]\s*["']?)(\d+)m(\d+(?:\.\d+)?)s/i);
  if (minSecMatch) {
    const mins = Number(minSecMatch[1]) || 0;
    const secs = Number(minSecMatch[2]) || 0;
    const ms = Math.ceil((mins * 60 + secs) * 1000);
    if (ms > 0) return ms;
  }
  const secMatch = msg.match(/(?:retry in|retryDelay["']?\s*[:=]\s*["']?)(\d+(?:\.\d+)?)s/i);
  if (secMatch) {
    const ms = Math.ceil((Number(secMatch[1]) || 0) * 1000);
    if (ms > 0) return ms;
  }
  return null;
}

function extractObservedDailyLimit(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  const limitMatch = msg.match(/(?:limit|quota_limit)["']?\s*[:=]\s*["']?(\d{1,6})/i);
  if (limitMatch) {
    const val = Number(limitMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

type PreferredGeminiModel = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

function normalizePreferredModel(raw: unknown): PreferredGeminiModel | undefined {
  if (raw === 'gemini-4-hydrogen' || raw === 'gemini-3.5-flash-lite') {
    return raw;
  }
  return undefined;
}

function normalizeQuotaStrategy(raw: unknown): QuotaStrategy {
  return raw === 'max-daily' ? 'max-daily' : 'balanced';
}

function resolveTextModelOrder(quotaMode: unknown, preferredModel?: unknown): string[] {
  const explicit = normalizePreferredModel(preferredModel);
  if (explicit === 'gemini-4-hydrogen') {
    return ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  }
  if (explicit === 'gemini-3.5-flash-lite') {
    return ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
  }
  return normalizeQuotaStrategy(quotaMode) === 'max-daily'
    ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
    : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
}

function isFreeTierQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /free_tier|check your plan and billing|quota exceeded for metric|per\s*day/i.test(msg);
}

function isTransient503Error(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('INTERNAL') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('MODEL_ATTEMPT_TIMEOUT') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed')
  );
}

function isRateOrTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    isTransient503Error(err) ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('rate limit') ||
    msg.includes('quota')
  );
}

function createDisconnectSignal(
  res: express.Response
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => res.off('close', onClose),
  };
}

async function briefYieldAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Request aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function callWithModelFallback<T>(
  models: string[],
  runForModel: (model: string, attemptSignal?: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
  onModelSuccess?: (model: string) => void,
  options?: { attemptTimeoutMs?: number }
): Promise<T> {
  const activeKey = process.env.GEMINI_API_KEY ?? '';
  syncDailyQuotaDay(activeKey);
  const now = Date.now();
  for (const [cachedModel, entry] of exhaustedFreeTierModels.entries()) {
    if (entry.key !== activeKey || entry.expiresAt <= now) {
      exhaustedFreeTierModels.delete(cachedModel);
    }
  }

  let candidateModels = models.filter((m) => {
    const entry = exhaustedFreeTierModels.get(m);
    return !entry || entry.key !== activeKey || entry.expiresAt <= now;
  });
  if (candidateModels.length === 0) {
    for (const m of models) exhaustedFreeTierModels.delete(m);
    candidateModels = models;
  }

  let lastErr: unknown;
  for (let i = 0; i < candidateModels.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    const model = candidateModels[i];
    const hasNextModel = i < candidateModels.length - 1;
    const maxTransientAttempts = hasNextModel ? 1 : 3;
    const perAttemptTimeoutMs =
      options?.attemptTimeoutMs ?? (hasNextModel ? 35_000 : 105_000);

    for (let attempt = 0; attempt < maxTransientAttempts; attempt++) {
      const attemptCtrl = new AbortController();
      let timedOut = false;
      const onParentAbort = () => attemptCtrl.abort();
      if (signal) {
        if (signal.aborted) {
          throw new DOMException('Request aborted', 'AbortError');
        }
        signal.addEventListener('abort', onParentAbort, { once: true });
      }
      const timeoutTimer = setTimeout(() => {
        timedOut = true;
        attemptCtrl.abort();
      }, perAttemptTimeoutMs);

      try {
        dailyQuotaTracker.requestsByModel.set(
          model,
          (dailyQuotaTracker.requestsByModel.get(model) ?? 0) + 1
        );
        const result = await Promise.race([
          runForModel(model, attemptCtrl.signal),
          new Promise<never>((_, reject) => {
            attemptCtrl.signal.addEventListener(
              'abort',
              () => {
                if (signal?.aborted) {
                  reject(new DOMException('Request aborted', 'AbortError'));
                } else {
                  reject(
                    new Error(
                      `MODEL_ATTEMPT_TIMEOUT: ${model} did not respond within ${Math.round(perAttemptTimeoutMs / 1000)}s.`
                    )
                  );
                }
              },
              { once: true }
            );
          }),
        ]);
        clearTimeout(timeoutTimer);
        signal?.removeEventListener('abort', onParentAbort);
        onModelSuccess?.(model);
        return result;
      } catch (err) {
        clearTimeout(timeoutTimer);
        signal?.removeEventListener('abort', onParentAbort);

        if (signal?.aborted) {
          throw new DOMException('Request aborted', 'AbortError');
        }

        const effectiveErr = timedOut
          ? new Error(
              `MODEL_ATTEMPT_TIMEOUT: ${model} timed out after ${Math.round(perAttemptTimeoutMs / 1000)}s.`
            )
          : err;
        lastErr = effectiveErr;

        if (
          !timedOut &&
          effectiveErr instanceof Error &&
          effectiveErr.name === 'AbortError'
        ) {
          throw effectiveErr;
        }
        const freeTierExhausted = isFreeTierQuotaError(effectiveErr);
        const errMsg =
          effectiveErr instanceof Error ? effectiveErr.message : String(effectiveErr);
        const rateLimited429 =
          /429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(errMsg);
        const retryDelayMs = extractRetryDelayMs(effectiveErr);
        const observedLimit = extractObservedDailyLimit(effectiveErr);
        if (observedLimit && /per_day|per\s*day|daily|requestsperday/i.test(errMsg)) {
          dailyQuotaTracker.observedDailyLimitByModel.set(model, observedLimit);
        }
        if (freeTierExhausted && activeKey) {
          dailyQuotaTracker.quotaErrorsToday += 1;
          if (!dailyQuotaTracker.observedDailyLimitByModel.has(model)) {
            const reqCount = dailyQuotaTracker.requestsByModel.get(model) ?? 0;
            if (reqCount > 1) {
              dailyQuotaTracker.observedDailyLimitByModel.set(model, reqCount);
            }
          }
          exhaustedFreeTierModels.set(model, {
            key: activeKey,
            expiresAt: Date.now() + Math.max(EXHAUSTED_MODEL_TTL_MS, retryDelayMs ?? 0),
            reason: 'daily-quota',
          });
        } else if (rateLimited429 && activeKey) {
          exhaustedFreeTierModels.set(model, {
            key: activeKey,
            expiresAt: Date.now() + Math.max(60_000, retryDelayMs ?? 0),
            reason: 'rate-limit',
          });
        } else if (timedOut && activeKey) {
          exhaustedFreeTierModels.set(model, {
            key: activeKey,
            expiresAt: Date.now() + 90_000,
            reason: 'rate-limit',
          });
        }
        const canRetryTransient =
          attempt + 1 < maxTransientAttempts &&
          !freeTierExhausted &&
          isRateOrTransientError(effectiveErr);
        if (canRetryTransient) {
          await briefYieldAbortable(attempt === 0 ? 300 : 750, signal);
          continue;
        }
        if (!hasNextModel || !isRateOrTransientError(effectiveErr)) {
          throw effectiveErr;
        }
        dailyQuotaTracker.failoversToday += 1;
        break;
      }
    }
  }
  throw lastErr;
}

function extractApiError(err: unknown): {
  status: number;
  message: string;
  quotaExhausted?: boolean;
} {
  const message =
    err instanceof Error ? err.message : 'Unexpected server error while calling Gemini API.';
  if (err instanceof Error && err.name === 'AbortError') {
    return { status: 499, message: 'Request cancelled by client.' };
  }
  if (message.includes('GEMINI_API_KEY is not configured')) {
    return { status: 400, message };
  }
  const quotaExhausted = isFreeTierQuotaError(err);
  if (message.includes('503') || message.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Gemini AI is temporarily busy due to high demand.',
    };
  }
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      quotaExhausted,
      message: quotaExhausted
        ? 'Gemini API free-tier quota reached for this key. Add a billing-enabled key in Settings > Secrets, or switch to Device / Offline Voice.'
        : 'Gemini API rate limit exceeded upstream.',
    };
  }
  if (
    message.includes('403') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return { status: 500, message };
}

async function startServer() {
  const app = express();
  // Required so Secure + SameSite=None cookies emit properly behind the TLS-terminating reverse proxy.
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100mb' }));
  app.use(cookieParser());

  const OAUTH_SESSION_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };
  const OAUTH_STATE_COOKIE_OPTS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  function readCleanSecret(name: string): string {
    return (process.env[name] ?? '').trim().replace(/^['"]|['"]$/g, '').trim();
  }

  function getGitHubOAuthCreds(): { clientId: string; clientSecret: string } {
    return {
      clientId: readCleanSecret('GITHUB_CLIENT_ID'),
      clientSecret: readCleanSecret('GITHUB_CLIENT_SECRET'),
    };
  }

  // ── GitHub OAuth 2.0 Popup Flow (iframe-safe) ─────────────────────────────
  app.get('/api/auth/github/status', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getGitHubSession(sid);
    const { clientId, clientSecret } = getGitHubOAuthCreds();
    res.json({
      configured: Boolean(clientId && clientSecret),
      appKind: clientId ? (/^Iv/i.test(clientId) ? 'github-app' : 'oauth-app') : null,
      connected: Boolean(session),
      user: session ? session.user : null,
      redirectUri: getRedirectUri('/auth/callback'),
    });
  });

  app.get('/api/auth/github/url', (_req, res) => {
    const { clientId, clientSecret } = getGitHubOAuthCreds();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        ok: false,
        error:
          'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are not configured yet. Add them in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...OAUTH_STATE_COOKIE_OPTS,
      maxAge: 10 * 60 * 1000,
    });
    const isGitHubApp = /^Iv/i.test(clientId);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      state,
    });
    if (!isGitHubApp) {
      params.set('scope', 'repo read:user');
    }
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDesc = typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, OAUTH_STATE_COOKIE_OPTS);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            errorDesc || error || 'Invalid or expired OAuth state.'
          )
        );
      return;
    }

    const { clientId, clientSecret } = getGitHubOAuthCreds();
    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        if (tokenData.error === 'incorrect_client_credentials') {
          res
            .status(400)
            .type('html')
            .send(
              renderOAuthCallbackHtml(
                false,
                'GitHub rejected GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET. Copy a fresh matching Client ID and Client secret from the same GitHub App (or OAuth App) into Settings > Secrets, then retry.'
              )
            );
          return;
        }
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const userResp = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'qubee-fidel-studio',
        },
      });
      if (!userResp.ok) {
        throw new Error('Could not read GitHub profile');
      }
      const userJson = (await userResp.json()) as {
        login?: string;
        name?: string | null;
        avatar_url?: string;
        html_url?: string;
      };
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveGitHubSession(sessionId, tokenData.access_token, {
        login: userJson.login || 'github-user',
        name: userJson.name || userJson.login || 'GitHub User',
        avatarUrl: userJson.avatar_url || '',
        profileUrl: userJson.html_url || 'https://github.com',
      });
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...OAUTH_SESSION_COOKIE_OPTS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      const safeErr =
        err instanceof Error && err.message
          ? `GitHub sign-in failed: ${err.message.slice(0, 140)}`
          : 'GitHub sign-in failed during token exchange.';
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, safeErr));
    }
  });

  app.post('/api/auth/github/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ ok: false, error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteGitHubSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, OAUTH_SESSION_COOKIE_OPTS);
    res.json({ ok: true });
  });

  // ── Safe Project Codebase Explorer, ZIP Bundler & GitHub Deploy ───────────
  const CODEBASE_IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.aistudio']);
  const CODEBASE_TEXT_EXTS = new Set([
    '.ts',
    '.tsx',
    '.js',
    '.jsx',
    '.mjs',
    '.cjs',
    '.json',
    '.css',
    '.html',
    '.md',
    '.yaml',
    '.yml',
    '.rules',
    '.svg',
    '.txt',
  ]);
  const CODEBASE_BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico', '.ttf']);

  function isSensitiveFileName(fileName: string): boolean {
    const lower = fileName.toLowerCase();
    if (lower === '.env.example') return false;
    if (lower === '.env' || lower.startsWith('.env.')) return true;
    if (lower.endsWith('.pem') || lower.endsWith('.key') || lower.endsWith('.p12')) return true;
    if (lower === 'bun.lock' || lower === 'package-lock.json') return true;
    return false;
  }

  function isSafeRelativeCodePath(relPath: string): boolean {
    if (!relPath || relPath.includes('\0') || path.isAbsolute(relPath)) return false;
    const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
    if (normalized.startsWith('..') || normalized.includes('/../')) return false;
    const parts = normalized.split('/');
    if (parts.some((p) => CODEBASE_IGNORED_DIRS.has(p))) return false;
    if (isSensitiveFileName(parts[parts.length - 1] || '')) return false;
    return true;
  }

  function collectProjectFiles(dirRel = ''): Array<{ path: string; size: number; binary: boolean }> {
    const absDir = path.resolve(__dirname, dirRel);
    const out: Array<{ path: string; size: number; binary: boolean }> = [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const entry of entries) {
      if (CODEBASE_IGNORED_DIRS.has(entry.name)) continue;
      if (entry.isSymbolicLink()) continue;
      const childRel = dirRel ? `${dirRel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        out.push(...collectProjectFiles(childRel));
      } else if (entry.isFile()) {
        if (isSensitiveFileName(entry.name)) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const isText = CODEBASE_TEXT_EXTS.has(ext) || entry.name === '.gitignore' || entry.name === '.env.example';
        const isBin = CODEBASE_BINARY_EXTS.has(ext);
        if (!isText && !isBin) continue;
        try {
          const stat = fs.statSync(path.resolve(__dirname, childRel));
          if (stat.size > 2 * 1024 * 1024) continue; // cap 2 MB per file
          out.push({ path: childRel.replace(/\\/g, '/'), size: stat.size, binary: isBin });
        } catch {
          // ignore unreadable files
        }
      }
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  app.get('/api/codebase/tree', (_req, res) => {
    const files = collectProjectFiles();
    const deployTemplates = getGeneratedDeployFiles().map((t) => ({
      path: t.path,
      size: Buffer.byteLength(t.content, 'utf8'),
      binary: false,
      generated: true,
      target: t.target,
      description: t.description,
    }));
    let pkgSummary: {
      name: string;
      version: string;
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    } | null = null;
    try {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'));
      pkgSummary = {
        name: String(pkg.name || 'app'),
        version: String(pkg.version || '0.0.0'),
        scripts: pkg.scripts || {},
        dependencies: pkg.dependencies || {},
        devDependencies: pkg.devDependencies || {},
      };
    } catch {
      pkgSummary = null;
    }
    res.json({
      ok: true,
      fileCount: files.length,
      templateCount: deployTemplates.length,
      files,
      deployTemplates,
      packageSummary: pkgSummary,
    });
  });

  app.get('/api/codebase/file', (req, res) => {
    const rel = typeof req.query['path'] === 'string' ? req.query['path'].trim() : '';
    if (!isSafeRelativeCodePath(rel)) {
      res.status(400).json({ ok: false, error: 'Invalid or restricted file path.' });
      return;
    }

    const template = getGeneratedDeployFiles().find((t) => t.path === rel);
    if (template) {
      res.json({
        ok: true,
        path: template.path,
        generated: true,
        description: template.description,
        content: template.content,
      });
      return;
    }

    const rootDir = path.resolve(__dirname);
    const absPath = path.resolve(rootDir, rel);
    if (!absPath.startsWith(rootDir + path.sep)) {
      res.status(400).json({ ok: false, error: 'Invalid path.' });
      return;
    }
    const ext = path.extname(absPath).toLowerCase();
    if (CODEBASE_BINARY_EXTS.has(ext)) {
      res.json({
        ok: true,
        path: rel,
        generated: false,
        binary: true,
        content: `// Binary asset (${rel}) — included in ZIP exports and GitHub pushes.`,
      });
      return;
    }
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      res.status(404).json({ ok: false, error: 'File not found.' });
      return;
    }
    const stat = fs.statSync(absPath);
    if (stat.size > 512 * 1024) {
      res.json({
        ok: true,
        path: rel,
        generated: false,
        content: `// File is ${(stat.size / 1024).toFixed(0)} KB — download the ZIP bundle to inspect the full file.`,
      });
      return;
    }
    const content = fs.readFileSync(absPath, 'utf8');
    res.json({ ok: true, path: rel, generated: false, content });
  });

  app.get('/api/codebase/export.zip', async (req, res) => {
    const rawTarget = typeof req.query['target'] === 'string' ? req.query['target'].toLowerCase() : 'full';
    const target = ['full', 'pwa', 'vscode', 'render', 'npm'].includes(rawTarget) ? rawTarget : 'full';
    try {
      const zip = new JSZip();
      const projectFiles = collectProjectFiles();
      for (const f of projectFiles) {
        const abs = path.resolve(__dirname, f.path);
        zip.file(f.path, fs.readFileSync(abs));
      }
      for (const tpl of getGeneratedDeployFiles()) {
        const include =
          target === 'full' ||
          tpl.path === 'README-DEPLOY.md' ||
          (target === 'vscode' && tpl.target === 'vscode') ||
          (target === 'render' && (tpl.target === 'render' || tpl.target === 'docker')) ||
          (target === 'npm' && tpl.target === 'npm');
        if (!include) continue;
        zip.file(tpl.path, tpl.content);
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const fileName = `qubee-fidel-studio-${target}.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to package ZIP bundle.',
      });
    }
  });

  app.get('/api/deploy/github/repos', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getGitHubSession(sid);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Connect your GitHub account first.' });
      return;
    }
    try {
      const ghResp = await fetch(
        'https://api.github.com/user/repos?sort=updated&per_page=30&type=owner',
        {
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'qubee-fidel-studio',
          },
        }
      );
      if (!ghResp.ok) {
        throw new Error(`GitHub API HTTP ${ghResp.status}`);
      }
      const repos = (await ghResp.json()) as Array<{
        name: string;
        full_name: string;
        html_url: string;
        private: boolean;
        default_branch: string;
      }>;
      res.json({
        ok: true,
        repos: repos.map((r) => ({
          name: r.name,
          fullName: r.full_name,
          htmlUrl: r.html_url,
          private: r.private,
          defaultBranch: r.default_branch || 'main',
        })),
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not list GitHub repositories.',
      });
    }
  });

  app.post('/api/deploy/github/push', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ ok: false, error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getGitHubSession(sid);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Connect your GitHub account first.' });
      return;
    }

    const body = req.body as {
      repoName?: unknown;
      isPrivate?: unknown;
      commitMessage?: unknown;
    };
    const rawName = typeof body?.repoName === 'string' ? body.repoName.trim() : '';
    const repoName = rawName.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    if (!repoName) {
      res.status(400).json({ ok: false, error: 'Enter a valid GitHub repository name.' });
      return;
    }
    const isPrivate = Boolean(body?.isPrivate);
    const commitMessage =
      typeof body?.commitMessage === 'string' && body.commitMessage.trim()
        ? body.commitMessage.trim().slice(0, 140)
        : 'Deploy Qubee & Fidel Studio with Render, Docker, PWA & VS Code configs';

    const ghHeaders = {
      Authorization: `Bearer ${session.accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'qubee-fidel-studio',
    };

    try {
      const owner = session.user.login;
      let repoResp = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`, {
        headers: ghHeaders,
      });
      let repoJson: { full_name?: string; html_url?: string; default_branch?: string };
      if (repoResp.status === 404) {
        const createResp = await fetch('https://api.github.com/user/repos', {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            name: repoName,
            private: isPrivate,
            auto_init: true,
            description: 'Qubee & Fidel Studio — full-stack multilingual AI, Developer, and Medical Science Studio.',
          }),
        });
        if (!createResp.ok) {
          const errText = await createResp.text();
          throw new Error(`Could not create repository (${createResp.status}): ${errText.slice(0, 180)}`);
        }
        repoJson = (await createResp.json()) as {
          full_name?: string;
          html_url?: string;
          default_branch?: string;
        };
      } else if (repoResp.ok) {
        repoJson = (await repoResp.json()) as {
          full_name?: string;
          html_url?: string;
          default_branch?: string;
        };
      } else {
        throw new Error(`GitHub repository check failed (HTTP ${repoResp.status}).`);
      }

      const fullName = repoJson.full_name || `${owner}/${repoName}`;
      const branch = repoJson.default_branch || 'main';
      const repoUrl = repoJson.html_url || `https://github.com/${fullName}`;

      // Fetch current HEAD ref (bootstrapping completely empty repos via Contents API if 409/404)
      let headSha = '';
      let sawEmptyRepo = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const refResp = await fetch(
          `https://api.github.com/repos/${fullName}/git/ref/heads/${encodeURIComponent(branch)}`,
          { headers: ghHeaders }
        );
        if (refResp.ok) {
          const refData = (await refResp.json()) as { object?: { sha?: string } };
          headSha = refData.object?.sha || '';
          if (headSha) break;
        } else if (refResp.status === 401) {
          res.status(401).json({ ok: false, error: 'GitHub session expired. Please reconnect your GitHub account.' });
          return;
        } else if (refResp.status === 409) {
          sawEmptyRepo = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 700));
      }
      if (!headSha && (sawEmptyRepo || repoResp.ok)) {
        const initContent = Buffer.from(
          '# Qubee & Fidel Studio\n\nBootstrapped by Code & Deploy Studio.\n',
          'utf8'
        ).toString('base64');
        const initResp = await fetch(
          `https://api.github.com/repos/${fullName}/contents/README.md`,
          {
            method: 'PUT',
            headers: ghHeaders,
            body: JSON.stringify({
              message: 'Initialize repository',
              content: initContent,
              branch,
            }),
          }
        );
        if (initResp.ok) {
          const initJson = (await initResp.json()) as { commit?: { sha?: string } };
          headSha = initJson.commit?.sha || '';
        }
      }
      if (!headSha) {
        throw new Error('Repository initialized but HEAD ref is not ready yet. Please click Push again in a moment.');
      }

      const commitResp = await fetch(
        `https://api.github.com/repos/${fullName}/git/commits/${headSha}`,
        { headers: ghHeaders }
      );
      if (!commitResp.ok) throw new Error('Could not read base commit on GitHub.');
      const commitData = (await commitResp.json()) as { tree?: { sha?: string } };
      const baseTreeSha = commitData.tree?.sha;

      // Gather project files + generated deploy configs
      const filesToPush: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }> = [];
      for (const f of collectProjectFiles()) {
        if (f.size > 1024 * 1024) continue; // skip >1MB binary fonts for API push speed; included in ZIP
        const abs = path.resolve(__dirname, f.path);
        if (f.binary) {
          filesToPush.push({
            path: f.path,
            content: fs.readFileSync(abs).toString('base64'),
            encoding: 'base64',
          });
        } else {
          filesToPush.push({
            path: f.path,
            content: fs.readFileSync(abs, 'utf8'),
            encoding: 'utf-8',
          });
        }
      }
      for (const tpl of getGeneratedDeployFiles()) {
        filesToPush.push({
          path: tpl.path,
          content: tpl.content,
          encoding: 'utf-8',
        });
      }

      // Create blobs in small parallel batches
      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
      const batchSize = 8;
      for (let i = 0; i < filesToPush.length; i += batchSize) {
        const batch = filesToPush.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map(async (item) => {
            const blobResp = await fetch(`https://api.github.com/repos/${fullName}/git/blobs`, {
              method: 'POST',
              headers: ghHeaders,
              body: JSON.stringify({ content: item.content, encoding: item.encoding }),
            });
            if (!blobResp.ok) {
              throw new Error(`Blob upload failed for ${item.path} (HTTP ${blobResp.status})`);
            }
            const blobJson = (await blobResp.json()) as { sha?: string };
            if (!blobJson.sha) throw new Error(`Missing blob SHA for ${item.path}`);
            return {
              path: item.path,
              mode: '100644' as const,
              type: 'blob' as const,
              sha: blobJson.sha,
            };
          })
        );
        treeEntries.push(...results);
      }

      const newTreeResp = await fetch(`https://api.github.com/repos/${fullName}/git/trees`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
      });
      if (!newTreeResp.ok) throw new Error('Could not create Git tree on GitHub.');
      const newTree = (await newTreeResp.json()) as { sha?: string };

      const newCommitResp = await fetch(`https://api.github.com/repos/${fullName}/git/commits`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          message: commitMessage,
          tree: newTree.sha,
          parents: [headSha],
        }),
      });
      if (!newCommitResp.ok) throw new Error('Could not create commit on GitHub.');
      const newCommit = (await newCommitResp.json()) as { sha?: string; html_url?: string };

      const updateRefResp = await fetch(
        `https://api.github.com/repos/${fullName}/git/refs/heads/${encodeURIComponent(branch)}`,
        {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: newCommit.sha }),
        }
      );
      if (!updateRefResp.ok) throw new Error('Could not update branch reference on GitHub.');

      res.json({
        ok: true,
        repoUrl,
        fullName,
        branch,
        filesPushed: treeEntries.length,
        commitSha: newCommit.sha,
        commitUrl: newCommit.html_url,
        renderDeployUrl: `https://render.com/deploy?repo=${encodeURIComponent(repoUrl)}`,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'GitHub deployment failed.',
      });
    }
  });

  function parseConfiguredOllamaEnvUrl(): string | null {
    const raw = (process.env.OLLAMA_BASE_URL ?? '').trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    } catch {
      return null;
    }
  }

  function pickPreferredOllamaModel(models: string[]): string {
    const priorityPrefixes = [
      'llama3.2',
      'llama3.1',
      'llama3',
      'qwen2.5',
      'qwen3',
      'gemma3',
      'gemma2',
      'mistral',
    ];
    for (const prefix of priorityPrefixes) {
      const match = models.find((m) => m.toLowerCase().startsWith(prefix));
      if (match) return match;
    }
    return models[0] || '';
  }

  async function probeOllamaTagsSafe(
    baseUrl: string,
    timeoutMs = 1200
  ): Promise<string[] | null> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const upstream = await fetch(`${baseUrl}/api/tags`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        redirect: 'manual',
        signal: ctrl.signal,
      });
      if (!upstream.ok) return null;
      const data = (await upstream.json()) as {
        models?: Array<{ name?: string; model?: string }>;
      };
      const rawModels = Array.isArray(data.models) ? data.models : [];
      return rawModels.map((m) => String(m.name || m.model || '').trim()).filter(Boolean);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      hasOllamaEnv: Boolean(parseConfiguredOllamaEnvUrl()),
    });
  });

  const PUBMED_TOPIC_QUERIES: Record<string, string> = {
    breakthroughs:
      '("breakthrough"[Title/Abstract] OR "phase 3"[Title/Abstract] OR "randomized controlled trial"[Publication Type]) AND ("NEJM"[Journal] OR "Lancet"[Journal] OR "Nature Medicine"[Journal] OR "JAMA"[Journal])',
    medicine:
      '("internal medicine"[MeSH Terms] OR "clinical practice guideline"[Publication Type]) AND ("systematic review"[Publication Type] OR "randomized controlled trial"[Publication Type])',
    pharmacy:
      '("pharmacology"[MeSH Terms] OR "pharmacotherapy"[Title/Abstract] OR "antimicrobial stewardship"[Title/Abstract]) AND ("review"[Publication Type] OR "guideline"[Publication Type])',
    laboratory:
      '("clinical laboratory techniques"[MeSH Terms] OR "molecular diagnostic techniques"[MeSH Terms] OR "biomarkers"[Title/Abstract]) AND "diagnostic"[Title/Abstract]',
    midwifery:
      '("midwifery"[MeSH Terms] OR "postpartum hemorrhage"[Title/Abstract] OR "preeclampsia"[Title/Abstract] OR "maternal health"[Title/Abstract])',
    radiology:
      '("radiology"[MeSH Terms] OR "diagnostic imaging"[MeSH Terms] OR "photon-counting CT"[Title/Abstract] OR "radiography"[Title/Abstract])',
  };

  interface PubMedArticleSummary {
    pmid: string;
    title: string;
    journal: string;
    pubDate: string;
    authors: string[];
    url: string;
  }

  const pubmedCache = new Map<
    string,
    { expiresAt: number; fetchedAt: string; articles: PubMedArticleSummary[] }
  >();

  app.get('/api/medical/pubmed-updates', async (req, res) => {
    const rawTopic = typeof req.query.topic === 'string' ? req.query.topic.toLowerCase().trim() : 'breakthroughs';
    const topic = rawTopic in PUBMED_TOPIC_QUERIES ? rawTopic : 'breakthroughs';
    const rawCustom = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const safeCustom = rawCustom.replace(/[^\p{L}\p{N}\s\-+()/.,:"]/gu, '').trim();
    const term = safeCustom || PUBMED_TOPIC_QUERIES[topic];
    const cacheKey = `${topic}::${safeCustom.toLowerCase()}`;

    const cached = pubmedCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        ok: true,
        topic,
        query: safeCustom || undefined,
        fetchedAt: cached.fetchedAt,
        cached: true,
        articles: cached.articles,
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const searchUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi');
      searchUrl.searchParams.set('db', 'pubmed');
      searchUrl.searchParams.set('retmode', 'json');
      searchUrl.searchParams.set('sort', 'date');
      searchUrl.searchParams.set('retmax', '9');
      searchUrl.searchParams.set('term', term);

      const searchResp = await fetch(searchUrl.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!searchResp.ok) {
        throw new Error(`PubMed search HTTP ${searchResp.status}`);
      }
      const searchJson = (await searchResp.json()) as {
        esearchresult?: { idlist?: string[] };
      };
      const idList = (searchJson.esearchresult?.idlist ?? []).filter((id) => /^\d+$/.test(id)).slice(0, 9);

      if (idList.length === 0) {
        res.json({
          ok: true,
          topic,
          query: safeCustom || undefined,
          fetchedAt: new Date().toISOString(),
          cached: false,
          articles: [],
        });
        return;
      }

      const sumUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi');
      sumUrl.searchParams.set('db', 'pubmed');
      sumUrl.searchParams.set('retmode', 'json');
      sumUrl.searchParams.set('id', idList.join(','));

      const sumResp = await fetch(sumUrl.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!sumResp.ok) {
        throw new Error(`PubMed summary HTTP ${sumResp.status}`);
      }
      const sumJson = (await sumResp.json()) as {
        result?: Record<
          string,
          {
            uid?: string;
            title?: string;
            fulljournalname?: string;
            source?: string;
            pubdate?: string;
            authors?: Array<{ name?: string }>;
          }
        >;
      };

      const articles: PubMedArticleSummary[] = idList
        .map((id) => {
          const item = sumJson.result?.[id];
          if (!item || !item.title) return null;
          const cleanTitle = item.title.replace(/<[^>]+>/g, '').trim();
          const authors = (item.authors ?? [])
            .map((a) => (typeof a.name === 'string' ? a.name.trim() : ''))
            .filter(Boolean)
            .slice(0, 4);
          return {
            pmid: id,
            title: cleanTitle,
            journal: item.fulljournalname || item.source || 'PubMed',
            pubDate: item.pubdate || '',
            authors,
            url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
          };
        })
        .filter((a): a is PubMedArticleSummary => a !== null);

      const fetchedAt = new Date().toISOString();
      pubmedCache.set(cacheKey, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        fetchedAt,
        articles,
      });

      res.json({
        ok: true,
        topic,
        query: safeCustom || undefined,
        fetchedAt,
        cached: false,
        articles,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'PubMed timed out. Please try again or open PubMed directly.'
            : 'Live PubMed feed is temporarily unreachable.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  const ALLOWED_LAB_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]);

  const LAB_INTERPRETATION_SCHEMA = {
    type: 'object',
    properties: {
      reportTitle: { type: 'string', description: 'Concise report title naming detected panel(s).' },
      specimenAndDate: {
        type: 'string',
        description: 'Specimen type, collection/report date, and lab name if visible; otherwise "Not specified".',
      },
      overallStatus: {
        type: 'string',
        enum: ['Normal', 'Borderline / Attention', 'Abnormal — Prompt Review', 'Critical — Urgent Action'],
        description: 'Overall clinical triage summary.',
      },
      executiveSummary: {
        type: 'string',
        description: 'Concise evidence-based overview explaining the main findings in clear clinical and patient-accessible language.',
      },
      criticalAlerts: {
        type: 'array',
        items: { type: 'string' },
        description: 'Any critical or urgent values requiring immediate clinical escalation. Empty array if none.',
      },
      analytes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            panel: { type: 'string' },
            name: { type: 'string' },
            value: { type: 'string' },
            unit: { type: 'string' },
            referenceRange: { type: 'string' },
            flag: {
              type: 'string',
              enum: ['Normal', 'Low', 'High', 'Critical Low', 'Critical High', 'Abnormal', 'Indeterminate'],
            },
            clinicalMeaning: {
              type: 'string',
              description: 'Concise evidence-based meaning of this result in context.',
            },
          },
          required: ['panel', 'name', 'value', 'unit', 'referenceRange', 'flag', 'clinicalMeaning'],
        },
      },
      systemInterpretations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            system: {
              type: 'string',
              description: 'Organ system or panel (e.g., Hematology, Renal, Hepatic, Metabolic, Thyroid, Microbiology).',
            },
            patternSummary: { type: 'string' },
            differentialConsiderations: {
              type: 'array',
              items: { type: 'string' },
            },
            guidelineBasis: {
              type: 'string',
              description: 'Relevant authoritative guideline or criteria (e.g., WHO, KDIGO, ADA, ASH, CLSI, NICE).',
            },
          },
          required: ['system', 'patternSummary', 'differentialConsiderations', 'guidelineBasis'],
        },
      },
      recommendedNextSteps: {
        type: 'array',
        items: { type: 'string' },
        description: 'Evidence-based confirmatory tests, repeat intervals, or clinician follow-up questions.',
      },
      preAnalyticalAndLimitations: {
        type: 'array',
        items: { type: 'string' },
        description: 'Illegible fields, missing units/ranges, potential pre-analytical interference (e.g., hemolysis, fasting status), and clinical caveats.',
      },
      references: {
        type: 'array',
        items: { type: 'string' },
        description: 'Concise authoritative clinical guideline or textbook references supporting the interpretation (no invented PMIDs or fabricated URLs).',
      },
    },
    required: [
      'reportTitle',
      'specimenAndDate',
      'overallStatus',
      'executiveSummary',
      'criticalAlerts',
      'analytes',
      'systemInterpretations',
      'recommendedNextSteps',
      'preAnalyticalAndLimitations',
      'references',
    ],
  };

  app.post('/api/medical/interpret-lab', async (req, res) => {
    const body = req.body as {
      mimeType?: unknown;
      base64Data?: unknown;
      fileName?: unknown;
      clinicalContext?: unknown;
      language?: unknown;
    };

    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    if (!ALLOWED_LAB_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        ok: false,
        error: 'Upload a valid laboratory report image (PNG, JPG, WebP) or PDF file.',
      });
      return;
    }

    const rawBase64 = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';
    const cleanedBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop()!.trim() : rawBase64;
    if (!cleanedBase64 || cleanedBase64.length < 32) {
      res.status(400).json({
        ok: false,
        error: 'The uploaded file appears empty. Please select a clear lab report image or PDF.',
      });
      return;
    }

    const approxBytes = Math.floor((cleanedBase64.length * 3) / 4);
    if (approxBytes > 15 * 1024 * 1024) {
      res.status(413).json({
        ok: false,
        error: 'File is too large (max 15 MB). Please compress or upload a smaller scan/PDF.',
      });
      return;
    }

    const fileName =
      typeof body?.fileName === 'string' ? body.fileName.trim().slice(0, 120) : 'lab-report';
    const clinicalContext =
      typeof body?.clinicalContext === 'string' ? body.clinicalContext.trim().slice(0, 1000) : '';
    const outputLang =
      typeof body?.language === 'string' ? body.language.trim().slice(0, 40) : 'English';

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(503).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = `You are a careful, evidence-based clinical laboratory scientist and internal medicine reference specialist.
Your task is to accurately transcribe and interpret the uploaded laboratory report (image or PDF) in a structured, evidence-based format for educational and clinical-decision-support presentation.

Strict accuracy & safety rules:
1. Transcribe ONLY values, units, and reference intervals actually visible in the document. If a value, unit, or range is illegible or missing, explicitly state "Illegible" or "Not shown" in the field and mention it in preAnalyticalAndLimitations. NEVER fabricate or guess numbers.
2. Flag every analyte accurately against the laboratory's printed reference range first (or note clearly if using standard adult intervals when none are printed).
3. Identify critical/panic values immediately in criticalAlerts (e.g., severe hyperkalemia/hypokalemia, severe hypoglycemia, marked hyponatremia, critical hemoglobin/platelets, severe acidosis, positive sterile-site Gram stain/blood culture, critical troponin).
4. Provide pattern-based, organ-system evidence-based interpretation with balanced differential considerations (do NOT state a definitive medical diagnosis).
5. Reference real, established authoritative clinical guidelines by name (e.g., WHO, KDIGO, ADA Standards of Care, ASH, CLSI, ESC/AHA, NICE, ATA, EASL). NEVER invent fake PMIDs, DOIs, or fake URLs.
6. Note pre-analytical confounders where applicable (e.g., hemolysis, fasting vs non-fasting, pregnancy/trimester adjustments, pediatric vs adult ranges, anticoagulants, specimen timing).
7. Write the interpretation clearly in ${outputLang}. Use neutral, accurate, structured clinical language.`;

    const promptText = [
      `Analyze the uploaded laboratory report file "${fileName}".`,
      clinicalContext
        ? `Optional de-identified clinical context provided by user: ${clinicalContext}`
        : 'No additional patient clinical context was provided — note that age, sex, pregnancy status, symptoms, and medications affect interpretation.',
      'Return the structured JSON evidence-based interpretation.',
    ].join('\n\n');

    const mediaBlock =
      mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: 'application/pdf' as const, data: cleanedBase64 }
        : { type: 'image' as const, mime_type: mimeType, data: cleanedBase64 };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [mediaBlock, { type: 'text', text: promptText }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LAB_INTERPRETATION_SCHEMA,
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({
          ok: false,
          error: 'The model returned an empty interpretation. Please try a clearer image or PDF.',
        });
        return;
      }

      const interpretation = JSON.parse(rawJson) as Record<string, unknown>;
      res.json({
        ok: true,
        analyzedAt: new Date().toISOString(),
        fileName,
        interpretation,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lab interpretation failed.';
      const status =
        /429|RESOURCE_EXHAUSTED|quota/i.test(msg)
          ? 429
          : /403|PERMISSION_DENIED|API_KEY_INVALID|401/i.test(msg)
            ? 403
            : 502;
      res.status(status).json({
        ok: false,
        error:
          status === 429
            ? 'API quota reached. Please retry shortly or select a billing-enabled key in Settings > Secrets.'
            : status === 403
              ? 'Please check your API key in Settings > Secrets.'
              : `Could not interpret laboratory report: ${msg}`,
      });
    }
  });

  const COURSE_CHAPTER_SCHEMA = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      readMinutes: { type: 'number' },
      objectives: { type: 'array', items: { type: 'string' } },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            body: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' } },
            pearl: { type: 'string' },
          },
          required: ['heading', 'body'],
        },
      },
      caseStudy: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          presentation: { type: 'string' },
          reasoning: { type: 'string' },
          takeaway: { type: 'string' },
        },
        required: ['title', 'presentation', 'reasoning', 'takeaway'],
      },
      reviewQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
          },
          required: ['question', 'answer'],
        },
      },
    },
    required: ['title', 'readMinutes', 'objectives', 'sections', 'caseStudy', 'reviewQuestions'],
  };

  app.post('/api/medical/generate-course-chapter', async (req, res) => {
    const body = req.body as {
      courseCode?: unknown;
      courseTitle?: unknown;
      discipline?: unknown;
      topic?: unknown;
      bookTitle?: unknown;
      editionStyle?: unknown;
      existingChapterTitles?: unknown;
      chapterNumber?: unknown;
    };

    const courseTitle = typeof body?.courseTitle === 'string' ? body.courseTitle.trim().slice(0, 240) : '';
    const discipline = typeof body?.discipline === 'string' ? body.discipline.trim().slice(0, 60) : '';
    const topic = typeof body?.topic === 'string' ? body.topic.trim().slice(0, 500) : '';
    const courseCode = typeof body?.courseCode === 'string' ? body.courseCode.trim().slice(0, 40) : '';
    const bookTitle = typeof body?.bookTitle === 'string' ? body.bookTitle.trim().slice(0, 200) : 'Studio Textbook';
    const editionStyle = typeof body?.editionStyle === 'string' ? body.editionStyle.trim().slice(0, 500) : 'Clear university textbook style';
    const existingTitles = Array.isArray(body?.existingChapterTitles)
      ? body.existingChapterTitles.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(-200)
      : [];
    const parsedNum = Number(body?.chapterNumber);
    const chapterNumber = Number.isFinite(parsedNum) && parsedNum >= 1
      ? Math.floor(parsedNum)
      : existingTitles.length + 1;

    if (!courseTitle || !discipline) {
      res.status(400).json({ ok: false, error: 'Course title and discipline are required.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = `You are a senior university professor writing a detailed, evidence-based health-sciences textbook chapter for ${discipline} (${courseCode}: ${courseTitle}).
Adopt the pedagogical voice of this chosen reading edition: "${bookTitle}" — ${editionStyle}.

Quality & accuracy requirements:
- Write 3 to 4 substantive, deeply explanatory sections (each body 110–180 words of clear, accurate university textbook prose with practical bullets and high-yield clinical/bench pearls).
- Include 3 to 4 measurable learning objectives.
- Include 1 realistic worked case study with clear clinical/laboratory reasoning and takeaway.
- Include 3 self-assessment review questions with concise accurate answers.
- Cite only real, established guidelines by name (WHO, NICE, CLSI, ESC/AHA, ADA, FIGO, ACR, Surviving Sepsis, etc.) — NEVER fabricate PMIDs, DOIs, or URLs.
- Avoid duplicating existing chapters.`;

    const promptText = [
      `Write Chapter ${chapterNumber} for "${courseTitle}" (${discipline}).`,
      topic ? `Specific requested chapter topic: ${topic}` : 'Choose the next essential required curriculum topic not yet covered below.',
      existingTitles.length > 0 ? `Existing chapters to avoid repeating:\n- ${existingTitles.join('\n- ')}` : '',
      'Return strictly valid JSON matching the schema.',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: promptText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COURSE_CHAPTER_SCHEMA,
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ ok: false, error: 'Model returned an empty chapter. Please try again.' });
        return;
      }

      const cleanedJson = rawJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
      const safeObjectives = Array.isArray(parsed.objectives)
        ? parsed.objectives.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const safeSections = Array.isArray(parsed.sections)
        ? parsed.sections.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        : [];
      const safeQuestions = Array.isArray(parsed.reviewQuestions)
        ? parsed.reviewQuestions.filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
        : [];

      if (safeSections.length === 0) {
        res.status(502).json({ ok: false, error: 'Model returned an incomplete chapter. Please try again.' });
        return;
      }

      res.json({
        ok: true,
        chapter: {
          ...parsed,
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : `Chapter ${chapterNumber}`,
          readMinutes: Math.max(5, Math.min(60, Number(parsed.readMinutes) || 12)),
          objectives: safeObjectives,
          sections: safeSections,
          reviewQuestions: safeQuestions,
          id: `gen_${Date.now().toString(36)}_${chapterNumber}`,
          number: chapterNumber,
          isGenerated: true,
          bookEditionLabel: bookTitle,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chapter generation failed.';
      const status =
        /429|RESOURCE_EXHAUSTED|quota/i.test(msg)
          ? 429
          : /403|PERMISSION_DENIED|API_KEY_INVALID|401/i.test(msg)
            ? 403
            : 502;
      res.status(status).json({
        ok: false,
        error:
          status === 429
            ? 'API quota reached. Retry shortly or select a billing-enabled key in Settings > Secrets.'
            : status === 403
              ? 'Please check your API key in Settings > Secrets.'
              : `Could not generate chapter: ${msg}`,
      });
    }
  });

  app.get('/api/ai/quota-status', (_req, res) => {
    const activeKey = process.env.GEMINI_API_KEY ?? '';
    syncDailyQuotaDay(activeKey);
    const now = Date.now();
    const resetInfo = getPacificResetInfo(now);
    const poolModels = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    const models = poolModels.map((model) => {
      const cooldown = exhaustedFreeTierModels.get(model);
      const isCoolingDown =
        Boolean(cooldown) && cooldown!.key === activeKey && cooldown!.expiresAt > now;
      const requestsToday = dailyQuotaTracker.requestsByModel.get(model) ?? 0;
      const observedLimit = dailyQuotaTracker.observedDailyLimitByModel.get(model);
      const dailyLimit = observedLimit ?? ESTIMATED_FREE_TIER_RPD[model] ?? 250;
      const cooldownRemainingSec = isCoolingDown
        ? Math.max(0, Math.ceil((cooldown!.expiresAt - now) / 1000))
        : 0;
      return {
        model,
        requestsToday,
        dailyLimit,
        limitSource: observedLimit ? ('observed' as const) : ('estimated' as const),
        remainingToday: Math.max(0, dailyLimit - requestsToday),
        status: isCoolingDown ? ('cooldown' as const) : ('ready' as const),
        cooldownReason: isCoolingDown ? cooldown!.reason : undefined,
        cooldownRemainingSec,
        resumeAtIso: isCoolingDown ? new Date(cooldown!.expiresAt).toISOString() : null,
      };
    });

    res.json({
      hasGeminiKey: Boolean(activeKey),
      dateUtc: dailyQuotaTracker.dateUtc,
      ptDateKey: resetInfo.ptDateKey,
      nextDailyResetIso: resetInfo.nextDailyResetIso,
      dailyResetRemainingSec: resetInfo.dailyResetRemainingSec,
      failoversToday: dailyQuotaTracker.failoversToday,
      cacheHitsToday: dailyQuotaTracker.cacheHitsToday,
      quotaErrorsToday: dailyQuotaTracker.quotaErrorsToday,
      models,
    });
  });

  app.post('/api/ai/reset-quota-cache', (_req, res) => {
    exhaustedFreeTierModels.clear();
    res.json({ ok: true, message: 'All Gemini model quota pools reset to ready.' });
  });

  function buildDailyBookStatusPayload() {
    const resetInfo = getPacificResetInfo(Date.now());
    const todayDateKey = resetInfo.ptDateKey;
    const todayBook =
      dailyBookStore.booksByDate[todayDateKey] ??
      (dailyBookStore.config.lastRunDateKey === todayDateKey && dailyBookStore.config.lastBookId
        ? dailyBookStore.booksByDate[dailyBookStore.config.lastRunDateKey] ?? null
        : null);
    const activeDraft = dailyBookStore.draftsByDate[todayDateKey] ?? null;
    const activeDraftSummary = activeDraft
      ? {
          dateKey: activeDraft.dateKey,
          blueprintSeedId: activeDraft.blueprintSeedId,
          resolvedTrack: activeDraft.resolvedTrack,
          language: activeDraft.language,
          targetPages: activeDraft.targetPages,
          title: activeDraft.title,
          completedCount: Array.isArray(activeDraft.completedChapters)
            ? activeDraft.completedChapters.length
            : 0,
          plannedCount: Array.isArray(activeDraft.plannedChapters)
            ? activeDraft.plannedChapters.length
            : 0,
          plannedPagesSoFar: Number(activeDraft.plannedPagesSoFar ?? 0),
          volumeNumber: Number(activeDraft.volumeNumber ?? 0),
          updatedAtIso: activeDraft.updatedAtIso,
        }
      : null;
    return {
      config: {
        ...dailyBookStore.config,
        autoPublishToCloud: dailyBookStore.config.autoPublishToCloud !== false,
      },
      todayDateKey,
      nextResetIso: resetInfo.nextDailyResetIso,
      resetRemainingSec: resetInfo.dailyResetRemainingSec,
      isGeneratingToday: Boolean(dailyBookRuntime.inFlightPromise),
      activeStatusMessage: dailyBookRuntime.activeStatusMessage,
      activeProgress: dailyBookRuntime.activeProgress,
      activeDraftSummary,
      todayBook: todayBook ?? null,
    };
  }

  app.get('/api/ai/daily-book', (_req, res) => {
    res.json(buildDailyBookStatusPayload());
  });

  app.get('/api/ai/daily-book/checkpoint', (req, res) => {
    const requestedDate =
      typeof req.query.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateKey.trim())
        ? req.query.dateKey.trim()
        : getPacificResetInfo(Date.now()).ptDateKey;
    res.json({
      dateKey: requestedDate,
      draft: dailyBookStore.draftsByDate[requestedDate] ?? null,
      todayBook: dailyBookStore.booksByDate[requestedDate] ?? null,
    });
  });

  app.post('/api/ai/daily-book/restore', (req, res) => {
    const body = (req.body ?? {}) as {
      draft?: Partial<DailyBookDraftCheckpoint> | null;
      todayBook?: Record<string, unknown> | null;
      avoidBooks?: unknown;
    };
    const extraAvoid = sanitizeAvoidBooksList(body.avoidBooks);
    if (extraAvoid.length > 0) {
      mergeKnownLibraryBooks(extraAvoid);
    }
    const resetInfo = getPacificResetInfo(Date.now());
    const currentDateKey = resetInfo.ptDateKey;
    let restoredBook = false;
    let restoredDraft = false;

    if (body.todayBook && typeof body.todayBook === 'object') {
      const bk = body.todayBook;
      const bkDateKey =
        typeof bk.dailyEditionDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bk.dailyEditionDateKey)
          ? bk.dailyEditionDateKey
          : currentDateKey;
      const bkId = typeof bk.id === 'string' ? bk.id.trim().slice(0, 120) : '';
      const bkTitle = typeof bk.title === 'string' ? bk.title.trim().slice(0, 240) : '';
      const bkChapters = Array.isArray(bk.chapters) ? bk.chapters.slice(0, 200) : [];

      if (!bkId || !bkTitle || bkChapters.length === 0) {
        res.status(400).json({ error: 'Invalid todayBook restore payload.' });
        return;
      }

      mergeKnownLibraryBooks([
        {
          title: bkTitle,
          genre: typeof bk.genre === 'string' ? bk.genre : undefined,
          formatStyle: typeof bk.formatStyle === 'string' ? bk.formatStyle : undefined,
          themesOrMotifs: typeof bk.themesOrMotifs === 'string' ? bk.themesOrMotifs : undefined,
          synopsis: typeof bk.synopsis === 'string' ? bk.synopsis.slice(0, 260) : undefined,
          dateKey: bkDateKey,
        },
      ]);

      if (!dailyBookStore.booksByDate[bkDateKey]) {
        const nowIso = new Date().toISOString();
        dailyBookStore.booksByDate[bkDateKey] = {
          ...bk,
          id: bkId,
          title: bkTitle,
          chapters: bkChapters,
          dailyEditionDateKey: bkDateKey,
          updatedAt: typeof bk.updatedAt === 'string' ? bk.updatedAt : nowIso,
        };
        delete dailyBookStore.draftsByDate[bkDateKey];
        if (bkDateKey === currentDateKey) {
          dailyBookStore.config.lastRunDateKey = bkDateKey;
          dailyBookStore.config.lastBookId = bkId;
          dailyBookStore.config.lastBookTitle = bkTitle;
          dailyBookStore.config.lastGeneratedAtIso =
            typeof bk.createdAt === 'string' ? bk.createdAt : nowIso;
          dailyBookStore.config.lastError = null;
          dailyBookStore.config.history = [
            {
              dateKey: bkDateKey,
              bookId: bkId,
              title: bkTitle,
              track: (typeof bk.dailyEditionTrack === 'string'
                ? bk.dailyEditionTrack
                : 'alternating') as DailyBookTrack,
              language: typeof bk.language === 'string' ? bk.language : 'om',
              formatStyle: typeof bk.formatStyle === 'string' ? bk.formatStyle : undefined,
              setting:
                typeof bk.themesOrMotifs === 'string'
                  ? bk.themesOrMotifs.slice(0, 140)
                  : undefined,
              synopsis:
                typeof bk.synopsis === 'string' ? bk.synopsis.slice(0, 220) : undefined,
              createdAtIso: typeof bk.createdAt === 'string' ? bk.createdAt : nowIso,
            },
            ...dailyBookStore.config.history.filter((h) => h.dateKey !== bkDateKey),
          ].slice(0, 120);
        }
        restoredBook = true;
      }
    }

    if (body.draft && typeof body.draft === 'object') {
      const dr = body.draft;
      const drDateKey =
        typeof dr.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dr.dateKey)
          ? dr.dateKey
          : '';
      const drCompleted = Array.isArray(dr.completedChapters)
        ? dr.completedChapters.slice(0, 200)
        : null;
      const drPlanned = Array.isArray(dr.plannedChapters)
        ? dr.plannedChapters.slice(0, 200)
        : null;

      if (!drDateKey || !drCompleted || !drPlanned) {
        res.status(400).json({ error: 'Invalid draft restore payload.' });
        return;
      }

      const existingCompletedLen =
        dailyBookStore.draftsByDate[drDateKey]?.completedChapters?.length ?? -1;

      if (
        !dailyBookStore.booksByDate[drDateKey] &&
        !dailyBookRuntime.inFlightPromise &&
        drCompleted.length > existingCompletedLen
      ) {
        const synopsisStr = typeof dr.synopsis === 'string' ? dr.synopsis : '';
        dailyBookStore.draftsByDate[drDateKey] = {
          dateKey: drDateKey,
          blueprintSeedId:
            typeof dr.blueprintSeedId === 'string' && dr.blueprintSeedId
              ? dr.blueprintSeedId.slice(0, 120)
              : 'pd-guddina-sammuu-om',
          resolvedTrack: (typeof dr.resolvedTrack === 'string'
            ? dr.resolvedTrack
            : 'alternating') as DailyBookTrack,
          language: typeof dr.language === 'string' ? dr.language : 'om',
          targetPages: Math.max(
            MIN_DAILY_BOOK_PAGES,
            Math.min(500, Number(dr.targetPages || DEFAULT_DAILY_BOOK_PAGES))
          ),
          title: typeof dr.title === 'string' ? dr.title.slice(0, 240) : '',
          subtitle: typeof dr.subtitle === 'string' ? dr.subtitle.slice(0, 360) : '',
          synopsis: synopsisStr,
          characterCast: Array.isArray(dr.characterCast) ? dr.characterCast.slice(0, 30) : [],
          plannedChapters: drPlanned,
          completedChapters: drCompleted,
          previousSummary:
            typeof dr.previousSummary === 'string' ? dr.previousSummary : synopsisStr,
          plannedPagesSoFar:
            typeof dr.plannedPagesSoFar === 'number' && Number.isFinite(dr.plannedPagesSoFar)
              ? dr.plannedPagesSoFar
              : estimateBookFormattedPagesServer(drCompleted, synopsisStr),
          volumeNumber:
            typeof dr.volumeNumber === 'number' && Number.isFinite(dr.volumeNumber)
              ? dr.volumeNumber
              : 1,
          updatedAtIso:
            typeof dr.updatedAtIso === 'string' ? dr.updatedAtIso : new Date().toISOString(),
        };
        dailyBookRuntime.nextAutoRetryAtMs = 0;
        restoredDraft = true;
      }
    }

    if (restoredBook || restoredDraft || extraAvoid.length > 0) {
      saveDailyBookStore();
    }

    res.json({
      ok: true,
      restoredBook,
      restoredDraft,
      ...buildDailyBookStatusPayload(),
    });
  });

  app.post('/api/ai/daily-book/config', (req, res) => {
    const body = req.body ?? {};
    const validTracks: DailyBookTrack[] = [
      'alternating',
      'personal-dev',
      'oromo-love',
      'oromo-classical',
      'multilingual-treatise',
    ];
    const validLangPrefs = ['auto', 'om', 'am', 'ti', 'sid', 'wal', 'aa', 'en', 'trilingual'];

    if (typeof body.enabled === 'boolean') {
      dailyBookStore.config.enabled = body.enabled;
    }
    if (typeof body.track === 'string' && validTracks.includes(body.track as DailyBookTrack)) {
      dailyBookStore.config.track =
        body.track === 'multilingual-treatise'
          ? 'alternating'
          : (body.track as DailyBookTrack);
    }
    if (
      typeof body.languagePreference === 'string' &&
      validLangPrefs.includes(body.languagePreference)
    ) {
      dailyBookStore.config.languagePreference =
        body.languagePreference === 'auto'
          ? 'om'
          : (body.languagePreference as DailyBookConfigRecord['languagePreference']);
    }
    if (typeof body.targetPages === 'number' && Number.isFinite(body.targetPages)) {
      dailyBookStore.config.targetPages = Math.max(
        MIN_DAILY_BOOK_PAGES,
        Math.min(500, Math.round(body.targetPages))
      );
    }
    const prefModel = normalizePreferredModel(body.preferredModel);
    if (prefModel) {
      dailyBookStore.config.preferredModel = prefModel;
    }
    if (body.quotaMode === 'max-daily' || body.quotaMode === 'balanced') {
      dailyBookStore.config.quotaMode = body.quotaMode;
    }
    if (typeof body.autoPublishToCloud === 'boolean') {
      dailyBookStore.config.autoPublishToCloud = body.autoPublishToCloud;
    }
    saveDailyBookStore();

    if (dailyBookStore.config.enabled && process.env.GEMINI_API_KEY) {
      void maybeRunScheduledDailyBook();
    }
    res.json(buildDailyBookStatusPayload());
  });

  app.post('/api/ai/daily-book/trigger', async (req, res) => {
    const force = Boolean(req.body?.force);
    const wait = req.body?.wait !== false;
    const extraAvoidBooks = sanitizeAvoidBooksList(req.body?.avoidBooks);
    if (extraAvoidBooks.length > 0) {
      mergeKnownLibraryBooks(extraAvoidBooks);
    }
    try {
      const resetInfo = getPacificResetInfo(Date.now());
      const todayDateKey = resetInfo.ptDateKey;
      const existingToday = dailyBookStore.booksByDate[todayDateKey];
      if (existingToday && !force) {
        if (extraAvoidBooks.length > 0) saveDailyBookStore();
        res.json({
          started: false,
          alreadyReady: true,
          ...buildDailyBookStatusPayload(),
        });
        return;
      }
      if (force) {
        // Record existing today's title before discarding draft so Bonus Editions NEVER repeat it
        if (existingToday && typeof existingToday.title === 'string' && existingToday.title.trim()) {
          mergeKnownLibraryBooks([
            {
              title: existingToday.title,
              genre: typeof existingToday.genre === 'string' ? existingToday.genre : undefined,
              formatStyle:
                typeof existingToday.formatStyle === 'string' ? existingToday.formatStyle : undefined,
              themesOrMotifs:
                typeof existingToday.themesOrMotifs === 'string'
                  ? existingToday.themesOrMotifs
                  : undefined,
              synopsis:
                typeof existingToday.synopsis === 'string'
                  ? existingToday.synopsis.slice(0, 260)
                  : undefined,
              dateKey: todayDateKey,
            },
          ]);
        }
        delete dailyBookStore.draftsByDate[todayDateKey];
        dailyBookRuntime.nextAutoRetryAtMs = 0;
        saveDailyBookStore();
      }
      const runPromise = runDailyAutoBookGeneration({
        force,
        avoidBooks: extraAvoidBooks,
      });
      if (!wait) {
        void runPromise.catch(() => undefined);
        res.json({
          started: true,
          alreadyReady: false,
          ...buildDailyBookStatusPayload(),
        });
        return;
      }
      const book = await runPromise;
      res.json({
        started: true,
        alreadyReady: false,
        book,
        ...buildDailyBookStatusPayload(),
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({
        error: message,
        ...buildDailyBookStatusPayload(),
      });
    }
  });

  app.get('/api/ollama/auto-detect', async (_req, res) => {
    try {
      const envUrl = parseConfiguredOllamaEnvUrl();
      if (envUrl) {
        const models = await probeOllamaTagsSafe(envUrl, 1500);
        if (models) {
          res.json({
            detected: true,
            targetUrl: '__server_env__',
            displayLabel: 'Server Environment Ollama',
            models,
            preferredModel: pickPreferredOllamaModel(models),
          });
          return;
        }
      }

      const localServerModels = await probeOllamaTagsSafe('http://127.0.0.1:11434', 900);
      if (localServerModels) {
        res.json({
          detected: true,
          targetUrl: '__server_local__',
          displayLabel: 'Local Server Ollama (127.0.0.1:11434)',
          models: localServerModels,
          preferredModel: pickPreferredOllamaModel(localServerModels),
        });
        return;
      }

      res.json({ detected: false, models: [] });
    } catch {
      res.json({ detected: false, models: [] });
    }
  });

  function isPrivateOrBlockedIp(ip: string): boolean {
    const clean = ip.split('%')[0].toLowerCase();
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(clean.slice(7));
    }
    const v4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (v4Match) {
      const a = Number(v4Match[1]);
      const b = Number(v4Match[2]);
      if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a === 192 && b === 0) return true;
      return false;
    }
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (/^fe[89ab]/i.test(clean)) return true;
    return false;
  }

  async function resolveSafeRemoteOllamaUrl(rawInput?: unknown): Promise<string> {
    if (rawInput === '__server_local__') {
      return 'http://127.0.0.1:11434';
    }

    const useEnv = rawInput === '__server_env__';
    if (useEnv) {
      const envUrl = parseConfiguredOllamaEnvUrl();
      if (!envUrl) {
        const err = new Error(
          'OLLAMA_BASE_URL is not configured as a valid http(s) URL in Settings > Secrets.'
        ) as Error & { statusCode?: number };
        err.statusCode = 400;
        throw err;
      }
      return envUrl;
    }

    const rawStr = String(rawInput ?? '').trim();

    if (!rawStr) {
      throw new Error('Please enter a valid Ollama endpoint URL.');
    }

    let parsed: URL;
    try {
      parsed = new URL(rawStr);
    } catch {
      throw new Error('Invalid Ollama endpoint URL format.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Ollama endpoint URL must start with http:// or https://.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('Ollama endpoint URL must not include embedded credentials.');
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      const err = new Error(
        'Loopback and private local hostnames connect directly from your browser. For cloud proxying, provide a public HTTPS tunnel URL (e.g., ngrok or Cloudflare Tunnel).'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    if (net.isIP(host)) {
      if (isPrivateOrBlockedIp(host)) {
        const err = new Error(
          'Private or loopback IP addresses cannot be proxied through the cloud server. Connect directly from your browser or expose Ollama via a public HTTPS tunnel.'
        ) as Error & { statusCode?: number };
        err.statusCode = 400;
        throw err;
      }
    } else {
      const resolved = await dns.lookup(host, { all: true }).catch(() => []);
      if (resolved.length === 0) {
        const err = new Error(`Could not resolve Ollama host "${host}".`) as Error & {
          statusCode?: number;
        };
        err.statusCode = 400;
        throw err;
      }
      if (resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
        const err = new Error(
          'The provided Ollama hostname resolves to a private or loopback IP address and cannot be proxied.'
        ) as Error & { statusCode?: number };
        err.statusCode = 400;
        throw err;
      }
    }

    const basePath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${basePath}`;
  }

  app.post('/api/ollama/tags', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const baseUrl = await resolveSafeRemoteOllamaUrl(req.body?.ollamaUrl);
      const timeoutCtrl = new AbortController();
      const timeoutId = setTimeout(() => timeoutCtrl.abort(), 12000);
      const onDisconnect = () => timeoutCtrl.abort();
      disconnect.signal.addEventListener('abort', onDisconnect, { once: true });

      try {
        const upstream = await fetch(`${baseUrl}/api/tags`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          redirect: 'manual',
          signal: timeoutCtrl.signal,
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          res.status(400).json({
            error: 'Ollama endpoint returned an unexpected redirect. Use the direct endpoint URL.',
          });
          return;
        }
        if (!upstream.ok) {
          const text = await upstream.text().catch(() => '');
          res.status(upstream.status).json({
            error: `Ollama endpoint returned HTTP ${upstream.status}${text ? `: ${text.slice(0, 140)}` : ''}`,
          });
          return;
        }

        const data = (await upstream.json()) as {
          models?: Array<{
            name?: string;
            model?: string;
            size?: number;
            details?: { parameter_size?: string };
          }>;
        };
        const rawModels = Array.isArray(data.models) ? data.models : [];
        const models = rawModels
          .map((m) => String(m.name || m.model || '').trim())
          .filter(Boolean);
        res.json({
          ok: true,
          models,
          details: rawModels.map((m) => ({
            name: String(m.name || m.model || '').trim(),
            size: m.size,
            parameterSize: m.details?.parameter_size,
          })),
        });
      } finally {
        clearTimeout(timeoutId);
        disconnect.signal.removeEventListener('abort', onDisconnect);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (!res.writableEnded) {
          res.status(504).json({ error: 'Timed out connecting to the remote Ollama endpoint.' });
        }
        return;
      }
      const status = (err as Error & { statusCode?: number })?.statusCode ?? 502;
      const msg = err instanceof Error ? err.message : 'Failed to reach remote Ollama endpoint.';
      if (!res.writableEnded) {
        res.status(status).json({ error: msg });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ollama/generate', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const { ollamaUrl, model, prompt, systemPrompt } = req.body ?? {};
      const modelName = String(model ?? '').trim();
      const promptText = String(prompt ?? '').trim();
      const sysText = String(systemPrompt ?? '').trim();

      if (!modelName || !promptText) {
        res.status(400).json({ error: 'Both model and prompt are required for Ollama.' });
        return;
      }

      const baseUrl = await resolveSafeRemoteOllamaUrl(ollamaUrl);
      const timeoutCtrl = new AbortController();
      const timeoutId = setTimeout(() => timeoutCtrl.abort(), 180000);
      const onDisconnect = () => timeoutCtrl.abort();
      disconnect.signal.addEventListener('abort', onDisconnect, { once: true });

      try {
        const chatMessages = [
          ...(sysText ? [{ role: 'system', content: sysText }] : []),
          { role: 'user', content: promptText },
        ];

        let upstream = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({
            model: modelName,
            messages: chatMessages,
            format: 'json',
            stream: false,
            options: { temperature: 0.7 },
          }),
          redirect: 'manual',
          signal: timeoutCtrl.signal,
        });

        let responseText = '';
        if (upstream.status === 404 || upstream.status === 405) {
          upstream = await fetch(`${baseUrl}/api/generate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'ngrok-skip-browser-warning': 'true',
            },
            body: JSON.stringify({
              model: modelName,
              ...(sysText ? { system: sysText } : {}),
              prompt: promptText,
              format: 'json',
              stream: false,
              options: { temperature: 0.7 },
            }),
            redirect: 'manual',
            signal: timeoutCtrl.signal,
          });
        }

        if (upstream.status >= 300 && upstream.status < 400) {
          res.status(400).json({
            error: 'Ollama endpoint returned an unexpected redirect. Verify the direct URL.',
          });
          return;
        }

        if (!upstream.ok) {
          const errBody = await upstream.text().catch(() => '');
          let cleanErr = errBody.slice(0, 180);
          try {
            const parsedErr = JSON.parse(errBody) as { error?: string };
            if (parsedErr.error) cleanErr = parsedErr.error;
          } catch {
            // keep text snippet
          }
          res.status(upstream.status).json({
            error: `Ollama (${modelName}) returned HTTP ${upstream.status}${cleanErr ? `: ${cleanErr}` : ''}`,
          });
          return;
        }

        const payload = (await upstream.json()) as {
          message?: { content?: string };
          response?: string;
        };
        responseText = payload.message?.content ?? payload.response ?? '';
        if (!responseText.trim()) {
          res.status(502).json({ error: `Ollama model "${modelName}" returned an empty response.` });
          return;
        }

        res.json({ response: responseText });
      } finally {
        clearTimeout(timeoutId);
        disconnect.signal.removeEventListener('abort', onDisconnect);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (!res.writableEnded) {
          res.status(disconnect.signal.aborted ? 499 : 504).json({
            error: disconnect.signal.aborted
              ? 'Request cancelled by client.'
              : 'Ollama generation timed out.',
          });
        }
        return;
      }
      const status = (err as Error & { statusCode?: number })?.statusCode ?? 502;
      const msg = err instanceof Error ? err.message : 'Failed to call remote Ollama endpoint.';
      if (!res.writableEnded) {
        res.status(status).json({ error: msg });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  async function generateOutlineCore(
    params: Record<string, unknown>,
    signal?: AbortSignal
  ) {
    const {
      titleOrStory,
      language = 'en',
      genre = 'Literary Fiction & Novel',
      targetPages = 10,
      narrativePov = 'Third Person Limited',
      tone = 'Dramatic & Cinematic',
      formatStyle = 'novel-acts',
      literaryRegister = 'classical-literary',
      literaryDepth = 'sophisticated',
      themesOrMotifs = '',
      charactersOrSetting = '',
      startChapterNumber = 1,
      previousSummary = '',
      existingChapterTitles = [],
      avoidTitles = [],
      preferredBookTitle = '',
      personalDevMode = false,
      disciplines = [],
      quotaMode = 'balanced',
      preferredModel,
    } = params;

    if (!titleOrStory || typeof titleOrStory !== 'string' || !titleOrStory.trim()) {
      const err = new Error('Please provide a title or story prompt.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }

    const isPersonalDev =
      Boolean(personalDevMode) ||
      formatStyle === 'exemplary-treatise' ||
      /personal development|self-mastery|interdisciplinary/i.test(String(genre));
    const strategy = normalizeQuotaStrategy(quotaMode);
    const requestedPages = Math.max(1, Math.round(Number(targetPages) || 10));
    const startNum = Math.max(1, Math.round(Number(startChapterNumber) || 1));
    const chapterCount =
      strategy === 'max-daily'
        ? requestedPages <= 4
          ? Math.max(1, Math.min(2, requestedPages))
          : requestedPages <= 24
            ? Math.max(2, Math.ceil(requestedPages / 6))
            : requestedPages <= 80
              ? Math.min(10, Math.max(4, Math.ceil(requestedPages / 8)))
              : Math.min(12, Math.max(8, Math.ceil(requestedPages / 10)))
        : requestedPages <= 3
          ? requestedPages
          : requestedPages <= 12
            ? Math.max(3, Math.ceil(requestedPages / 2))
            : requestedPages <= 60
              ? Math.min(14, Math.max(6, Math.ceil(requestedPages / 4)))
              : Math.min(20, Math.max(12, Math.ceil(requestedPages / 8)));

    const ai = getGeminiClient();
    const langStr = String(language);
    const depthStr = literaryDepth === 'standard' ? 'standard' : 'sophisticated';
    const langRule = getLanguageInstruction(langStr);
    const formatRule = getFormatStyleInstruction(String(formatStyle));
    const registerRule = getLiteraryRegisterInstruction(String(literaryRegister));
    const craftRule = getSophisticatedLanguageCraft(langStr, depthStr);
    const disciplineRule = isPersonalDev ? buildInterdisciplinaryDirective(disciplines) : '';

    const continuationNote =
      startNum > 1
        ? [
            `This is a continuation starting at Chapter ${startNum}.`,
            previousSummary ? `Story summary so far: ${String(previousSummary).trim()}` : '',
            Array.isArray(existingChapterTitles) && existingChapterTitles.length > 0
              ? `Already written chapters (do not repeat): ${existingChapterTitles.slice(-20).join(', ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : '';

    const avoidListNote =
      Array.isArray(avoidTitles) && avoidTitles.length > 0
        ? `STRICT ORIGINALITY RULE — Do NOT repeat, reuse, or closely echo any of these previously published book titles, central concepts, or chapter arcs:\n- ${avoidTitles
            .slice(0, 45)
            .map((t) => String(t).trim())
            .filter(Boolean)
            .join('\n- ')}`
        : '';

    const lockTitleNote =
      typeof preferredBookTitle === 'string' && preferredBookTitle.trim()
        ? `LOCKED ORIGINAL BOOK TITLE: Use "${preferredBookTitle.trim()}" as bookTitle (do NOT revert to any older or generic title). Write a crisp, complementary subtitle.`
        : '';

    const fictionDetails = [
      `Genre / Edition: ${genre}`,
      `Literary Structure Format: ${formatStyle}`,
      `Prose Register: ${literaryRegister}`,
      `Craft Depth: ${depthStr === 'sophisticated' ? 'Sophisticated Literary Edition' : 'Standard Draft'}`,
      `Narrative POV: ${narrativePov}`,
      `Tone & Atmosphere: ${tone}`,
      String(themesOrMotifs || '').trim()
        ? `Themes & Symbolic Motifs: ${String(themesOrMotifs).trim()}`
        : '',
      String(charactersOrSetting || '').trim()
        ? `Characters / Setting Notes: ${String(charactersOrSetting).trim()}`
        : '',
      lockTitleNote,
      avoidListNote,
      continuationNote,
    ]
      .filter(Boolean)
      .join('\n');

    let activeModel = '';
    const response = await callWithModelFallback(
      resolveTextModelOrder(strategy, preferredModel),
      (model, attemptSignal) =>
        ai.models.generateContent({
          model,
          contents: isPersonalDev
            ? `Create an exemplary, deeply intellectual ${chapterCount}-chapter Personal Development & Interdisciplinary Mastery book outline (Chapters ${startNum} to ${startNum + chapterCount - 1}) for ${requestedPages} pages on:\n\n"${titleOrStory.trim()}"\n\n${fictionDetails}\n${disciplineRule}`
            : `Create a detailed ${chapterCount}-chapter literary outline (numbered starting from Chapter ${startNum} through Chapter ${startNum + chapterCount - 1}) for ${requestedPages} pages based on this title or story premise:\n\n"${titleOrStory.trim()}"\n\n${fictionDetails}`,
          config: {
            abortSignal: attemptSignal,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.5-flash-lite' || strategy === 'max-daily'
                  ? ThinkingLevel.LOW
                  : depthStr === 'sophisticated'
                    ? ThinkingLevel.MEDIUM
                    : ThinkingLevel.LOW,
            },
            systemInstruction: isPersonalDev
              ? `You are an extraordinary multidisciplinary scholar, behavioral scientist, philosopher, and master personal-development author. ${langRule} ${formatRule} ${registerRule} ${craftRule} ${disciplineRule} Architect a cohesive ${chapterCount}-chapter curriculum (chapters ${startNum} to ${startNum + chapterCount - 1}) totaling ${requestedPages} pages that expands the reader's mind with advanced, non-obvious synthesis across Psychology, Critical Thinking, Sociology, Philosophy, and Economics. For each chapter, set narrativeArcBeat as the central transformative thesis, settingCue as the primary analytical domain, epigraphPrompt as a philosophical or scientific maxim in the target language, and 3 to 5 crisp conceptual section headings. Populate characterCast with the Author/Guide plus any key illustrative voices/case-study archetypes for narration.`
              : `You are a master multilingual novelist, literary architect, and dramatist. ${langRule} ${formatRule} ${registerRule} ${craftRule} Design a cohesive ${chapterCount}-chapter outline (chapters ${startNum} to ${startNum + chapterCount - 1}) totaling ${requestedPages} pages with strong dramatic arcs, vivid place-setting cues, epigraph concepts (authentic proverbs/poetic lines in the story language), and memorable characters. Populate characterCast with every speaking character's name, gender ("male" or "female"), ageGroup ("child", "young", "adult", or "elder"), and role so multi-voice audio narration matches each character. Always return the full chapters array with ${chapterCount} chapters, ensuring chapter page allocations sum closely to ${requestedPages} pages and each chapter includes narrativeArcBeat, settingCue, epigraphPrompt, and 2 to 5 section headings.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['bookTitle', 'subtitle', 'synopsis', 'characterCast', 'chapters'],
              properties: {
                bookTitle: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                synopsis: { type: Type.STRING },
                characterCast: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['name', 'gender', 'ageGroup', 'role'],
                    properties: {
                      name: { type: Type.STRING },
                      gender: { type: Type.STRING },
                      ageGroup: { type: Type.STRING },
                      role: { type: Type.STRING },
                    },
                  },
                },
                chapters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: [
                      'chapterNumber',
                      'chapterTitle',
                      'summary',
                      'narrativeArcBeat',
                      'settingCue',
                      'epigraphPrompt',
                      'targetPagesForChapter',
                      'sections',
                    ],
                    properties: {
                      chapterNumber: { type: Type.INTEGER },
                      chapterTitle: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      narrativeArcBeat: { type: Type.STRING },
                      settingCue: { type: Type.STRING },
                      epigraphPrompt: { type: Type.STRING },
                      targetPagesForChapter: { type: Type.INTEGER },
                      sections: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      signal,
      (model) => {
        activeModel = model;
      }
    );

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      const err = new Error('Gemini returned an empty outline response.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 502;
      throw err;
    }

    const parsed = parseModelJson<{
      bookTitle?: string;
      subtitle?: string;
      synopsis?: string;
      characterCast?: Array<{
        name?: string;
        gender?: string;
        ageGroup?: string;
        role?: string;
      }>;
      chapters?: Array<{
        chapterNumber?: number;
        chapterTitle?: string;
        summary?: string;
        narrativeArcBeat?: string;
        settingCue?: string;
        epigraphPrompt?: string;
        targetPagesForChapter?: number;
        sections?: string[];
      }>;
    }>(rawJson);

    const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
    if (rawChapters.length === 0) {
      const err = new Error(
        'Gemini returned an outline without chapters. Please try generating again.'
      ) as Error & { statusCode?: number };
      err.statusCode = 502;
      throw err;
    }

    const normalizedCast = Array.isArray(parsed.characterCast)
      ? parsed.characterCast
          .map((c) => {
            const name = String(c.name ?? '').trim();
            if (!name) return null;
            const rawGender = String(c.gender ?? '').toLowerCase();
            const gender =
              rawGender === 'female' ? 'female' : rawGender === 'male' ? 'male' : 'neutral';
            const rawAge = String(c.ageGroup ?? '').toLowerCase();
            const ageGroup =
              rawAge === 'child' || rawAge === 'young' || rawAge === 'elder'
                ? rawAge
                : 'adult';
            return {
              name,
              gender,
              ageGroup,
              role: c.role ? String(c.role).trim() : '',
            };
          })
          .filter(Boolean)
      : [];

    const lockedTitle =
      typeof preferredBookTitle === 'string' && preferredBookTitle.trim()
        ? preferredBookTitle.trim().slice(0, 120)
        : '';
    const outline = {
      bookTitle: lockedTitle || parsed.bookTitle?.trim() || titleOrStory.trim().slice(0, 80),
      subtitle: parsed.subtitle?.trim() || '',
      synopsis: parsed.synopsis?.trim() || '',
      characterCast: normalizedCast,
      chapters: rawChapters.map((ch, idx) => ({
        chapterNumber: Number(ch.chapterNumber) || startNum + idx,
        chapterTitle: ch.chapterTitle?.trim() || `Chapter ${startNum + idx}`,
        summary: ch.summary?.trim() || '',
        narrativeArcBeat: ch.narrativeArcBeat?.trim() || '',
        settingCue: ch.settingCue?.trim() || '',
        epigraphPrompt: ch.epigraphPrompt?.trim() || '',
        targetPagesForChapter: Math.max(1, Number(ch.targetPagesForChapter) || 2),
        sections:
          Array.isArray(ch.sections) && ch.sections.length > 0
            ? ch.sections.map((s) => String(s).trim()).filter(Boolean)
            : ['Opening Scene', 'Development', 'Closing Beat'],
      })),
    };

    return { outline, targetPages: requestedPages, activeModel };
  }

  async function generateChapterCore(
    params: Record<string, unknown>,
    signal?: AbortSignal
  ) {
    const {
      bookTitle,
      subtitle,
      language = 'en',
      genre = 'Literary Fiction & Novel',
      narrativePov = 'Third Person Limited',
      tone = 'Dramatic & Cinematic',
      formatStyle = 'novel-acts',
      literaryRegister = 'classical-literary',
      literaryDepth = 'sophisticated',
      themesOrMotifs = '',
      charactersOrSetting = '',
      characterCast = [],
      chapterNumber = 1,
      totalChapters = 1,
      chapterTitle,
      chapterSummary,
      narrativeArcBeat = '',
      settingCue = '',
      epigraphPrompt = '',
      sections = [],
      targetPagesForChapter = 2,
      previousSummary = '',
      personalDevMode = false,
      disciplines = [],
      quotaMode = 'balanced',
      preferredModel,
    } = params;

    if (!bookTitle || !chapterTitle) {
      const err = new Error('Missing bookTitle or chapterTitle.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }

    const isPersonalDev =
      Boolean(personalDevMode) ||
      formatStyle === 'exemplary-treatise' ||
      /personal development|self-mastery|interdisciplinary/i.test(String(genre));
    const strategy = normalizeQuotaStrategy(quotaMode);
    const langStr = String(language);
    const depthStr = literaryDepth === 'standard' ? 'standard' : 'sophisticated';
    const pagesInChapter = Math.max(1, Number(targetPagesForChapter) || 2);
    const wordsPerPage = depthStr === 'sophisticated' ? 330 : 270;
    const desiredWords = pagesInChapter * wordsPerPage;
    const ai = getGeminiClient();
    const langRule = getLanguageInstruction(langStr);
    const formatRule = getFormatStyleInstruction(String(formatStyle));
    const registerRule = getLiteraryRegisterInstruction(String(literaryRegister));
    const craftRule = getSophisticatedLanguageCraft(langStr, depthStr);
    const disciplineRule = isPersonalDev ? buildInterdisciplinaryDirective(disciplines) : '';

    const sectionList =
      Array.isArray(sections) && sections.length > 0
        ? sections.map((s: string, idx: number) => `${idx + 1}. ${s}`).join('\n')
        : isPersonalDev
          ? '1. Cognitive & Psychological Mechanism\n2. Epistemic Judgment & Critical Thinking\n3. Sociological & Cultural Dynamics\n4. Philosophical Agency & Economic Leverage'
          : '1. Opening Scene\n2. Rising Action\n3. Closing Beat';

    const castNotes =
      Array.isArray(characterCast) && characterCast.length > 0
        ? `Active Character Cast (attribute their spoken lines clearly):\n${characterCast
            .slice(0, 16)
            .map(
              (c: { name?: string; gender?: string; ageGroup?: string; role?: string }) =>
                `- ${c.name} (${c.gender || 'neutral'}, ${c.ageGroup || 'adult'}${c.role ? `: ${c.role}` : ''})`
            )
            .join('\n')}`
        : '';

    const enforceThirdPersonRule =
      !isPersonalDev && /^third\s*person/i.test(String(narrativePov || ''))
        ? 'STRICT NARRATOR POV RULE: Write ALL narrative prose strictly in Third Person (use character names and third-person pronouns such as inni/isheen/isaan or he/she/they). Do NOT use first-person narrator pronouns ("ani", "na", "koo", "nuti", "I", "me", "my", "we") outside quoted character dialogue.'
        : '';

    const prompt = [
      `Book Title: ${bookTitle}`,
      subtitle ? `Subtitle: ${subtitle}` : '',
      `Genre: ${genre} | Format: ${formatStyle} | Register: ${literaryRegister} | POV: ${narrativePov} | Tone: ${tone}`,
      enforceThirdPersonRule,
      themesOrMotifs ? `Themes & Motifs: ${themesOrMotifs}` : '',
      charactersOrSetting ? `Context / Thinkers / Focus: ${charactersOrSetting}` : '',
      castNotes,
      disciplineRule,
      `Chapter ${chapterNumber} of ${totalChapters}: ${chapterTitle}`,
      narrativeArcBeat ? `${isPersonalDev ? 'Core Thesis' : 'Dramatic Beat'}: ${narrativeArcBeat}` : '',
      settingCue ? `${isPersonalDev ? 'Analytical Domain' : 'Opening Time & Place Cue'}: ${settingCue}` : '',
      epigraphPrompt ? `Epigraph Inspiration: ${epigraphPrompt}` : '',
      chapterSummary ? `Chapter Goal: ${chapterSummary}` : '',
      previousSummary ? `Continuity from previous chapter: ${previousSummary}` : '',
      `Planned Sections:\n${sectionList}`,
      isPersonalDev
        ? `Target Length & Exemplary Interdisciplinary Standard: Write approximately ${desiredWords} words (${pagesInChapter} printed pages at ~${wordsPerPage} words/page) of deeply expanded, rigorous, evidence-based personal-development scholarship and practical wisdom divided across 5 to 6 rich sections (5 substantial paragraphs per section, each paragraph 100 to 150 words / 5–8 sentences). Avoid superficial clichés or unsupported absolutes. Explicitly weave empirical findings, competing viewpoints/counter-arguments, scope limitations, and explanatory knowledge across Psychology, Critical Thinking, Sociology, Philosophy, and Economics. Reference classic thinkers and theories accurately without inventing URLs or fake statistics. ALSO populate: (1) disciplineInsights with 5 thorough cards covering Psychology, Critical Thinking, Sociology, Philosophy, and Economics—each naming a real thinker/theory, detailed mechanism, and practical life application; (2) caseStudy with a compelling scenario and rich multi-disciplinary analysis; (3) actionProtocol with a pillarTitle, 4 detailed weekly mastery steps, and 1 piercing socraticQuestion; (4) epigraph (philosophical/scientific quote + attribution); and (5) culturalNotes defining 3-4 advanced technical/scholarly terms in the story language.`
        : `Target Length & Craft: Write approximately ${desiredWords} words (${pagesInChapter} printed pages at ~${wordsPerPage} words/page) divided across 5 to 6 rich scenes (each scene must contain 5 substantial, immersive paragraphs of 100 to 150 words / 5–8 full sentences—never short 1–2 sentence paragraphs) with layered literary prose, evocative sensory world-building, authentic cultural texture, natural quoted dialogue clearly attributed to each speaking character by name (e.g. "..." jedhe/jette/said/አለ CharacterName), an authentic chapter epigraph (proverb or poetic quote in the story language + attribution), a concise settingCue, and 2-4 concise culturalNotes glossary entries illuminating key cultural terms or idioms used in this chapter.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    let activeModel = '';
    const response = await callWithModelFallback(
      resolveTextModelOrder(strategy, preferredModel),
      (model, attemptSignal) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            abortSignal: attemptSignal,
            maxOutputTokens: 16384,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.5-flash-lite' || strategy === 'max-daily'
                  ? ThinkingLevel.LOW
                  : depthStr === 'sophisticated'
                    ? ThinkingLevel.MEDIUM
                    : ThinkingLevel.LOW,
            },
            systemInstruction: isPersonalDev
              ? `You are a world-class multidisciplinary author synthesizing Psychology, Critical Thinking, Sociology, Philosophy, and Economics into exemplary, publication-grade personal development books. ${langRule} ${formatRule} ${registerRule} ${craftRule} ${disciplineRule} Write exhaustive, intellectually rich multi-paragraph sections with full explanatory depth—every paragraph should be 100-150 words, never brief blurbs. Always populate chapterTitle, narrativeArcBeat, settingCue, epigraph, sections, disciplineInsights (5 distinct pillars), caseStudy, actionProtocol, culturalNotes, and continuitySummary.`
              : `You are an accomplished multilingual fiction author, playwright, and literary stylist. ${langRule} ${formatRule} ${registerRule} ${craftRule} Write full-length, deeply textured literary novel chapters with 5-6 long scenes and 100-150 word paragraphs ready for print reading and multi-voice character audio narration. Clearly attribute spoken quotes to characters by name and gender-accurate dialogue verbs so each character can be voiced by an age- and gender-matched reader. Always populate chapterTitle, settingCue, epigraph (quote + attribution), sections, culturalNotes, newCharacters, and continuitySummary.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: isPersonalDev
                ? [
                    'chapterTitle',
                    'narrativeArcBeat',
                    'settingCue',
                    'epigraph',
                    'sections',
                    'disciplineInsights',
                    'caseStudy',
                    'actionProtocol',
                    'culturalNotes',
                    'continuitySummary',
                  ]
                : [
                    'chapterTitle',
                    'narrativeArcBeat',
                    'settingCue',
                    'epigraph',
                    'sections',
                    'culturalNotes',
                    'continuitySummary',
                  ],
              properties: {
                chapterTitle: { type: Type.STRING },
                narrativeArcBeat: { type: Type.STRING },
                settingCue: { type: Type.STRING },
                epigraph: {
                  type: Type.OBJECT,
                  required: ['quote', 'attribution'],
                  properties: {
                    quote: { type: Type.STRING },
                    attribution: { type: Type.STRING },
                  },
                },
                sections: {
                  type: Type.ARRAY,
                  description: '5 to 6 rich scenes/sections progressing the chapter.',
                  items: {
                    type: Type.OBJECT,
                    required: ['heading', 'paragraphs'],
                    properties: {
                      heading: { type: Type.STRING },
                      paragraphs: {
                        type: Type.ARRAY,
                        description:
                          '5 substantial narrative or analytical paragraphs per section, each 100 to 150 words (5-8 full sentences).',
                        items: { type: Type.STRING },
                      },
                    },
                  },
                },
                ...(isPersonalDev
                  ? {
                      disciplineInsights: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          required: [
                            'discipline',
                            'conceptName',
                            'keyThinkerOrTheory',
                            'explanation',
                            'practicalApplication',
                          ],
                          properties: {
                            discipline: { type: Type.STRING },
                            conceptName: { type: Type.STRING },
                            keyThinkerOrTheory: { type: Type.STRING },
                            explanation: { type: Type.STRING },
                            practicalApplication: { type: Type.STRING },
                          },
                        },
                      },
                      caseStudy: {
                        type: Type.OBJECT,
                        required: ['title', 'scenario', 'interdisciplinaryAnalysis'],
                        properties: {
                          title: { type: Type.STRING },
                          scenario: { type: Type.STRING },
                          interdisciplinaryAnalysis: { type: Type.STRING },
                        },
                      },
                      actionProtocol: {
                        type: Type.OBJECT,
                        required: ['pillarTitle', 'steps', 'socraticQuestion'],
                        properties: {
                          pillarTitle: { type: Type.STRING },
                          steps: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                          },
                          socraticQuestion: { type: Type.STRING },
                        },
                      },
                    }
                  : {}),
                culturalNotes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['term', 'meaning'],
                    properties: {
                      term: { type: Type.STRING },
                      meaning: { type: Type.STRING },
                    },
                  },
                },
                newCharacters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['name', 'gender', 'ageGroup'],
                    properties: {
                      name: { type: Type.STRING },
                      gender: { type: Type.STRING },
                      ageGroup: { type: Type.STRING },
                      role: { type: Type.STRING },
                    },
                  },
                },
                continuitySummary: { type: Type.STRING },
              },
            },
          },
        }),
      signal,
      (model) => {
        activeModel = model;
      }
    );

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      const err = new Error('Gemini returned an empty chapter response.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 502;
      throw err;
    }

    const parsed = parseModelJson<{
      chapterTitle?: string;
      narrativeArcBeat?: string;
      settingCue?: string;
      epigraph?: { quote?: string; attribution?: string };
      sections?: Array<{ heading?: string; paragraphs?: string[] }>;
      disciplineInsights?: Array<{
        discipline?: string;
        conceptName?: string;
        keyThinkerOrTheory?: string;
        explanation?: string;
        practicalApplication?: string;
      }>;
      caseStudy?: {
        title?: string;
        scenario?: string;
        interdisciplinaryAnalysis?: string;
      };
      actionProtocol?: {
        pillarTitle?: string;
        steps?: string[];
        socraticQuestion?: string;
      };
      culturalNotes?: Array<{ term?: string; meaning?: string }>;
      newCharacters?: Array<{
        name?: string;
        gender?: string;
        ageGroup?: string;
        role?: string;
      }>;
      continuitySummary?: string;
    }>(rawJson);

    const epigraphQuote = parsed.epigraph?.quote?.trim() || '';
    const epigraphAttr = parsed.epigraph?.attribution?.trim() || '';
    const normalizedInsights = Array.isArray(parsed.disciplineInsights)
      ? parsed.disciplineInsights
          .map((ins) => ({
            discipline: String(ins.discipline ?? '').trim() || 'Interdisciplinary',
            conceptName: String(ins.conceptName ?? '').trim(),
            keyThinkerOrTheory: String(ins.keyThinkerOrTheory ?? '').trim() || undefined,
            explanation: String(ins.explanation ?? '').trim(),
            practicalApplication: String(ins.practicalApplication ?? '').trim(),
          }))
          .filter((ins) => ins.conceptName && ins.explanation)
      : [];
    const caseTitle = String(parsed.caseStudy?.title ?? '').trim();
    const caseScenario = String(parsed.caseStudy?.scenario ?? '').trim();
    const caseAnalysis = String(parsed.caseStudy?.interdisciplinaryAnalysis ?? '').trim();
    const protoTitle = String(parsed.actionProtocol?.pillarTitle ?? '').trim();
    const protoSteps = Array.isArray(parsed.actionProtocol?.steps)
      ? parsed.actionProtocol!.steps.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const protoQuestion = String(parsed.actionProtocol?.socraticQuestion ?? '').trim();

    const chapter = {
      chapterTitle: parsed.chapterTitle?.trim() || String(chapterTitle),
      narrativeArcBeat: parsed.narrativeArcBeat?.trim() || String(narrativeArcBeat || '').trim(),
      settingCue: parsed.settingCue?.trim() || String(settingCue || '').trim(),
      epigraph: epigraphQuote
        ? { quote: epigraphQuote, attribution: epigraphAttr || undefined }
        : undefined,
      sections: Array.isArray(parsed.sections)
        ? parsed.sections.map((s) => ({
            heading: s.heading?.trim() || '',
            paragraphs: Array.isArray(s.paragraphs)
              ? s.paragraphs.map((p) => String(p).trim()).filter(Boolean)
              : [],
          }))
        : [],
      disciplineInsights: normalizedInsights.length > 0 ? normalizedInsights : undefined,
      caseStudy:
        caseTitle && caseScenario
          ? {
              title: caseTitle,
              scenario: caseScenario,
              interdisciplinaryAnalysis: caseAnalysis,
            }
          : undefined,
      actionProtocol:
        protoTitle || protoSteps.length > 0 || protoQuestion
          ? {
              pillarTitle: protoTitle || 'Applied Mastery Protocol',
              steps: protoSteps,
              socraticQuestion: protoQuestion,
            }
          : undefined,
      culturalNotes: Array.isArray(parsed.culturalNotes)
        ? parsed.culturalNotes
            .map((n) => ({
              term: String(n.term ?? '').trim(),
              meaning: String(n.meaning ?? '').trim(),
            }))
            .filter((n) => n.term && n.meaning)
        : [],
      newCharacters: Array.isArray(parsed.newCharacters)
        ? parsed.newCharacters
            .map((c) => {
              const name = String(c.name ?? '').trim();
              if (!name) return null;
              const rawG = String(c.gender ?? '').toLowerCase();
              const rawA = String(c.ageGroup ?? '').toLowerCase();
              return {
                name,
                gender: rawG === 'female' ? 'female' : rawG === 'male' ? 'male' : 'neutral',
                ageGroup:
                  rawA === 'child' || rawA === 'young' || rawA === 'elder' ? rawA : 'adult',
                role: c.role ? String(c.role).trim() : '',
              };
            })
            .filter(Boolean)
        : [],
      continuitySummary: parsed.continuitySummary?.trim() || '',
    };

    return { chapter, activeModel };
  }

  async function designFreshDailyBookConcept(opts: {
    dateKey: string;
    resolvedTrack: Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>;
    language: string;
    avoidedBooks: DailyAvoidBookSummary[];
    config: DailyBookConfigRecord;
    variationNonce: number;
  }): Promise<DailyBookSeedBlueprint> {
    const { dateKey, resolvedTrack, language, avoidedBooks, config, variationNonce } = opts;
    const { lens, preferredFormat } = chooseFreshCreativeLens(
      dateKey,
      config,
      resolvedTrack,
      avoidedBooks,
      variationNonce
    );
    const defaultRegister = lens.preferredRegisters[0] || (lens.personalDevMode ? 'scholarly-synthesis' : 'classical-literary');
    const defaultTone = lens.preferredTones[0] || (lens.personalDevMode ? 'Clear Academic' : 'Poetic & Reflective');
    const defaultPov = lens.personalDevMode ? 'Expository / Instructional' : 'Third Person Limited';
    const langRule = getLanguageInstruction(language);

    const existingTitleList = avoidedBooks.map((b) => b.title).filter(Boolean);
    const bannedForRetries = new Set<string>(existingTitleList);
    const avoidedSummaryBlock =
      avoidedBooks.length > 0
        ? avoidedBooks
            .slice(0, 35)
            .map(
              (b, idx) =>
                `${idx + 1}. "${b.title}"${b.formatStyle ? ` [${b.formatStyle}]` : ''}${b.themesOrMotifs ? ` — themes: ${b.themesOrMotifs.slice(0, 90)}` : ''}${b.synopsis ? ` | premise: ${b.synopsis.slice(0, 110)}` : ''}`
            )
            .join('\n')
        : '(None recorded yet — invent an extraordinary inaugural edition.)';

    const allowedFormats = lens.personalDevMode
      ? ['exemplary-treatise']
      : ['novel-acts', 'epistolary-chronicle', 'griot-oral-epic'];
    const allowedRegisters = lens.personalDevMode
      ? ['scholarly-synthesis']
      : ['classical-literary', 'poetic-symbolic', 'modern-contemporary', 'folklore-proverbial'];

    const ai = getGeminiClient();

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const dynamicBanned = Array.from(bannedForRetries).slice(0, 60);
        const prompt = [
          `Today's Edition Date: ${dateKey} (fresh concept attempt ${attempt}, edition seed #${variationNonce + attempt}).`,
          `Track: ${resolvedTrack} | Genre: ${lens.genre} | Target Language: ${language}.`,
          `Fresh Creative Territory Lens (use as inspiration for brand-new context & angle): ${lens.angleTitle}`,
          `Fresh Setting / Domain Cue: ${lens.settingCue}`,
          `Fresh Thematic Territory: ${lens.themeSeeds}`,
          `Recommended Palatable Format Style (choose best fit from ${allowedFormats.join(', ')}): ${preferredFormat}`,
          `ALREADY PUBLISHED BOOKS — STRICTLY FORBIDDEN TO REPEAT TITLE, KEY NOUNS, SUBTITLE, CHARACTER NAMES, SETTINGS, OR PREMISE:\n${avoidedSummaryBlock}`,
          dynamicBanned.length > existingTitleList.length
            ? `ADDITIONAL REJECTED DUPLICATE TITLES (never reuse): ${dynamicBanned.slice(existingTitleList.length).join(' | ')}`
            : '',
          `TITLE CRAFT RULES:
- Invent a SHORT, magnetic, poetic, publication-grade literary title (2 to 6 evocative words in the target language!).
- NEVER write a long bloated sentence or put a colon explanation inside bookTitle — put any clarifying tagline strictly in subtitle (8 to 16 crisp words).
- Every core noun and metaphor in bookTitle MUST be 100% distinct from every title listed above.
- Invent brand-new character names (if fiction) or fresh real-world case domains & thinkers (if Personal Development).
- Pick the single most readable, palatable, engaging formatStyle from [${allowedFormats.join(', ')}] and literaryRegister from [${allowedRegisters.join(', ')}] so readers stay captivated from page 1 to page 220+.`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const response = await callWithModelFallback(
          resolveTextModelOrder(config.quotaMode || 'max-daily', config.preferredModel || 'gemini-3.5-flash-lite'),
          (model, attemptSignal) =>
            ai.models.generateContent({
              model,
              contents: prompt,
              config: {
                abortSignal: attemptSignal,
                temperature: Math.min(1.15, 0.92 + (attempt - 1) * 0.1),
                thinkingConfig: {
                  thinkingLevel: ThinkingLevel.LOW,
                },
                systemInstruction: `You are a visionary literary acquisitions editor and bestselling multilingual book curator. ${langRule} Your sole mission is to conceive a completely ORIGINAL, never-before-published, irresistible 220-page book concept whose title, premise, setting, emotional/intellectual stakes, and format feel genuinely fresh, palatable, and memorable.`,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  required: [
                    'bookTitle',
                    'subtitle',
                    'premise',
                    'themesOrMotifs',
                    'charactersOrSetting',
                    'formatStyle',
                    'literaryRegister',
                    'tone',
                  ],
                  properties: {
                    bookTitle: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    premise: { type: Type.STRING },
                    themesOrMotifs: { type: Type.STRING },
                    charactersOrSetting: { type: Type.STRING },
                    formatStyle: { type: Type.STRING },
                    literaryRegister: { type: Type.STRING },
                    tone: { type: Type.STRING },
                  },
                },
              },
            })
        );

        const parsed = parseModelJson<{
          bookTitle?: string;
          subtitle?: string;
          premise?: string;
          themesOrMotifs?: string;
          charactersOrSetting?: string;
          formatStyle?: string;
          literaryRegister?: string;
          tone?: string;
        }>((response.text ?? '').trim());

        const { title: candTitle, subtitle: candSub } = sanitizeDailyBookTitleAndSubtitle(
          parsed.bookTitle || '',
          parsed.subtitle || ''
        );
        if (!candTitle || candTitle.length < 4) continue;

        const collides = Array.from(bannedForRetries).some((ex) =>
          areDailyTitlesTooSimilar(candTitle, ex)
        );
        if (collides) {
          bannedForRetries.add(candTitle);
          continue;
        }

        const chosenFormat = allowedFormats.includes(String(parsed.formatStyle || ''))
          ? String(parsed.formatStyle)
          : preferredFormat;
        const chosenRegister = allowedRegisters.includes(String(parsed.literaryRegister || ''))
          ? String(parsed.literaryRegister)
          : defaultRegister;
        const shortHash = Math.abs(
          Array.from(`${dateKey}:${candTitle}:${Date.now()}`).reduce(
            (acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0,
            7
          )
        ).toString(36);

        return {
          seedId: `ai_${lens.lensId}_${dateKey.replace(/-/g, '')}_${shortHash}`.slice(0, 110),
          track: resolvedTrack,
          language,
          genre: lens.genre,
          formatStyle: chosenFormat,
          literaryRegister: chosenRegister,
          narrativePov: defaultPov,
          tone: String(parsed.tone || defaultTone).trim().slice(0, 60) || defaultTone,
          personalDevMode: lens.personalDevMode,
          themesOrMotifs: String(parsed.themesOrMotifs || lens.themeSeeds).trim(),
          charactersOrSetting: String(parsed.charactersOrSetting || lens.settingCue).trim(),
          titleOrStory: `${candTitle}: ${String(parsed.premise || lens.angleTitle).trim()}`,
          preferredBookTitle: candTitle,
          preferredSubtitle: candSub,
        };
      } catch {
        // retry on transient parse/model glitch
      }
    }

    // Distinct rotated fallback (never reuses the same old static title if Gemini concept call fails)
    const cleanFallbackTitle =
      language === 'om'
        ? resolvedTrack === 'personal-dev'
          ? `Ogummaa Haaraa: ${lens.angleTitle.split('&')[0]?.trim() || 'Ijaarsa Sammuu'}`
          : resolvedTrack === 'oromo-love'
            ? `Barii ${dateKey.slice(5).replace('-', ' ')} — Seenaa Jaalalaa`
            : `Galaana ${dateKey.slice(5).replace('-', ' ')} — Seenaa Dhalootaa`
        : `${lens.angleTitle.split('&')[0]?.trim() || 'New Horizon'} (${dateKey})`;
    const sanitizedFallback = sanitizeDailyBookTitleAndSubtitle(
      cleanFallbackTitle,
      lens.angleTitle
    );
    const shortHash = `${Date.now().toString(36).slice(-4)}${variationNonce}`;
    return {
      seedId: `lens_${lens.lensId}_${dateKey.replace(/-/g, '')}_${shortHash}`.slice(0, 110),
      track: resolvedTrack,
      language,
      genre: lens.genre,
      formatStyle: preferredFormat,
      literaryRegister: defaultRegister,
      narrativePov: defaultPov,
      tone: defaultTone,
      personalDevMode: lens.personalDevMode,
      themesOrMotifs: lens.themeSeeds,
      charactersOrSetting: lens.settingCue,
      titleOrStory: `${sanitizedFallback.title}: ${lens.angleTitle} — ${lens.settingCue}`,
      preferredBookTitle: sanitizedFallback.title,
      preferredSubtitle: sanitizedFallback.subtitle,
    };
  }

  async function runDailyAutoBookGeneration(opts?: {
    force?: boolean;
    avoidBooks?: DailyAvoidBookSummary[];
  }): Promise<Record<string, unknown> | null> {
    if (dailyBookRuntime.inFlightPromise) {
      return dailyBookRuntime.inFlightPromise;
    }

    const resetInfo = getPacificResetInfo(Date.now());
    const dateKey = resetInfo.ptDateKey;
    if (!opts?.force && dailyBookStore.booksByDate[dateKey]) {
      return dailyBookStore.booksByDate[dateKey];
    }

    const task = (async () => {
      try {
        const cfg = dailyBookStore.config;
        const targetPages = Math.max(
          MIN_DAILY_BOOK_PAGES,
          Math.min(500, Number(cfg.targetPages || DEFAULT_DAILY_BOOK_PAGES))
        );
        const { resolvedTrack: defaultTrack, language: defaultLang } =
          resolveDailyTrackAndLanguage(dateKey, cfg, Boolean(opts?.force));

        const existingDraft =
          !opts?.force &&
          dailyBookStore.draftsByDate[dateKey] &&
          dailyBookStore.draftsByDate[dateKey].language === defaultLang
            ? dailyBookStore.draftsByDate[dateKey]
            : null;

        const avoidedBooks = collectAvoidedDailyBooks(opts?.avoidBooks);
        const avoidedTitleStrings = avoidedBooks.map((b) => b.title).filter(Boolean);

        let blueprint: DailyBookSeedBlueprint;
        if (existingDraft) {
          const resolvedDraftTrack = (
            existingDraft.resolvedTrack === 'personal-dev' ||
            existingDraft.resolvedTrack === 'oromo-love' ||
            existingDraft.resolvedTrack === 'oromo-classical'
              ? existingDraft.resolvedTrack
              : defaultTrack
          ) as Exclude<DailyBookTrack, 'alternating' | 'multilingual-treatise'>;
          const legacyMatch = CURATED_DAILY_BLUEPRINTS.find(
            (b) => b.seedId === existingDraft.blueprintSeedId
          );
          if (existingDraft.conceptSpec) {
            blueprint = existingDraft.conceptSpec;
          } else if (legacyMatch) {
            blueprint = {
              ...legacyMatch,
              preferredBookTitle: existingDraft.title || undefined,
              preferredSubtitle: existingDraft.subtitle || undefined,
            };
          } else {
            const isPD = resolvedDraftTrack === 'personal-dev';
            const castSummary = Array.isArray(existingDraft.characterCast)
              ? existingDraft.characterCast
                  .map((c) => {
                    const obj = c as { name?: string; role?: string };
                    return obj?.name ? `${obj.name}${obj.role ? ` (${obj.role})` : ''}` : '';
                  })
                  .filter(Boolean)
                  .join(', ')
              : '';
            blueprint = {
              seedId: existingDraft.blueprintSeedId || `resumed_${dateKey}`,
              track: resolvedDraftTrack,
              language: existingDraft.language || defaultLang,
              genre: isPD
                ? 'Personal Development & Interdisciplinary Mastery'
                : resolvedDraftTrack === 'oromo-love'
                  ? 'Love & Romance Fiction (Jaalala)'
                  : 'Historical & Cultural Epic',
              formatStyle: isPD ? 'exemplary-treatise' : 'novel-acts',
              literaryRegister: isPD ? 'scholarly-synthesis' : 'classical-literary',
              narrativePov: isPD ? 'Expository / Instructional' : 'Third Person Limited',
              tone: isPD ? 'Clear Academic' : 'Poetic & Reflective',
              personalDevMode: isPD,
              themesOrMotifs: existingDraft.synopsis.slice(0, 260),
              charactersOrSetting: castSummary,
              titleOrStory: `${existingDraft.title}: ${existingDraft.synopsis}`.slice(0, 700),
              preferredBookTitle: existingDraft.title || undefined,
              preferredSubtitle: existingDraft.subtitle || undefined,
            };
          }
        } else {
          dailyBookRuntime.activeStatusMessage = `Designing a brand-new original ${defaultTrack === 'personal-dev' ? 'Personal Development' : 'Fiction'} title, context & palatable format (${avoidedTitleStrings.length} prior titles excluded)...`;
          blueprint = await designFreshDailyBookConcept({
            dateKey,
            resolvedTrack: defaultTrack,
            language: defaultLang,
            avoidedBooks,
            config: cfg,
            variationNonce: (cfg.history?.length ?? 0) + (opts?.force ? 7 : 0),
          });
        }

        const resolvedTrack = existingDraft?.resolvedTrack ?? blueprint.track;
        const language = existingDraft?.language ?? defaultLang;
        // Enforce strictly Third Person narrator for all automatically generated fiction books
        const effectiveNarrativePov = blueprint.personalDevMode
          ? blueprint.narrativePov
          : /^third\s*person/i.test(blueprint.narrativePov)
            ? blueprint.narrativePov
            : 'Third Person Limited';
        const disciplines = blueprint.personalDevMode
          ? ['psychology', 'critical-thinking', 'sociology', 'philosophy', 'economics']
          : undefined;

        const batchPageSize = 100;
        let title = existingDraft?.title || blueprint.preferredBookTitle || '';
        let subtitle = existingDraft?.subtitle || blueprint.preferredSubtitle || '';
        let synopsis = existingDraft?.synopsis ?? '';
        let characterCast = existingDraft?.characterCast ?? [];
        const plannedChapters = existingDraft?.plannedChapters ? [...existingDraft.plannedChapters] : [];
        const completedChapters = existingDraft?.completedChapters
          ? [...existingDraft.completedChapters]
          : [];
        let previousSummary = existingDraft?.previousSummary ?? '';
        let volumeNumber = existingDraft?.volumeNumber ?? 0;

        const saveCheckpoint = () => {
          dailyBookStore.draftsByDate[dateKey] = {
            dateKey,
            blueprintSeedId: blueprint.seedId,
            resolvedTrack,
            language,
            targetPages,
            title,
            subtitle,
            synopsis,
            characterCast,
            plannedChapters,
            completedChapters,
            previousSummary,
            plannedPagesSoFar: estimateBookFormattedPagesServer(completedChapters, synopsis),
            volumeNumber,
            updatedAtIso: new Date().toISOString(),
            conceptSpec: blueprint,
          };
          saveDailyBookStore();
        };

        const MAX_DAILY_CHAPTERS = 110;

        while (completedChapters.length < MAX_DAILY_CHAPTERS) {
          const currentPages = estimateBookFormattedPagesServer(completedChapters, synopsis);
          if (currentPages >= targetPages && completedChapters.length >= 16) {
            break;
          }

          // Plan next volume if we have consumed all currently planned chapters
          if (completedChapters.length >= plannedChapters.length) {
            volumeNumber += 1;
            const remainingPagesNeeded = Math.max(40, targetPages - currentPages);
            const nextVolumePages = Math.min(batchPageSize, Math.max(60, remainingPagesNeeded));
            const startChapNum = completedChapters.length + 1;

            dailyBookRuntime.activeStatusMessage = `Planning Volume ${volumeNumber} (${blueprint.genre}, ${language.toUpperCase()}) from Chapter ${startChapNum} (~${currentPages}/${targetPages} pages)...`;
            dailyBookRuntime.activeProgress = {
              completedChapters: completedChapters.length,
              totalChapters: Math.max(plannedChapters.length, completedChapters.length + 10),
              estimatedPagesGenerated: currentPages,
              targetPages,
            };

            const outlineRes = await generateOutlineCore({
              titleOrStory: blueprint.titleOrStory,
              language,
              genre: blueprint.genre,
              targetPages: nextVolumePages,
              narrativePov: effectiveNarrativePov,
              tone: blueprint.tone,
              formatStyle: blueprint.formatStyle,
              literaryRegister: blueprint.literaryRegister,
              literaryDepth: 'sophisticated',
              themesOrMotifs: blueprint.themesOrMotifs,
              charactersOrSetting: blueprint.charactersOrSetting,
              startChapterNumber: startChapNum,
              previousSummary: previousSummary || synopsis,
              existingChapterTitles: completedChapters
                .slice(-30)
                .map((c) => String(c.chapterTitle ?? '')),
              avoidTitles: avoidedTitleStrings,
              preferredBookTitle: title || blueprint.preferredBookTitle || '',
              personalDevMode: blueprint.personalDevMode,
              disciplines,
              quotaMode: cfg.quotaMode || 'max-daily',
              preferredModel: cfg.preferredModel || 'gemini-3.5-flash-lite',
            });

            if (!title) {
              const cleaned = sanitizeDailyBookTitleAndSubtitle(
                outlineRes.outline.bookTitle,
                outlineRes.outline.subtitle
              );
              title = cleaned.title || outlineRes.outline.bookTitle;
              if (!subtitle) subtitle = cleaned.subtitle;
            }
            if (!subtitle) subtitle = outlineRes.outline.subtitle;
            if (!synopsis) synopsis = outlineRes.outline.synopsis;
            if (characterCast.length === 0) characterCast = outlineRes.outline.characterCast;
            if (!previousSummary) previousSummary = synopsis;

            for (let idx = 0; idx < outlineRes.outline.chapters.length; idx++) {
              const chPlan = outlineRes.outline.chapters[idx];
              plannedChapters.push({
                ...chPlan,
                chapterNumber: startChapNum + idx,
                targetPagesForChapter: Math.max(8, Math.min(12, chPlan.targetPagesForChapter || 9)),
              });
            }
            saveCheckpoint();
          }

          const chPlan = plannedChapters[completedChapters.length];
          if (!chPlan) break;

          const chapNum = completedChapters.length + 1;
          const avgPagesPerChap =
            completedChapters.length >= 2
              ? Math.max(2, (currentPages - 2) / completedChapters.length)
              : 6;
          const estTotalChaps = Math.min(
            MAX_DAILY_CHAPTERS,
            Math.max(
              plannedChapters.length,
              completedChapters.length +
                Math.max(1, Math.ceil((targetPages - currentPages) / avgPagesPerChap))
            )
          );

          dailyBookRuntime.activeStatusMessage = `Writing ${language.toUpperCase()} Chapter ${chapNum}/${estTotalChaps} [${blueprint.formatStyle}] (~${currentPages}/${targetPages} pages): ${chPlan.chapterTitle}`;
          dailyBookRuntime.activeProgress = {
            completedChapters: completedChapters.length,
            totalChapters: estTotalChaps,
            estimatedPagesGenerated: currentPages,
            targetPages,
          };

          const chapterPayload = {
            bookTitle: title || blueprint.titleOrStory.split(':')[0] || 'Kitaaba Guyyaa',
            subtitle,
            language,
            genre: blueprint.genre,
            narrativePov: effectiveNarrativePov,
            tone: blueprint.tone,
            formatStyle: blueprint.formatStyle,
            literaryRegister: blueprint.literaryRegister,
            literaryDepth: 'sophisticated',
            themesOrMotifs: blueprint.themesOrMotifs,
            charactersOrSetting: blueprint.charactersOrSetting,
            characterCast,
            chapterNumber: chapNum,
            totalChapters: estTotalChaps,
            chapterTitle: chPlan.chapterTitle,
            chapterSummary: chPlan.summary,
            narrativeArcBeat: chPlan.narrativeArcBeat,
            settingCue: chPlan.settingCue,
            epigraphPrompt: chPlan.epigraphPrompt,
            sections: chPlan.sections,
            targetPagesForChapter: chPlan.targetPagesForChapter,
            previousSummary: previousSummary || synopsis,
            personalDevMode: blueprint.personalDevMode,
            disciplines,
            quotaMode: cfg.quotaMode || 'max-daily',
            preferredModel: cfg.preferredModel || 'gemini-3.5-flash-lite',
          };

          let chRes;
          try {
            chRes = await generateChapterCore(chapterPayload);
          } catch (chapErr) {
            if (isTransient503Error(chapErr)) {
              await briefYieldAbortable(2500);
              chRes = await generateChapterCore(chapterPayload);
            } else {
              throw chapErr;
            }
          }

          let assembledChapter: typeof chRes.chapter & {
            chapterNumber: number;
            targetPagesForChapter: number;
            evidencePack?: Record<string, unknown>;
          } = {
            chapterNumber: chapNum,
            ...chRes.chapter,
            targetPagesForChapter: chPlan.targetPagesForChapter,
          };

          // Expand concise chapters so each chapter contributes deep multi-page content
          const singleChapterPages = estimateBookFormattedPagesServer([assembledChapter]) - 2;
          if (singleChapterPages < 4 && Array.isArray(assembledChapter.sections) && assembledChapter.sections.length > 0) {
            try {
              const part2Res = await generateChapterCore({
                ...chapterPayload,
                chapterTitle: `${chPlan.chapterTitle} — Kutaa II`,
                chapterSummary: `Continue and deepen Chapter ${chapNum} (${chPlan.chapterTitle}) with 4 new scenes/analytical expansions following cleanly from the opening scenes—zero repetition.`,
                sections: [
                  'Itti Fufiinsa Seenaa fi Xiinxala Gadi Fageenyaa',
                  'Marii fi Wal-diddaa Haaraa',
                  'Ibsa Yaadaa fi Fakkeenya Qabatamaa',
                  'Xumura Kutaa fi Qophii Boqonnaa Itti Aanu',
                ],
                previousSummary: String(
                  chRes.chapter.continuitySummary || chPlan.summary || previousSummary
                ),
              });
              const extraSections = Array.isArray(part2Res.chapter.sections)
                ? part2Res.chapter.sections
                : [];
              if (extraSections.length > 0) {
                assembledChapter = {
                  ...assembledChapter,
                  sections: [...assembledChapter.sections, ...extraSections],
                  continuitySummary:
                    part2Res.chapter.continuitySummary || assembledChapter.continuitySummary,
                };
              }
            } catch {
              // Keep base chapter if expansion fails transiently
            }
          }

          // Non-blocking search-grounded evidence & citation pack for Personal Development daily editions
          if (blueprint.personalDevMode && completedChapters.length < 18) {
            try {
              const gRes = await groundChapterEvidenceCore({
                bookTitle: title || blueprint.titleOrStory.split(':')[0] || 'Kitaaba Guyyaa',
                chapterTitle: String(assembledChapter.chapterTitle || chPlan.chapterTitle),
                chapterNumber: chapNum,
                language,
                genre: blueprint.genre,
                thesis: String(assembledChapter.narrativeArcBeat || chPlan.summary || ''),
                disciplineInsights: Array.isArray(assembledChapter.disciplineInsights)
                  ? assembledChapter.disciplineInsights
                  : [],
                excerpt: Array.isArray(assembledChapter.sections)
                  ? assembledChapter.sections
                      .slice(0, 2)
                      .map((s: { heading?: string; paragraphs?: string[] }) =>
                        `${s.heading || ''}: ${(s.paragraphs || []).slice(0, 2).join(' ')}`
                      )
                      .join('\n')
                      .slice(0, 2000)
                  : '',
                quotaMode: cfg.quotaMode || 'max-daily',
                preferredModel: cfg.preferredModel || 'gemini-3.5-flash-lite',
              });
              assembledChapter = {
                ...assembledChapter,
                evidencePack: gRes.evidencePack,
              };
            } catch {
              // Keep chapter intact if search grounding transiently hits quota
            }
          }

          completedChapters.push(assembledChapter);
          previousSummary = String(
            assembledChapter.continuitySummary || chPlan.summary || previousSummary
          );
          saveCheckpoint();

          const updatedPages = estimateBookFormattedPagesServer(completedChapters, synopsis);
          dailyBookRuntime.activeProgress = {
            completedChapters: completedChapters.length,
            totalChapters: Math.max(plannedChapters.length, estTotalChaps),
            estimatedPagesGenerated: updatedPages,
            targetPages,
          };

          if (updatedPages < targetPages && completedChapters.length < MAX_DAILY_CHAPTERS) {
            await briefYieldAbortable(450);
          }
        }

        const actualFormattedPages = estimateBookFormattedPagesServer(completedChapters, synopsis);
        const compiledBibliography = compileServerBookBibliography(completedChapters);
        const nowIso = new Date().toISOString();
        const dailyBook: Record<string, unknown> = {
          id: `daily_${dateKey.replace(/-/g, '')}_${Date.now().toString(36)}`,
          promptInput: blueprint.titleOrStory,
          title: title || blueprint.titleOrStory.split(':')[0] || 'Kitaaba Guyyaa',
          subtitle,
          synopsis,
          language,
          genre: blueprint.genre,
          narrativePov: effectiveNarrativePov,
          tone: blueprint.tone,
          formatStyle: blueprint.formatStyle,
          literaryRegister: blueprint.literaryRegister,
          literaryDepth: 'sophisticated',
          personalDevTrack: blueprint.personalDevMode,
          disciplinesIncluded: disciplines,
          citationStyle: 'apa',
          evidenceGroundingEnabled: blueprint.personalDevMode,
          ...(compiledBibliography.length > 0 ? { bibliography: compiledBibliography } : {}),
          themesOrMotifs: blueprint.themesOrMotifs,
          targetPages: Math.max(targetPages, actualFormattedPages),
          provider: 'gemini-free',
          chapters: completedChapters,
          dailyEditionDateKey: dateKey,
          dailyEditionTrack: resolvedTrack,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        delete dailyBookStore.draftsByDate[dateKey];
        dailyBookStore.booksByDate[dateKey] = dailyBook;
        dailyBookStore.config.lastRunDateKey = dateKey;
        dailyBookStore.config.lastBookId = String(dailyBook.id);
        dailyBookStore.config.lastBookTitle = String(dailyBook.title);
        dailyBookStore.config.lastGeneratedAtIso = nowIso;
        dailyBookStore.config.lastError = null;
        dailyBookStore.config.history = [
          {
            dateKey,
            bookId: String(dailyBook.id),
            title: String(dailyBook.title),
            track: resolvedTrack,
            language,
            formatStyle: blueprint.formatStyle,
            setting: blueprint.charactersOrSetting.slice(0, 140),
            synopsis: synopsis.slice(0, 240),
            seedId: blueprint.seedId,
            createdAtIso: nowIso,
          },
          ...dailyBookStore.config.history.filter(
            (h) => h.bookId !== String(dailyBook.id)
          ),
        ].slice(0, 120);
        mergeKnownLibraryBooks([
          {
            title: String(dailyBook.title),
            genre: blueprint.genre,
            formatStyle: blueprint.formatStyle,
            themesOrMotifs: blueprint.themesOrMotifs.slice(0, 240),
            synopsis: synopsis.slice(0, 240),
            dateKey,
          },
        ]);
        saveDailyBookStore();
        return dailyBook;
      } catch (err) {
        const { message } = extractApiError(err);
        dailyBookStore.config.lastError = message;
        dailyBookRuntime.nextAutoRetryAtMs = Date.now() + 20 * 60_000;
        saveDailyBookStore();
        throw err;
      } finally {
        dailyBookRuntime.inFlightPromise = null;
        dailyBookRuntime.activeStatusMessage = null;
        dailyBookRuntime.activeProgress = null;
      }
    })();

    dailyBookRuntime.inFlightPromise = task;
    return task;
  }

  async function maybeRunScheduledDailyBook(): Promise<void> {
    if (!dailyBookStore.config.enabled || !process.env.GEMINI_API_KEY) return;
    if (dailyBookRuntime.inFlightPromise) return;
    if (Date.now() < dailyBookRuntime.nextAutoRetryAtMs) return;
    const resetInfo = getPacificResetInfo(Date.now());
    if (
      dailyBookStore.config.lastRunDateKey === resetInfo.ptDateKey &&
      dailyBookStore.booksByDate[resetInfo.ptDateKey]
    ) {
      return;
    }
    try {
      await runDailyAutoBookGeneration({ force: false });
    } catch {
      // Transient quota/busy errors automatically retry after backoff
    }
  }

  app.post('/api/ai/outline', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const result = await generateOutlineCore(req.body ?? {}, disconnect.signal);
      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      const explicitCode = (err as Error & { statusCode?: number })?.statusCode;
      if (!res.writableEnded) {
        res.status(explicitCode ?? status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  function sanitizeExternalHttpUrl(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString().slice(0, 800);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  function extractJsonBlock(rawText: string): Record<string, unknown> | null {
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    try {
      return parseModelJson<Record<string, unknown>>(trimmed);
    } catch {
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced?.[1]) {
        try {
          return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
        } catch {
          // continue to brace scan
        }
      }
      const firstBrace = trimmed.indexOf('{');
      const lastBrace = trimmed.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  function compileServerBookBibliography(
    chapters: Array<Record<string, unknown>>
  ): Array<Record<string, unknown>> {
    const byKey = new Map<string, Record<string, unknown>>();
    for (const ch of chapters) {
      const ep = ch.evidencePack as { sources?: Array<Record<string, unknown>> } | undefined;
      if (!ep || !Array.isArray(ep.sources)) continue;
      const chNum = Number(ch.chapterNumber || 1);
      for (const s of ep.sources) {
        const title = String(s.title ?? '').trim();
        if (!title) continue;
        const safeUrl = sanitizeExternalHttpUrl(s.url);
        const key = safeUrl
          ? `url:${safeUrl.toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '')}`
          : `ta:${title.toLowerCase()}|${String(s.authors ?? '').toLowerCase()}`;
        const existing = byKey.get(key);
        if (existing) {
          const prevChs = Array.isArray(existing.citedInChapters)
            ? (existing.citedInChapters as number[])
            : [];
          if (!prevChs.includes(chNum)) {
            existing.citedInChapters = [...prevChs, chNum].sort((a, b) => a - b);
          }
          if (!existing.url && safeUrl) existing.url = safeUrl;
          if (s.verifiedBySearch && safeUrl) existing.verifiedBySearch = true;
        } else {
          byKey.set(key, {
            ...s,
            title: title.slice(0, 260),
            ...(safeUrl ? { url: safeUrl } : {}),
            verifiedBySearch: Boolean(s.verifiedBySearch && safeUrl),
            citedInChapters: [chNum],
          });
        }
      }
    }
    return Array.from(byKey.values()).slice(0, 150);
  }

  async function groundChapterEvidenceCore(
    params: Record<string, unknown>,
    signal?: AbortSignal
  ) {
    const bookTitle = String(params.bookTitle ?? '').trim().slice(0, 240);
    const chapterTitle = String(params.chapterTitle ?? '').trim().slice(0, 240);
    const chapterNumber = Math.max(1, Math.min(200, Math.round(Number(params.chapterNumber) || 1)));
    const language = String(params.language ?? 'en').trim().slice(0, 24);
    const genre = String(params.genre ?? '').trim().slice(0, 120);
    const thesis = String(params.thesis ?? '').trim().slice(0, 1000);
    const excerpt = String(params.excerpt ?? '').trim().slice(0, 3000);
    const insights = Array.isArray(params.disciplineInsights)
      ? params.disciplineInsights.slice(0, 8)
      : [];
    const strategy = normalizeQuotaStrategy(params.quotaMode);
    const preferredModel = normalizePreferredModel(params.preferredModel);

    if (!chapterTitle) {
      const err = new Error('Missing chapterTitle for evidence grounding.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }

    const insightSummary = insights
      .map((item) => {
        const obj = item as { discipline?: string; conceptName?: string; keyThinkerOrTheory?: string };
        return `- ${obj.discipline || 'Concept'}: ${obj.conceptName || ''}${
          obj.keyThinkerOrTheory ? ` (${obj.keyThinkerOrTheory})` : ''
        }`;
      })
      .filter((s) => s.length > 4)
      .join('\n');

    const prompt = [
      `Conduct rigorous, evidence-based scholarly verification using Google Search for the following book chapter.`,
      bookTitle ? `Book Title: ${bookTitle}` : '',
      `Chapter ${chapterNumber}: ${chapterTitle}`,
      genre ? `Genre / Domain: ${genre}` : '',
      thesis ? `Core Thesis / Summary: ${thesis}` : '',
      insightSummary ? `Key Concepts & Thinkers:\n${insightSummary}` : '',
      excerpt ? `Chapter Excerpt:\n${excerpt}` : '',
      `Language Context: ${language}. Write the analytical fields (claim, evidenceSummary, counterArguments, limitations) in clear English so readers and reviewers across languages can audit citations cleanly, while preserving original Afaan Oromoo / multilingual concept names where relevant.`,
      `Return ONLY valid JSON (no markdown commentary outside the JSON object) matching this exact structure:`,
      `{
  "claims": [
    {
      "claim": "Specific empirical or theoretical claim from the chapter",
      "status": "supported | contested | conceptual",
      "evidenceSummary": "Concise 1-2 sentence synthesis of what research shows, including effect nuance"
    }
  ],
  "counterArguments": [
    "Strongest credible academic critique, alternative framework, or replication nuance (2-4 items)"
  ],
  "limitations": [
    "Scope boundary, cultural/contextual limit, or methodological constraint (2-3 items)"
  ],
  "references": [
    {
      "title": "Exact title of real peer-reviewed paper, classic book, or institutional report",
      "authors": "Author surname(s) and initials",
      "year": "YYYY",
      "publisherOrVenue": "Journal, publisher, or organization",
      "sourceType": "peer-reviewed | book | report | web | primary-source"
    }
  ]
}`,
      `Rules: NEVER invent DOIs, fake page numbers, or fake URLs. Include 3-5 core claims, 2-3 strong counter-arguments, 2-3 explicit limitations, and 4-6 authentic scholarly references.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = getGeminiClient();
    const modelOrder = resolveTextModelOrder(strategy, preferredModel);
    let activeModel = modelOrder[0] || 'gemini-4-hydrogen';

    const interaction = await callWithModelFallback(
      modelOrder,
      (model, attemptSignal) =>
        ai.interactions.create(
          {
            model,
            input: prompt,
            system_instruction:
              'You are a rigorous academic research editor and fact-checker. Use Google Search to locate authoritative, peer-reviewed, institutional, and classic primary references. Distinguish well-supported empirical claims from contested findings and purely conceptual/philosophical arguments. Output ONLY valid JSON.',
            tools: [{ type: 'google_search' }],
            store: false,
            generation_config: {
              thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
            },
          },
          { signal: attemptSignal }
        ),
      signal,
      (model) => {
        activeModel = model;
      },
      { attemptTimeoutMs: 75_000 }
    );

    const searchSourcesByUrl = new Map<
      string,
      { url: string; title: string; hostname?: string }
    >();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                const safeUrl = sanitizeExternalHttpUrl(ann.url);
                if (!safeUrl || searchSourcesByUrl.has(safeUrl)) continue;
                let host = '';
                try {
                  host = new URL(safeUrl).hostname.replace(/^www\./, '');
                } catch {
                  host = '';
                }
                searchSourcesByUrl.set(safeUrl, {
                  url: safeUrl,
                  title: String(ann.title || host || 'Verified Web Reference').trim().slice(0, 240),
                  hostname: host || undefined,
                });
              }
            }
          }
        }
      }
    }

    const parsed = extractJsonBlock(interaction.output_text ?? '') ?? {};
    const validClaimStatuses = new Set(['supported', 'contested', 'conceptual']);
    const validSourceTypes = new Set(['peer-reviewed', 'book', 'report', 'web', 'primary-source']);

    const rawClaims = Array.isArray(parsed.claims) ? parsed.claims : [];
    const claims = rawClaims
      .slice(0, 8)
      .map((c) => {
        const obj = c as Record<string, unknown>;
        const claimText = String(obj.claim ?? '').trim().slice(0, 420);
        const evidenceSummary = String(obj.evidenceSummary ?? '').trim().slice(0, 600);
        const rawStatus = String(obj.status ?? 'conceptual').toLowerCase();
        const status = (
          validClaimStatuses.has(rawStatus) ? rawStatus : 'conceptual'
        ) as 'supported' | 'contested' | 'conceptual';
        return { claim: claimText, status, evidenceSummary };
      })
      .filter((c) => c.claim && c.evidenceSummary);

    const counterArguments = Array.isArray(parsed.counterArguments)
      ? parsed.counterArguments
          .map((item) => String(item ?? '').trim().slice(0, 500))
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const limitations = Array.isArray(parsed.limitations)
      ? parsed.limitations
          .map((item) => String(item ?? '').trim().slice(0, 500))
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const sources: Array<{
      id: string;
      title: string;
      authors?: string;
      year?: string;
      publisherOrVenue?: string;
      url?: string;
      sourceType: 'peer-reviewed' | 'book' | 'report' | 'web' | 'primary-source';
      verifiedBySearch: boolean;
      chapterNumber: number;
      citedInChapters: number[];
      confidence: 'high' | 'moderate' | 'needs-review';
    }> = [];

    const seenTitles = new Set<string>();
    const searchList = Array.from(searchSourcesByUrl.values());

    // First add Google Search-verified web citation sources directly from url_citation annotations
    searchList.slice(0, 8).forEach((s, idx) => {
      const normTitle = s.title.toLowerCase();
      seenTitles.add(normTitle);
      sources.push({
        id: `src_ch${chapterNumber}_web_${idx + 1}`,
        title: s.title,
        publisherOrVenue: s.hostname,
        url: s.url,
        sourceType: /doi\.org|pubmed|ncbi|scholar|jstor|springer|nature|science|wiley|sciencedirect|arxiv/i.test(
          s.url
        )
          ? 'peer-reviewed'
          : /\.gov|\.edu|\.org|who\.int|worldbank|unesco|imf/i.test(s.hostname || '')
            ? 'report'
            : 'web',
        verifiedBySearch: true,
        chapterNumber,
        citedInChapters: [chapterNumber],
        confidence: 'high',
      });
    });

    // Next add structured classic/scholarly references (marked moderate/verify edition if no live url_citation matched)
    const rawRefs = Array.isArray(parsed.references) ? parsed.references : [];
    rawRefs.slice(0, 8).forEach((r, idx) => {
      const obj = r as Record<string, unknown>;
      const refTitle = String(obj.title ?? '').trim().slice(0, 260);
      if (!refTitle) return;
      const normRef = refTitle.toLowerCase();
      if (seenTitles.has(normRef)) return;
      seenTitles.add(normRef);

      const rawType = String(obj.sourceType ?? 'book').toLowerCase();
      const sourceType = (
        validSourceTypes.has(rawType) ? rawType : 'book'
      ) as 'peer-reviewed' | 'book' | 'report' | 'web' | 'primary-source';

      // Match a live search citation URL if the title overlaps strongly
      const matchedSearch = searchList.find((s) => {
        const words = normRef
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 5)
          .slice(0, 4);
        return (
          words.length >= 2 &&
          words.filter((w) => s.title.toLowerCase().includes(w) || s.url.toLowerCase().includes(w)).length >= 2
        );
      });

      sources.push({
        id: `src_ch${chapterNumber}_ref_${idx + 1}`,
        title: refTitle,
        authors: String(obj.authors ?? '').trim().slice(0, 180) || undefined,
        year: String(obj.year ?? '').trim().slice(0, 16) || undefined,
        publisherOrVenue: String(obj.publisherOrVenue ?? '').trim().slice(0, 180) || undefined,
        url: matchedSearch?.url,
        sourceType,
        verifiedBySearch: Boolean(matchedSearch?.url),
        chapterNumber,
        citedInChapters: [chapterNumber],
        confidence: matchedSearch?.url ? 'high' : 'moderate',
      });
    });

    const evidencePack = {
      claims,
      counterArguments,
      limitations,
      sources: sources.slice(0, 14),
      groundedAtIso: new Date().toISOString(),
      searchGrounded: searchSourcesByUrl.size > 0,
    };

    return { evidencePack, activeModel };
  }

  app.post('/api/ai/evidence-ground', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const result = await groundChapterEvidenceCore(req.body ?? {}, disconnect.signal);
      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      const explicitCode = (err as Error & { statusCode?: number })?.statusCode;
      if (!res.writableEnded) {
        res.status(explicitCode ?? status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/chapter', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const result = await generateChapterCore(req.body ?? {}, disconnect.signal);
      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      const explicitCode = (err as Error & { statusCode?: number })?.statusCode;
      if (!res.writableEnded) {
        res.status(explicitCode ?? status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/translate', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        texts,
        targetLanguage = 'en',
        sourceLanguage = 'auto',
        quotaMode = 'max-daily',
        preferredModel,
      } = req.body ?? {};
      if (!Array.isArray(texts) || texts.length === 0) {
        res.status(400).json({ error: 'Provide a non-empty array of texts to translate.' });
        return;
      }

      const cleanTexts = texts
        .slice(0, 120)
        .map((t: unknown) => String(t ?? '').trim());
      const cacheKey = JSON.stringify([targetLanguage, sourceLanguage, cleanTexts]);
      const cached = maxDailyTranslationCache.get(cacheKey);
      if (cached && cached.length === cleanTexts.length) {
        dailyQuotaTracker.cacheHitsToday += 1;
        res.json({ translations: cached, cached: true });
        return;
      }

      const ai = getGeminiClient();
      const langRule = getLanguageInstruction(String(targetLanguage));
      const strategy = normalizeQuotaStrategy(quotaMode);

      let activeModel = '';
      const response = await callWithModelFallback(
        resolveTextModelOrder(strategy, preferredModel),
        (model) =>
          ai.models.generateContent({
            model,
            contents: `Translate each item in this JSON array into the target language accurately while preserving tone, dialogue attribution, and cultural terms:\n${JSON.stringify(cleanTexts)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction: `You are a literary translator specializing in Ethiopian and East African languages (${sourceLanguage} -> ${targetLanguage}). ${langRule} Return a JSON object with a "translations" string array containing the exact same number of items (${cleanTexts.length}) in matching order.`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['translations'],
                properties: {
                  translations: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
              },
            },
          }),
        disconnect.signal,
        (model) => {
          activeModel = model;
        }
      );

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty translation response.' });
        return;
      }

      const parsed = parseModelJson<{ translations?: string[] }>(rawJson);
      const rawList = Array.isArray(parsed.translations) ? parsed.translations : [];
      const translations = cleanTexts.map((orig, idx) => {
        const translated = String(rawList[idx] ?? '').trim();
        return translated || orig;
      });

      if (maxDailyTranslationCache.size >= 120) {
        const firstKey = maxDailyTranslationCache.keys().next().value;
        if (firstKey) maxDailyTranslationCache.delete(firstKey);
      }
      maxDailyTranslationCache.set(cacheKey, translations);

      res.json({ translations, activeModel });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/transform-chapter', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        mode = 'expand',
        targetLanguage = 'om',
        bookTitle = 'Manuscript',
        chapterTitle,
        sections,
        characterCast = [],
        literaryRegister = 'classical-literary',
        enforceThirdPerson = false,
        editNotes = '',
        quotaMode = 'balanced',
        preferredModel,
      } = req.body ?? {};

      if (!chapterTitle || !Array.isArray(sections) || sections.length === 0) {
        res.status(400).json({ error: 'Missing chapterTitle or sections to transform.' });
        return;
      }

      const cleanMode =
        mode === 'translate' ||
        mode === 'dialogue' ||
        mode === 'expand' ||
        mode === 'polish' ||
        mode === 'auto-edit' ||
        mode === 'third-person'
          ? mode
          : 'expand';
      const strategy = normalizeQuotaStrategy(quotaMode);
      const ai = getGeminiClient();
      const langStr = String(targetLanguage);
      const langRule = getLanguageInstruction(langStr);
      const registerRule = getLiteraryRegisterInstruction(String(literaryRegister));
      const craftRule = getSophisticatedLanguageCraft(langStr, 'sophisticated');

      const castLine =
        Array.isArray(characterCast) && characterCast.length > 0
          ? `Characters: ${characterCast
              .slice(0, 14)
              .map((c: { name?: string; gender?: string; ageGroup?: string }) =>
                `${c.name} (${c.gender || 'neutral'}, ${c.ageGroup || 'adult'})`
              )
              .join(', ')}`
          : '';

      const thirdPersonDirective =
        enforceThirdPerson || cleanMode === 'third-person'
          ? ' STRICT NARRATOR RULE: Rewrite all narrative prose strictly in Third Person (character names and third-person pronouns like inni/isheen/isaan or he/she/they). Do NOT leave first-person narration ("ani", "na", "koo", "nuti", "I", "me", "my", "we") outside quoted character dialogue.'
          : '';
      const userNotesDirective =
        typeof editNotes === 'string' && editNotes.trim()
          ? ` Editor Instructions: ${editNotes.trim().slice(0, 500)}`
          : '';

      const modeDirection =
        cleanMode === 'translate'
          ? `Translate this entire chapter faithfully into ${targetLanguage}, keeping headings, literary nuance, proverbs, cultural names, and quoted speech attribution clear.`
          : cleanMode === 'dialogue'
            ? `Rewrite this chapter as expressive multi-voice character dialogue with vivid stage beats and clear speaker attributions (e.g., CharacterName: "..." or "..." jedhe/jette/said/አለ CharacterName) so every voice actor has distinct spoken lines.`
            : cleanMode === 'third-person'
              ? `Convert this chapter's narration cleanly into Third Person Limited/Omniscient while preserving plot events, emotional depth, cultural names, and keeping all quoted character dialogue faithful verbatim.`
              : cleanMode === 'auto-edit'
                ? `Perform a comprehensive senior book editor pass on this chapter: fix grammar, spelling, punctuation, and Qubee/Fidel orthography (including accurate Afaan Oromoo doubled vowels and gemination where applicable); remove repetitive phrasing and filler; tighten paragraph cadence and clarity while preserving the author's meaning and every key scene; ensure clean speaker attribution for audio narration; and supply a refined settingCue, epigraph, and culturalNotes glossary.`
                : cleanMode === 'polish'
                  ? `Perform a senior literary edit and elevated stylistic polish: sharpen prose rhythm, deepen interior psychological nuance, weave in authentic cultural idioms/proverbs where natural, ensure razor-sharp speaker attribution, and supply an apt chapter epigraph, settingCue, and culturalNotes glossary.`
                  : `Expand and enrich this chapter (~1.7x detail) with deeper sensory atmosphere, character emotions, and natural dialogue while preserving the existing plot progression.`;

      let activeModel = '';
      const response = await callWithModelFallback(
        resolveTextModelOrder(strategy, preferredModel),
        (model) =>
          ai.models.generateContent({
            model,
            contents: `Book: ${bookTitle}\nChapter: ${chapterTitle}\n${castLine}\n\nTask: ${modeDirection}${thirdPersonDirective}${userNotesDirective}\n\nOriginal Sections JSON:\n${JSON.stringify(sections)}`,
            config: {
              thinkingConfig: {
                thinkingLevel:
                  model === 'gemini-3.5-flash-lite' || strategy === 'max-daily'
                    ? ThinkingLevel.LOW
                    : cleanMode === 'polish' || cleanMode === 'auto-edit'
                      ? ThinkingLevel.MEDIUM
                      : ThinkingLevel.LOW,
              },
              systemInstruction: `You are an expert multilingual Ethiopian literary editor and dramatic writer. ${langRule} ${registerRule} ${craftRule} Always return valid JSON with chapterTitle, settingCue, epigraph, sections, culturalNotes, and continuitySummary.`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['chapterTitle', 'sections'],
                properties: {
                  chapterTitle: { type: Type.STRING },
                  settingCue: { type: Type.STRING },
                  epigraph: {
                    type: Type.OBJECT,
                    required: ['quote', 'attribution'],
                    properties: {
                      quote: { type: Type.STRING },
                      attribution: { type: Type.STRING },
                    },
                  },
                  sections: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['heading', 'paragraphs'],
                      properties: {
                        heading: { type: Type.STRING },
                        paragraphs: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                      },
                    },
                  },
                  culturalNotes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['term', 'meaning'],
                      properties: {
                        term: { type: Type.STRING },
                        meaning: { type: Type.STRING },
                      },
                    },
                  },
                  continuitySummary: { type: Type.STRING },
                },
              },
            },
          }),
        disconnect.signal,
        (model) => {
          activeModel = model;
        }
      );

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty transformed chapter.' });
        return;
      }

      const parsed = parseModelJson<{
        chapterTitle?: string;
        settingCue?: string;
        epigraph?: { quote?: string; attribution?: string };
        sections?: Array<{ heading?: string; paragraphs?: string[] }>;
        culturalNotes?: Array<{ term?: string; meaning?: string }>;
        continuitySummary?: string;
      }>(rawJson);

      const nextSections = Array.isArray(parsed.sections)
        ? parsed.sections
            .map((s) => ({
              heading: String(s.heading ?? '').trim(),
              paragraphs: Array.isArray(s.paragraphs)
                ? s.paragraphs.map((p) => String(p).trim()).filter(Boolean)
                : [],
            }))
            .filter((s) => s.paragraphs.length > 0)
        : [];

      if (nextSections.length === 0) {
        res.status(502).json({ error: 'Transformed chapter returned empty sections.' });
        return;
      }

      const epQuote = parsed.epigraph?.quote?.trim() || '';
      res.json({
        chapterTitle: parsed.chapterTitle?.trim() || String(chapterTitle),
        settingCue: parsed.settingCue?.trim() || undefined,
        epigraph: epQuote
          ? {
              quote: epQuote,
              attribution: parsed.epigraph?.attribution?.trim() || undefined,
            }
          : undefined,
        sections: nextSections,
        culturalNotes: Array.isArray(parsed.culturalNotes)
          ? parsed.culturalNotes
              .map((n) => ({
                term: String(n.term ?? '').trim(),
                meaning: String(n.meaning ?? '').trim(),
              }))
              .filter((n) => n.term && n.meaning)
          : undefined,
        continuitySummary: parsed.continuitySummary?.trim() || '',
        activeModel,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/recommend-oromo-titles', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        genre = 'Love & Romance Fiction (Jaalala)',
        formatStyle = 'novel-acts',
        literaryRegister = 'classical-literary',
        narrativePov = 'Third Person Limited',
        tone = 'Poetic & Reflective',
        focusMode = 'love-golden',
        seedIdea = '',
        excludeTitles = [],
        count = 3,
        quotaMode = 'balanced',
        preferredModel,
      } = req.body ?? {};

      const strategy = normalizeQuotaStrategy(quotaMode);
      const requestedCount = Math.max(2, Math.min(5, Math.round(Number(count) || 3)));
      const ai = getGeminiClient();
      const formatRule = getFormatStyleInstruction(String(formatStyle));
      const registerRule = getLiteraryRegisterInstruction(String(literaryRegister));
      const isLoveGolden =
        focusMode === 'love-golden' || /love|romance|jaalala/i.test(String(genre));
      const excludedNote =
        Array.isArray(excludeTitles) && excludeTitles.length > 0
          ? `Do NOT repeat or closely imitate these titles: ${excludeTitles
              .slice(-15)
              .map((t) => String(t).trim())
              .filter(Boolean)
              .join('; ')}.`
          : '';

      const promptInput = [
        isLoveGolden
          ? `Recommend ${requestedCount} original, golden-quality, love-based classical Afaan Oromoo fiction book titles and story blueprints centered on jaalala (devoted love), waadaa (sacred vow), emotional yearning, araara (reconciliation), or noble affection across Oromia.`
          : `Recommend ${requestedCount} original, very classical, high-literary-yield Afaan Oromoo fiction book titles and story blueprints.`,
        `Target Genre: ${isLoveGolden ? 'Love & Romance Fiction (Jaalala)' : genre}`,
        `Format Style: ${formatStyle} (${formatRule})`,
        `Prose Register: ${literaryRegister} (${registerRule})`,
        `Narrative POV: ${narrativePov} | Tone: ${tone}`,
        String(seedIdea || '').trim()
          ? `Writer Seed Idea or Motif to Elevate: "${String(seedIdea).trim()}"`
          : '',
        excludedNote,
        `Requirements for each blueprint:
- "titleOromo": A striking, timeless, golden-standard Afaan Oromoo title (strict Qubee spelling with proper long vowels aa/ee/ii/oo/uu, digraphs dh/ny/ch/ph/sh, and apostrophe glottal stops).
- "subtitleEnglish": Poetic, accurate English rendering of the title.
- "premiseOromo": 2 to 3 rich sentences in fluent, authentic Afaan Oromoo presenting a deep central emotional/moral conflict (${isLoveGolden ? 'two unforgettable hearts tested by distance, family honor, unspoken letters, safuu, or life purpose—delivering golden literary emotion without shallow clichés' : 'Safuu, Gadaa covenant, family honor, historical witness, love vs. duty, ecological stewardship, or ancestral riddle'}) that naturally sustains 18-36 pages of fiction.
- "literaryYieldNote": 1 concise English editorial note explaining why this title & premise yield golden-quality chapters, symbolic motifs, and tender multi-voice dialogue.
- "proverbAnchor": 1 authentic Afaan Oromoo proverb (mammaaksa) matching ${isLoveGolden ? 'love, patience, or fidelity' : 'the central theme'}.
- "themes": 3-4 concise thematic motifs.
- "charactersOrSetting": Named Oromo male and female leads plus elders with gender/age roles and vivid Ethiopian/Oromia geographic setting (e.g., Jimma, Baalee, Harar, Asallaa, Bishooftuu, Finfinnee).
- "suggestedPages": An integer between 18 and 36 fitting the scope.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      let activeModel = '';
      const interaction = await callWithModelFallback(
        resolveTextModelOrder(strategy, preferredModel),
        (model) =>
          ai.interactions.create({
            model,
            input: promptInput,
            system_instruction: isLoveGolden
              ? 'You are a golden-era master of romantic and classical Afaan Oromoo literature, celebrated for poetic Qubee prose, safuu ethics, emotional intimacy, and timeless Ethiopian love stories. Generate high-yield love-based fiction titles and blueprints with flawless Qubee orthography and genuine dramatic depth. Never include shallow clichés or placeholder names.'
              : 'You are a distinguished scholar of classical Afaan Oromoo literature, Gadaa oral traditions, and Qubee novelists. Generate high-yield classical Oromo fiction titles and blueprints with flawless Qubee orthography and genuine dramatic depth. Never include clichés or generic placeholder names.',
            store: false,
            ...(model === 'gemini-4-hydrogen'
              ? { generation_config: { thinking_level: 'low' as const } }
              : {}),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                required: ['recommendations'],
                properties: {
                  recommendations: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: [
                        'titleOromo',
                        'subtitleEnglish',
                        'premiseOromo',
                        'literaryYieldNote',
                        'proverbAnchor',
                        'themes',
                        'charactersOrSetting',
                        'genre',
                        'formatStyle',
                        'literaryRegister',
                        'narrativePov',
                        'tone',
                        'suggestedPages',
                      ],
                      properties: {
                        titleOromo: { type: 'string' },
                        subtitleEnglish: { type: 'string' },
                        premiseOromo: { type: 'string' },
                        literaryYieldNote: { type: 'string' },
                        proverbAnchor: { type: 'string' },
                        themes: { type: 'string' },
                        charactersOrSetting: { type: 'string' },
                        genre: { type: 'string' },
                        formatStyle: { type: 'string' },
                        literaryRegister: { type: 'string' },
                        narrativePov: { type: 'string' },
                        tone: { type: 'string' },
                        suggestedPages: { type: 'integer' },
                      },
                    },
                  },
                },
              },
            },
          }),
        disconnect.signal,
        (model) => {
          activeModel = model;
        }
      );

      const rawJson = (interaction.output_text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty title recommendation response.' });
        return;
      }

      const parsed = parseModelJson<{ recommendations?: unknown[] }>(rawJson);
      const recs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
      if (recs.length === 0) {
        res.status(502).json({ error: 'No classical Afaan Oromoo titles were returned.' });
        return;
      }

      res.json({ recommendations: recs, activeModel });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  function downsampleWavForLowData(wavBuffer: Buffer): Buffer {
    try {
      if (
        wavBuffer.length < 44 ||
        wavBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
        wavBuffer.toString('ascii', 8, 12) !== 'WAVE'
      ) {
        return wavBuffer;
      }

      let offset = 12;
      let fmtAudioFormat = 0;
      let fmtChannels = 0;
      let fmtSampleRate = 0;
      let fmtBitsPerSample = 0;
      let dataOffset = -1;
      let dataSize = 0;

      while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        const payloadStart = offset + 8;
        if (chunkId === 'fmt ' && chunkSize >= 16 && payloadStart + 16 <= wavBuffer.length) {
          fmtAudioFormat = wavBuffer.readUInt16LE(payloadStart);
          fmtChannels = wavBuffer.readUInt16LE(payloadStart + 2);
          fmtSampleRate = wavBuffer.readUInt32LE(payloadStart + 4);
          fmtBitsPerSample = wavBuffer.readUInt16LE(payloadStart + 14);
        } else if (chunkId === 'data') {
          dataOffset = payloadStart;
          dataSize = Math.min(chunkSize, wavBuffer.length - payloadStart);
          break;
        }
        offset = payloadStart + chunkSize + (chunkSize % 2);
      }

      if (
        fmtAudioFormat !== 1 ||
        fmtChannels !== 1 ||
        fmtBitsPerSample !== 16 ||
        fmtSampleRate < 22050 ||
        dataOffset < 0 ||
        dataSize < 8
      ) {
        return wavBuffer;
      }

      const inSamples = Math.floor(dataSize / 2);
      const outSamples = Math.floor(inSamples / 2);
      if (outSamples < 2) return wavBuffer;

      const outSampleRate = Math.floor(fmtSampleRate / 2);
      const outDataSize = outSamples * 2;
      const out = Buffer.allocUnsafe(44 + outDataSize);

      out.write('RIFF', 0, 'ascii');
      out.writeUInt32LE(36 + outDataSize, 4);
      out.write('WAVE', 8, 'ascii');
      out.write('fmt ', 12, 'ascii');
      out.writeUInt32LE(16, 16);
      out.writeUInt16LE(1, 20);
      out.writeUInt16LE(1, 22);
      out.writeUInt32LE(outSampleRate, 24);
      out.writeUInt32LE(outSampleRate * 2, 28);
      out.writeUInt16LE(2, 32);
      out.writeUInt16LE(16, 34);
      out.write('data', 36, 'ascii');
      out.writeUInt32LE(outDataSize, 40);

      for (let i = 0; i < outSamples; i++) {
        const s0 = wavBuffer.readInt16LE(dataOffset + i * 4);
        const s1 = wavBuffer.readInt16LE(dataOffset + i * 4 + 2);
        out.writeInt16LE((s0 + s1) >> 1, 44 + i * 2);
      }

      return out;
    } catch {
      return wavBuffer;
    }
  }

  function ensureNativeReaderSpeechStyle(
    rawStyle: string,
    isOromo: boolean,
    isAmharic: boolean,
    langCode = ''
  ): string {
    const clean = String(rawStyle || '').trim();
    const lc = String(langCode || '').toLowerCase();
    if (isOromo || lc === 'om') {
      if (/CRITICAL VERBATIM RULE/i.test(clean)) {
        return clean;
      }
      const base =
        clean ||
        'Authentic native Ethiopian Afaan Oromoo speaker delivering warm highland oral-storyteller cadence';
      return `${base}. Pure native Ethiopian Oromo pronunciation with zero English accent: contrast short vs doubled long vowels (aa, ee, ii, oo, uu), crisp implosive dh, ejectives q/x/ph/c, palatal ny, geminated consonants, and glottal stop ('). CRITICAL VERBATIM RULE: Read ONLY the exact input Afaan Oromoo (Qubee) text word-for-word as written. NEVER translate, gloss, summarize, or switch into English or any other language.`;
    }
    if (isAmharic || lc === 'am') {
      if (/pure native ethiopian amharic|ejective consonants|ሳድስ/i.test(clean)) {
        return clean;
      }
      const base =
        clean ||
        'Authentic native Ethiopian Amharic speaker speaking warm literary Fidel prose';
      return `${base}. Pure native Ethiopian Amharic (አማርኛ) pronunciation with zero foreign accent: crisp ejective consonants (ጠ, ጨ, ጰ, ጸ, ቀ), clear natural consonant gemination, authentic 6th-order schwa balance, and smooth Addis Ababa phrasing. CRITICAL VERBATIM RULE: Read ONLY the exact input Amharic text verbatim without translating.`;
    }
    if (lc === 'ti') {
      if (/CRITICAL VERBATIM RULE/i.test(clean)) return clean;
      const base =
        clean || 'Authentic native Tigrigna (ትግርኛ) speaker with warm poised storytelling cadence';
      return `${base}. Pure native Tigrigna pronunciation with zero foreign accent: crisp pharyngeal consonants (ሐ, ዓ), sharp ejectives (ጠ, ጨ, ጰ, ጸ, ቀ), clear consonant gemination, and natural Highland phrasing. CRITICAL VERBATIM RULE: Read ONLY the exact input Tigrigna text verbatim without translating.`;
    }
    if (lc === 'sid') {
      if (/CRITICAL VERBATIM RULE/i.test(clean)) return clean;
      const base =
        clean || 'Authentic native Sidaamu Afoo speaker with warm highland oral cadence';
      return `${base}. Pure native Sidaamu Afoo pronunciation with zero foreign accent: clear short vs long vowels, crisp implosive dh, ejectives q/x/ph/c, and natural consonant gemination. CRITICAL VERBATIM RULE: Read ONLY the exact input Sidaamu Afoo text verbatim without translating.`;
    }
    if (lc === 'wal') {
      if (/CRITICAL VERBATIM RULE/i.test(clean)) return clean;
      const base =
        clean || 'Authentic native Wolayttatto speaker with natural expressive cadence';
      return `${base}. Pure native Wolayttatto pronunciation with zero foreign accent: accurate vowel length contrast, crisp ejectives and glottal stops, and warm natural Omotic rhythm. CRITICAL VERBATIM RULE: Read ONLY the exact input Wolayttatto text verbatim without translating.`;
    }
    if (lc === 'aa') {
      if (/CRITICAL VERBATIM RULE/i.test(clean)) return clean;
      const base =
        clean || 'Authentic native Qafaraf (Afar) speaker with crisp resonant cadence';
      return `${base}. Pure native Qafaraf (Afar) pronunciation with zero foreign accent: clear pharyngeal c and q, accurate short vs long vowel contrast, and natural tapped r. CRITICAL VERBATIM RULE: Read ONLY the exact input Afar text verbatim without translating.`;
    }
    return clean || 'Warm, expressive storyteller and clear narrator';
  }

  app.post('/api/ai/series/bible', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        premise = '',
        language = 'om',
        genre = 'Historical & Family Drama',
        tone = 'Cinematic Prestige Drama',
        eraSetting = 'Contemporary & Heritage Oromia / Ethiopia',
        targetEpisodes = 6,
        seasonNumber = 1,
        quotaMode = 'max-daily',
        preferredModel,
      } = req.body ?? {};

      const cleanPremise = String(premise || '').trim();
      if (!cleanPremise) {
        res.status(400).json({ error: 'Series premise or concept is required.' });
        return;
      }

      const epCount = Math.max(2, Math.min(12, Math.round(Number(targetEpisodes) || 6)));
      const sNum = Math.max(1, Math.min(20, Math.round(Number(seasonNumber) || 1)));
      const strategy: 'balanced' | 'max-daily' =
        quotaMode === 'balanced' ? 'balanced' : 'max-daily';
      const ai = getGeminiClient();
      const langRule = getLanguageInstruction(String(language));

      let activeModel = '';
      const response = await callWithModelFallback(
        resolveTextModelOrder(strategy, preferredModel),
        (model) =>
          ai.models.generateContent({
            model,
            contents: `Design a prestige television drama / film series bible.\n\nPremise: ${cleanPremise}\nGenre: ${genre}\nTone: ${tone}\nEra & Setting: ${eraSetting}\nSeason: ${sNum}\nPlanned Episodes in Season: ${epCount}\n\nCreate compelling multi-dimensional characters with authentic cultural names (distinct voices & secrets), a cohesive season arc with escalating stakes, 4-6 unresolved story threads for elegant episode-to-episode continuation, and an episode roadmap of exactly ${epCount} episodes where every episode ends on an earned emotional turn or cliffhanger leading naturally into the next.`,
            config: {
              thinkingConfig: {
                thinkingLevel:
                  model === 'gemini-3.5-flash-lite' || strategy === 'max-daily'
                    ? ThinkingLevel.LOW
                    : ThinkingLevel.MEDIUM,
              },
              systemInstruction: `You are an award-winning showrunner, film director, and Ethiopian literary dramatist. ${langRule} Write titles, loglines, character descriptions, and episode roadmap in the requested target language with authentic literary mastery and zero translation filler. Always use third-person framing for synopses and world descriptions. Return strictly valid JSON matching the schema.`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: [
                  'seriesTitle',
                  'tagline',
                  'logline',
                  'worldSetting',
                  'visualStyle',
                  'seasonArc',
                  'characters',
                  'openingThreads',
                  'episodeRoadmap',
                ],
                properties: {
                  seriesTitle: { type: Type.STRING },
                  tagline: { type: Type.STRING },
                  logline: { type: Type.STRING },
                  worldSetting: { type: Type.STRING },
                  visualStyle: { type: Type.STRING },
                  seasonArc: { type: Type.STRING },
                  themeMotifs: { type: Type.ARRAY, items: { type: Type.STRING } },
                  openingThreads: { type: Type.ARRAY, items: { type: Type.STRING } },
                  characters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['name', 'role', 'gender', 'ageGroup', 'arcSummary', 'voiceName'],
                      properties: {
                        name: { type: Type.STRING },
                        role: { type: Type.STRING },
                        gender: { type: Type.STRING, enum: ['male', 'female'] },
                        ageGroup: { type: Type.STRING, enum: ['child', 'young', 'adult', 'elder'] },
                        arcSummary: { type: Type.STRING },
                        secretOrFlaw: { type: Type.STRING },
                        voiceName: {
                          type: Type.STRING,
                          enum: ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'],
                        },
                      },
                    },
                  },
                  episodeRoadmap: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['episodeNumber', 'title', 'premise', 'arcTurn'],
                      properties: {
                        episodeNumber: { type: Type.NUMBER },
                        title: { type: Type.STRING },
                        premise: { type: Type.STRING },
                        arcTurn: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          }),
        disconnect.signal,
        (model) => {
          activeModel = model;
        }
      );

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty series bible.' });
        return;
      }

      const parsed = parseModelJson<Record<string, unknown>>(rawJson);
      res.json({
        seriesTitle: String(parsed.seriesTitle ?? cleanPremise.slice(0, 60)).trim(),
        tagline: String(parsed.tagline ?? '').trim(),
        logline: String(parsed.logline ?? cleanPremise).trim(),
        worldSetting: String(parsed.worldSetting ?? eraSetting).trim(),
        visualStyle: String(parsed.visualStyle ?? tone).trim(),
        seasonArc: String(parsed.seasonArc ?? '').trim(),
        themeMotifs: Array.isArray(parsed.themeMotifs)
          ? parsed.themeMotifs.map((m) => String(m).trim()).filter(Boolean).slice(0, 8)
          : [],
        openingThreads: Array.isArray(parsed.openingThreads)
          ? parsed.openingThreads.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
          : [],
        characters: Array.isArray(parsed.characters)
          ? parsed.characters.slice(0, 10).map((c) => {
              const obj = (c ?? {}) as Record<string, unknown>;
              const validVoices = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'];
              const rawVoice = String(obj.voiceName ?? 'Charon');
              return {
                name: String(obj.name ?? 'Character').trim(),
                role: String(obj.role ?? 'Ensemble').trim(),
                gender: obj.gender === 'female' ? 'female' : 'male',
                ageGroup: ['child', 'young', 'adult', 'elder'].includes(String(obj.ageGroup))
                  ? String(obj.ageGroup)
                  : 'adult',
                arcSummary: String(obj.arcSummary ?? '').trim(),
                secretOrFlaw: String(obj.secretOrFlaw ?? '').trim(),
                voiceName: validVoices.includes(rawVoice) ? rawVoice : 'Charon',
              };
            })
          : [],
        episodeRoadmap: Array.isArray(parsed.episodeRoadmap)
          ? parsed.episodeRoadmap.slice(0, 12).map((ep, idx) => {
              const obj = (ep ?? {}) as Record<string, unknown>;
              return {
                episodeNumber: Number(obj.episodeNumber) || idx + 1,
                title: String(obj.title ?? `Episode ${idx + 1}`).trim(),
                premise: String(obj.premise ?? '').trim(),
                arcTurn: String(obj.arcTurn ?? '').trim(),
              };
            })
          : [],
        activeModel,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/series/episode', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        seriesTitle = '',
        bible,
        episodeNumber = 1,
        seasonNumber = 1,
        isSeasonPremiere = false,
        isSeasonFinale = false,
        episodePlan,
        previousEpisodes = [],
        unresolvedThreads = [],
        characterArcs = [],
        directorNotes = '',
        targetScenes = 4,
        targetMinutes = 22,
        actNumber,
        totalActs,
        priorActSummary = '',
        language = 'om',
        quotaMode = 'max-daily',
        preferredModel,
      } = req.body ?? {};

      const cleanTitle = String(seriesTitle || '').trim();
      if (!cleanTitle || !bible || typeof bible !== 'object') {
        res.status(400).json({ error: 'seriesTitle and bible are required.' });
        return;
      }

      const epNum = Math.max(1, Math.min(500, Math.round(Number(episodeNumber) || 1)));
      const sNum = Math.max(1, Math.min(50, Math.round(Number(seasonNumber) || 1)));
      const scenesCount = Math.max(2, Math.min(14, Math.round(Number(targetScenes) || 4)));
      const desiredMinutes = Math.max(5, Math.min(60, Math.round(Number(targetMinutes) || 22)));
      const actIdx = Number.isFinite(Number(actNumber)) && Number(actNumber) >= 1 ? Math.round(Number(actNumber)) : 1;
      const actTotal = Number.isFinite(Number(totalActs)) && Number(totalActs) >= 1 ? Math.round(Number(totalActs)) : 1;
      const isMultiAct = actTotal > 1;
      const isFirstAct = actIdx === 1;
      const isFinalAct = actIdx >= actTotal;
      const strategy: 'balanced' | 'max-daily' =
        quotaMode === 'balanced' ? 'balanced' : 'max-daily';
      const ai = getGeminiClient();
      const langRule = getLanguageInstruction(String(language));

      const prevSummaryBlock = Array.isArray(previousEpisodes) && previousEpisodes.length > 0
        ? previousEpisodes
            .slice(-3)
            .map((p: Record<string, unknown>) => {
              return `S${p.seasonNumber ?? sNum}E${p.episodeNumber ?? '?'}: "${p.title ?? ''}"\nSummary: ${p.episodeSummary ?? ''}\nCliffhanger: ${p.cliffhangerEnding ?? ''}\nBridge to Next: ${p.nextEpisodeBridge ?? ''}`;
            })
            .join('\n\n')
        : 'None yet (Series Premiere).';

      const threadsBlock = Array.isArray(unresolvedThreads) && unresolvedThreads.length > 0
        ? unresolvedThreads.map((t: unknown) => `- ${String(t)}`).join('\n')
        : '- Establish central conflict and stakes.';

      const arcsBlock = Array.isArray(characterArcs) && characterArcs.length > 0
        ? characterArcs
            .map((a: Record<string, unknown>) => `- ${a.name}: ${a.currentState ?? ''} ${a.relationshipShift ? `(${a.relationshipShift})` : ''}`)
            .join('\n')
        : 'Use character arcs from the series bible.';

      const continuationDirective = epNum > 1 || (Array.isArray(previousEpisodes) && previousEpisodes.length > 0)
        ? `ELEGANT CONTINUATION MANDATE: Pick up seamlessly from the prior episode's cliffhanger and nextEpisodeBridge. Provide a vivid, poetic "previouslyOn" recap (2-3 crisp sentences). Advance or resolve at least 1-2 unresolved threads while deepening character relationships with dramatic irony and emotional payoff.`
        : `SERIES PREMIERE MANDATE: Open with an arresting cold open hook that immerses the viewer into the world, introduces the protagonist's desire and wound, plants 3+ compelling mysteries/threads, and closes on an unforgettable cliffhanger.`;

      const finaleDirective = isSeasonFinale
        ? 'SEASON FINALE: Deliver a cathartic payoff to the season arc, resolve the primary seasonal conflict with emotional resonance, and leave ONE elegant hook pointing toward a thrilling next season.'
        : 'End on a compelling cliffhangerEnding and a concrete nextEpisodeBridge that pulls the audience effortlessly into the next episode.';

      const directorBlock = String(directorNotes || '').trim()
        ? `\nDirector's Continuation Guidance: ${String(directorNotes).trim()}`
        : '';

      const priorActBlock =
        isMultiAct && !isFirstAct && String(priorActSummary || '').trim()
          ? `\nEARLIER ACT(S) OF THIS SAME EPISODE (CONTINUE SEAMLESSLY WITHOUT RECAP):\n${String(priorActSummary).trim()}\n`
          : '';

      const actRoleDirective = isMultiAct
        ? isFirstAct
          ? `ACT ${actIdx} OF ${actTotal} (FEATURE ${desiredMinutes}+ MIN EPISODE — SETUP & HOOK): Write the opening act with full atmospheric immersion, "previouslyOn" (if Episode > 1), arresting "coldOpenHook", rich extended conversations, and close the act on an escalating mid-episode turn. Provide a crisp "actSummary" so Act ${actIdx + 1} picks up smoothly.`
          : isFinalAct
            ? `ACT ${actIdx} OF ${actTotal} (FINAL ACT OF ${desiredMinutes}+ MIN EPISODE — CLIMAX & PAYOFF): Continue directly from the previous act's last moment. Deliver the emotional climax, weave together open threads, resolve 1-2 mysteries, and close with the unforgettable "cliffhangerEnding", "nextEpisodeBridge", full-episode "episodeSummary", "resolvedThreads", "newThreads", and "updatedCharacterArcs".`
            : `ACT ${actIdx} OF ${actTotal} (MIDDLE ACT OF ${desiredMinutes}+ MIN EPISODE — ESCALATION & REVERSAL): Continue directly from the previous act's final scene with deeper complications, layered subtext, unexpected revelations, emotional confrontation, and rising stakes. Provide a detailed "actSummary" so Act ${actIdx + 1} picks up smoothly.`
        : '';

      const prompt = `Write Season ${sNum}, Episode ${epNum}${isMultiAct ? ` — Act ${actIdx} of ${actTotal}` : ''} screenplay for the prestige series "${cleanTitle}" (target full episode runtime: ${desiredMinutes}+ minutes).
${isSeasonPremiere && isFirstAct ? 'This is a SEASON PREMIERE — elevate the atmosphere and re-anchor stakes.' : ''}
${episodePlan ? `Planned Episode Focus: "${episodePlan.title ?? ''}" — ${episodePlan.premise ?? ''} (Arc Turn: ${episodePlan.arcTurn ?? ''})` : ''}

SERIES BIBLE:
${JSON.stringify({
  logline: (bible as Record<string, unknown>).logline,
  worldSetting: (bible as Record<string, unknown>).worldSetting,
  visualStyle: (bible as Record<string, unknown>).visualStyle,
  seasonArc: (bible as Record<string, unknown>).seasonArc,
  characters: (bible as Record<string, unknown>).characters,
})}

PREVIOUS EPISODES (LAST 3):
${prevSummaryBlock}

ACTIVE UNRESOLVED THREADS:
${threadsBlock}

CURRENT CHARACTER ARCS:
${arcsBlock}
${priorActBlock}${directorBlock}

${isFirstAct ? continuationDirective : 'Continue the exact momentum of the prior act without repeating opening recaps.'}
${isFinalAct ? finaleDirective : 'End this act on a tense turning point that propels seamlessly into the next act.'}
${actRoleDirective ? `\n${actRoleDirective}\n` : ''}
LENGTH & DEPTH MANDATE (CRITICAL FOR ${desiredMinutes}+ MINUTE RUNTIME):
Write EXACTLY ${scenesCount} expansive, prestige-TV scenes. Every scene MUST include a standard slugline (INT./EXT.), location, timeOfDay, lightingMood, backdropHint ('highlands' for exterior/nature/travel scenes, 'evening' for interior/dialogue/night scenes), cameraDirection, soundAndMusicCue, actionSummary, and 7-10 substantial dramatic beats alternating vivid third-person action paragraphs (35-65 words each), natural multi-sentence character dialogue (25-55 words per turn — use exact character names from the bible!), reflective voiceover narration, and atmospheric cues. Aim for ~${Math.round((desiredMinutes * 135) / Math.max(1, actTotal))} spoken words in this ${isMultiAct ? 'act' : 'episode'}.`;

      let activeModel = '';
      const response = await callWithModelFallback(
        resolveTextModelOrder(strategy, preferredModel),
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              thinkingConfig: {
                thinkingLevel:
                  model === 'gemini-3.5-flash-lite' || strategy === 'max-daily'
                    ? ThinkingLevel.LOW
                    : ThinkingLevel.MEDIUM,
              },
              systemInstruction: `You are a master prestige television screenwriter and film director. ${langRule} Keep all action descriptions and narrator voiceovers in vivid THIRD PERSON. Give every character a distinct rhythm, subtext, and authentic cultural voice. Return strictly valid JSON matching the schema.`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: [
                  'title',
                  'logline',
                  'coldOpenHook',
                  'scenes',
                  'cliffhangerEnding',
                  'nextEpisodeBridge',
                  'episodeSummary',
                ],
                properties: {
                  title: { type: Type.STRING },
                  logline: { type: Type.STRING },
                  previouslyOn: { type: Type.STRING },
                  coldOpenHook: { type: Type.STRING },
                  estimatedMinutes: { type: Type.NUMBER },
                  scenes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: [
                        'sceneNumber',
                        'slugline',
                        'location',
                        'timeOfDay',
                        'lightingMood',
                        'backdropHint',
                        'cameraDirection',
                        'soundAndMusicCue',
                        'actionSummary',
                        'beats',
                      ],
                      properties: {
                        sceneNumber: { type: Type.NUMBER },
                        slugline: { type: Type.STRING },
                        location: { type: Type.STRING },
                        timeOfDay: { type: Type.STRING },
                        lightingMood: {
                          type: Type.STRING,
                          enum: [
                            'golden-highlands',
                            'amber-interior',
                            'twilight-rain',
                            'crimson-dusk',
                            'midnight-mystery',
                            'verdant-day',
                          ],
                        },
                        backdropHint: {
                          type: Type.STRING,
                          enum: ['highlands', 'evening'],
                        },
                        cameraDirection: { type: Type.STRING },
                        soundAndMusicCue: { type: Type.STRING },
                        actionSummary: { type: Type.STRING },
                        beats: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            required: ['type', 'text'],
                            properties: {
                              type: {
                                type: Type.STRING,
                                enum: ['action', 'dialogue', 'voiceover', 'cue'],
                              },
                              speaker: { type: Type.STRING },
                              parenthetical: { type: Type.STRING },
                              emotion: { type: Type.STRING },
                              text: { type: Type.STRING },
                            },
                          },
                        },
                      },
                    },
                  },
                  cliffhangerEnding: { type: Type.STRING },
                  nextEpisodeBridge: { type: Type.STRING },
                  episodeSummary: { type: Type.STRING },
                  actSummary: { type: Type.STRING },
                  resolvedThreads: { type: Type.ARRAY, items: { type: Type.STRING } },
                  newThreads: { type: Type.ARRAY, items: { type: Type.STRING } },
                  updatedCharacterArcs: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['name', 'currentState'],
                      properties: {
                        name: { type: Type.STRING },
                        currentState: { type: Type.STRING },
                        relationshipShift: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          }),
        disconnect.signal,
        (model) => {
          activeModel = model;
        }
      );

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty episode screenplay.' });
        return;
      }

      const parsed = parseModelJson<Record<string, unknown>>(rawJson);
      const validMoods = [
        'golden-highlands',
        'amber-interior',
        'twilight-rain',
        'crimson-dusk',
        'midnight-mystery',
        'verdant-day',
      ];
      const validBeatTypes = ['action', 'dialogue', 'voiceover', 'cue'];

      const scenes = Array.isArray(parsed.scenes)
        ? parsed.scenes.map((sc, idx) => {
            const s = (sc ?? {}) as Record<string, unknown>;
            const beats = Array.isArray(s.beats)
              ? s.beats
                  .map((bt) => {
                    const b = (bt ?? {}) as Record<string, unknown>;
                    const bType = validBeatTypes.includes(String(b.type))
                      ? String(b.type)
                      : 'action';
                    const text = String(b.text ?? '').trim();
                    if (!text) return null;
                    return {
                      type: bType,
                      speaker: b.speaker ? String(b.speaker).trim() : undefined,
                      parenthetical: b.parenthetical ? String(b.parenthetical).trim() : undefined,
                      emotion: b.emotion ? String(b.emotion).trim() : undefined,
                      text,
                    };
                  })
                  .filter(Boolean)
              : [];
            return {
              sceneNumber: Number(s.sceneNumber) || idx + 1,
              slugline: String(s.slugline ?? `SCENE ${idx + 1}`).trim(),
              location: String(s.location ?? '').trim(),
              timeOfDay: String(s.timeOfDay ?? '').trim(),
              lightingMood: validMoods.includes(String(s.lightingMood))
                ? String(s.lightingMood)
                : 'amber-interior',
              backdropHint: s.backdropHint === 'highlands' ? 'highlands' : 'evening',
              cameraDirection: String(s.cameraDirection ?? '').trim(),
              soundAndMusicCue: String(s.soundAndMusicCue ?? '').trim(),
              actionSummary: String(s.actionSummary ?? '').trim(),
              beats,
            };
          })
        : [];

      if (scenes.length === 0) {
        res.status(502).json({ error: 'Episode generation returned no scenes.' });
        return;
      }

      res.json({
        seasonNumber: sNum,
        episodeNumber: epNum,
        title: String(parsed.title ?? `Episode ${epNum}`).trim(),
        logline: String(parsed.logline ?? '').trim(),
        previouslyOn: String(parsed.previouslyOn ?? '').trim(),
        coldOpenHook: String(parsed.coldOpenHook ?? '').trim(),
        estimatedMinutes: Math.max(2, Math.min(90, Math.round(Number(parsed.estimatedMinutes) || desiredMinutes))),
        scenes,
        cliffhangerEnding: String(parsed.cliffhangerEnding ?? '').trim(),
        nextEpisodeBridge: String(parsed.nextEpisodeBridge ?? '').trim(),
        episodeSummary: String(parsed.episodeSummary ?? '').trim(),
        actSummary: String(parsed.actSummary ?? parsed.episodeSummary ?? '').trim(),
        resolvedThreads: Array.isArray(parsed.resolvedThreads)
          ? parsed.resolvedThreads.map((t) => String(t).trim()).filter(Boolean)
          : [],
        newThreads: Array.isArray(parsed.newThreads)
          ? parsed.newThreads.map((t) => String(t).trim()).filter(Boolean)
          : [],
        updatedCharacterArcs: Array.isArray(parsed.updatedCharacterArcs)
          ? parsed.updatedCharacterArcs
              .map((a) => {
                const obj = (a ?? {}) as Record<string, unknown>;
                const name = String(obj.name ?? '').trim();
                const currentState = String(obj.currentState ?? '').trim();
                if (!name) return null;
                return {
                  name,
                  currentState,
                  relationshipShift: obj.relationshipShift
                    ? String(obj.relationshipShift).trim()
                    : undefined,
                };
              })
              .filter(Boolean)
          : [],
        activeModel,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  app.post('/api/ai/tts', async (req, res) => {
    const disconnect = createDisconnectSignal(res);
    try {
      const {
        text,
        voiceName,
        style = 'Warm, expressive storyteller and clear narrator',
        useVoiceDesign = false,
        turns,
        lowData = false,
        language,
      } = req.body ?? {};

      const langCode = String(language || '').toLowerCase();
      const isOromoRequest =
        langCode === 'om' ||
        /\b(afaan\s+oromoo|oromo|qubee|oduu-durii|raadiyoo|walaloo)\b/i.test(
          String(style || '')
        );
      const isAmharicRequest =
        !isOromoRequest &&
        (langCode === 'am' ||
          /[\u1200-\u135A]/.test(String(text || '')) ||
          /\b(amharic|አማርኛ|fidel|qene)\b/i.test(String(style || '')));
      const effectiveDefaultVoice = isOromoRequest ? 'Charon' : 'Kore';
      const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const ttsAi = getGeminiTtsClient();

      // Multi-speaker dialogue path when caller sends exactly 2 distinct speakers
      if (Array.isArray(turns) && turns.length >= 2) {
        const sanitizedTurns = turns
          .map((t: { speaker?: unknown; text?: unknown; voiceName?: unknown; style?: unknown }) => {
            const speaker = String(t?.speaker ?? '').trim().slice(0, 40) || 'Narrator';
            const spoken = String(t?.text ?? '').trim();
            const vName = validVoices.has(String(t?.voiceName))
              ? String(t?.voiceName)
              : effectiveDefaultVoice;
            const rawTurnStyle = String(t?.style ?? style).trim();
            const turnIsOromo =
              isOromoRequest ||
              /\b(afaan\s+oromoo|oromo|qubee)\b/i.test(rawTurnStyle);
            const turnIsAmharic =
              !turnIsOromo &&
              (isAmharicRequest ||
                /[\u1200-\u135A]/.test(spoken) ||
                /\b(amharic|አማርኛ|fidel)\b/i.test(rawTurnStyle));
            const tStyle = ensureNativeReaderSpeechStyle(
              rawTurnStyle,
              turnIsOromo,
              turnIsAmharic,
              langCode
            );
            return { speaker, text: spoken, voiceName: vName, style: tStyle };
          })
          .filter((t) => t.text.length > 0);

        const speakerMap = new Map<string, string>();
        for (const t of sanitizedTurns) {
          if (!speakerMap.has(t.speaker)) {
            speakerMap.set(t.speaker, t.voiceName);
          }
        }

        if (speakerMap.size === 2 && sanitizedTurns.length >= 2) {
          const speakerVoiceConfigs = Array.from(speakerMap.entries()).map(
            ([speaker, vName]) => ({
              speaker,
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: vName },
              },
            })
          );

          const parts = sanitizedTurns.map((t) => ({
            text: `${t.speaker}: ${t.text}`,
            speechMetadata: {
              speaker: t.speaker,
              style: t.style,
            },
          }));

          const response = await callWithModelFallback(
            ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
            (model) =>
              ttsAi.models.generateContent({
                model,
                contents: [{ role: 'user', parts }],
                config: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    multiSpeakerVoiceConfig: {
                      speakerVoiceConfigs,
                    },
                  },
                },
              }),
            disconnect.signal
          );

          const base64Audio =
            response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

          if (!base64Audio) {
            res.status(502).json({ error: 'Gemini multi-speaker TTS returned no audio data.' });
            return;
          }

          const rawWav = Buffer.from(base64Audio, 'base64');
          const wavBuffer = lowData ? downsampleWavForLowData(rawWav) : rawWav;
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('Content-Length', String(wavBuffer.length));
          res.send(wavBuffer);
          return;
        }
      }

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const chosenVoice = validVoices.has(String(voiceName))
        ? String(voiceName)
        : effectiveDefaultVoice;
      const isHornLanguage = ['om', 'am', 'ti', 'sid', 'wal', 'aa'].includes(langCode);
      const effectiveStyle = ensureNativeReaderSpeechStyle(
        String(style),
        isOromoRequest,
        isAmharicRequest,
        langCode
      );
      const modelOrder =
        useVoiceDesign || isOromoRequest || isAmharicRequest || isHornLanguage
          ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
          : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

      const response = await callWithModelFallback(
        modelOrder,
        (model) =>
          ttsAi.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: text.trim(),
                    speechMetadata: {
                      style: effectiveStyle,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: chosenVoice },
                },
              },
            },
          }),
        disconnect.signal
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({ error: 'Gemini TTS returned no audio data.' });
        return;
      }

      const rawWav = Buffer.from(base64Audio, 'base64');
      const wavBuffer = lowData ? downsampleWavForLowData(rawWav) : rawWav;
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.send(wavBuffer);
    } catch (err) {
      const { status, message, quotaExhausted } = extractApiError(err);
      if (!res.writableEnded) {
        res.status(status).json({ error: message, quotaExhausted });
      }
    } finally {
      disconnect.cleanup();
    }
  });

  function buildId3v2PadHeaderBuffer(padBytesTotal: number): Buffer | null {
    if (padBytesTotal < 10) return null;
    const payloadLen = padBytesTotal - 10;
    if (payloadLen > 0x0fffffff) return null;
    const header = Buffer.alloc(padBytesTotal, 0);
    header[0] = 0x49;
    header[1] = 0x44;
    header[2] = 0x33;
    header[3] = 0x03;
    header[4] = 0x00;
    header[5] = 0x00;
    header[6] = (payloadLen >> 21) & 0x7f;
    header[7] = (payloadLen >> 14) & 0x7f;
    header[8] = (payloadLen >> 7) & 0x7f;
    header[9] = payloadLen & 0x7f;
    return header;
  }

  function buildMp4FreeHeaderBuffer(atomSize: number): Buffer {
    const hdr = Buffer.alloc(8, 0);
    hdr.writeUInt32BE(atomSize, 0);
    hdr.write('free', 4, 4, 'ascii');
    return hdr;
  }

  app.post('/api/media/transcode', async (req, res) => {
    const format = req.query.format === 'mp3' ? 'mp3' : 'mp4';
    const inputExt =
      typeof req.query.inputExt === 'string' && /^[a-z0-9]{2,5}$/i.test(req.query.inputExt)
        ? req.query.inputExt.toLowerCase()
        : format === 'mp3'
          ? 'wav'
          : 'webm';
    const targetBytesRaw = Number(req.query.targetBytes);
    const targetBytes =
      Number.isFinite(targetBytesRaw) && targetBytesRaw > 0
        ? Math.floor(targetBytesRaw)
        : 0;
    const exactLock = req.query.exactLock === '1' || req.query.exactLock === 'true';
    const aKbpsRaw = Number(req.query.aKbps);
    const aKbps =
      Number.isFinite(aKbpsRaw) && aKbpsRaw >= 8 && aKbpsRaw <= 320
        ? Math.round(aKbpsRaw)
        : 96;
    const vKbpsRaw = Number(req.query.vKbps);
    const vKbps =
      Number.isFinite(vKbpsRaw) && vKbpsRaw >= 32 && vKbpsRaw <= 25000
        ? Math.round(vKbpsRaw)
        : 900;

    const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qf-transcode-'));
    const inPath = path.join(workDir, `input.${inputExt}`);
    const outPath = path.join(workDir, `output.${format}`);

    try {
      const receivedBytes = await new Promise<number>((resolve, reject) => {
        let total = 0;
        const outStream = fs.createWriteStream(inPath);
        req.on('data', (chunk: Buffer) => {
          total += chunk.length;
        });
        req.on('error', (err) => {
          outStream.destroy();
          reject(err);
        });
        outStream.on('error', reject);
        outStream.on('finish', () => resolve(total));
        req.pipe(outStream);
      });

      if (receivedBytes === 0) {
        res.status(400).json({ error: 'Empty media payload for transcoding.' });
        return;
      }

      const ffmpegArgs =
        format === 'mp3'
          ? [
              '-y',
              '-i',
              inPath,
              '-vn',
              '-c:a',
              'libmp3lame',
              '-b:a',
              `${aKbps}k`,
              '-ac',
              '1',
              outPath,
            ]
          : [
              '-y',
              '-i',
              inPath,
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-pix_fmt',
              'yuv420p',
              '-profile:v',
              'baseline',
              '-level',
              '3.1',
              '-b:v',
              `${vKbps}k`,
              '-maxrate',
              `${Math.round(vKbps * 1.05)}k`,
              '-bufsize',
              `${Math.round(vKbps * 1.5)}k`,
              '-c:a',
              'aac',
              '-b:a',
              `${aKbps}k`,
              '-ac',
              '1',
              '-movflags',
              '+faststart',
              outPath,
            ];

      await execFileAsync('ffmpeg', ffmpegArgs, {
        timeout: 30 * 60 * 1000,
        maxBuffer: 16 * 1024 * 1024,
      });

      const stat = await fs.promises.stat(outPath);
      const rawSize = stat.size;
      const shouldLock = exactLock && targetBytes > rawSize;
      let totalContentLen = rawSize;
      let mp3PadHeader: Buffer | null = null;
      let mp4FreeAtomSize = 0;

      if (shouldLock) {
        const diff = targetBytes - rawSize;
        if (format === 'mp3') {
          if (diff >= 10 && diff <= 10 + 0x0fffffff) {
            mp3PadHeader = buildId3v2PadHeaderBuffer(diff);
            totalContentLen = targetBytes;
          }
        } else if (diff >= 8 && diff <= 0xffffffff) {
          mp4FreeAtomSize = diff;
          totalContentLen = targetBytes;
        }
      }

      res.setHeader('Content-Type', format === 'mp3' ? 'audio/mpeg' : 'video/mp4');
      res.setHeader('Content-Length', String(totalContentLen));

      if (mp3PadHeader) {
        res.write(mp3PadHeader);
      }

      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(outPath);
        readStream.on('error', reject);
        readStream.on('data', (chunk) => {
          if (!res.write(chunk)) {
            readStream.pause();
            res.once('drain', () => readStream.resume());
          }
        });
        readStream.on('end', () => resolve());
      });

      if (mp4FreeAtomSize >= 8) {
        res.write(buildMp4FreeHeaderBuffer(mp4FreeAtomSize));
        let rem = mp4FreeAtomSize - 8;
        const zeroChunk = Buffer.alloc(Math.min(rem, 1024 * 1024), 0);
        while (rem > 0) {
          const take = Math.min(rem, zeroChunk.length);
          const slice = take === zeroChunk.length ? zeroChunk : zeroChunk.subarray(0, take);
          if (!res.write(slice)) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
          rem -= take;
        }
      }

      res.end();
    } catch (err) {
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Server transcoding failed.';
        res.status(500).json({ error: msg });
      } else {
        res.end();
      }
    } finally {
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  app.get('/api/mobile/install-package.zip', async (req, res) => {
    try {
      const zip = new JSZip();
      const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
      const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
      const liveUrl = `${proto}://${host}/`;

      const manifest = {
        id: './',
        name: 'Qubee & Fidel Studio',
        short_name: 'QubeeFidel',
        description:
          'Offline-capable Afaan Oromoo, Amharic, Ethiopian languages, and English AI book, audio, and video studio.',
        theme_color: '#0f766e',
        background_color: '#091b13',
        display: 'standalone',
        start_url: './index.html',
        scope: './',
        icons: [
          { src: './pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: './pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: './pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      };

      const launcherHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0f766e" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="QubeeFidel" />
  <link rel="manifest" href="./manifest.webmanifest" />
  <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
  <title>Qubee &amp; Fidel Studio — Mobile App</title>
  <style>
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#091b13; color:#f1f5f9; padding:24px; }
    .box { max-width:520px; margin:24px auto; background:#0f291e; border:1px solid #134e4a; border-radius:16px; padding:24px; }
    a.btn { display:inline-block; margin-top:14px; padding:12px 18px; background:#0f766e; color:#fff; border-radius:10px; text-decoration:none; font-weight:600; }
    p { color:#cbd5e1; line-height:1.6; font-size:14px; }
  </style>
</head>
<body>
  <div class="box">
    <h1 style="margin-top:0;font-size:20px;">Qubee &amp; Fidel Studio Mobile</h1>
    <p>Tap below to launch the live studio on your mobile browser, then choose <strong>Add to Home screen / Install App</strong>.</p>
    <a class="btn" href="${liveUrl}">Launch Qubee &amp; Fidel Studio</a>
  </div>
  <script>if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').catch(function(){});}</script>
</body>
</html>`;

      zip.file('index.html', launcherHtml);
      zip.file('manifest.webmanifest', JSON.stringify(manifest, null, 2));
      zip.file(
        'sw.js',
        `const CACHE = 'qubee-mobile-v1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))); });`
      );
      zip.file(
        'INSTALL-ON-PHONE.txt',
        `Qubee & Fidel Studio — Mobile Install Guide\n\nLive App URL:\n${liveUrl}\n\nAndroid Chrome / Edge:\nOpen the Live App URL in Chrome -> tap Menu (3 dots) -> Install app / Add to Home screen.\n\niPhone / iPad Safari:\nOpen the Live App URL in Safari -> tap Share -> Add to Home Screen.\n`
      );

      const publicDir = path.resolve(__dirname, 'public');
      for (const asset of [
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'apple-touch-icon.png',
        'icon.svg',
      ]) {
        const assetPath = path.join(publicDir, asset);
        if (fs.existsSync(assetPath)) {
          zip.file(asset, await fs.promises.readFile(assetPath));
        }
      }

      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="qubee-fidel-mobile-pwa-package.zip"'
      );
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build mobile install package.';
      res.status(500).json({ error: msg });
    }
  });

  const httpServer = http.createServer(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    setTimeout(() => {
      void maybeRunScheduledDailyBook();
    }, 15_000);
    setInterval(() => {
      void maybeRunScheduledDailyBook();
    }, 15 * 60_000);
  });
}

void startServer();
