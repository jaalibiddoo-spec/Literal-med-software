import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  FileDown,
  FileText,
  Printer,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  X,
  BookOpen,
  BookOpenCheck,
  Image as ImageIcon,
  Download,
  Music,
  Film,
  Loader2,
  Volume2,
  Headphones,
  CheckCircle2,
  RefreshCw,
  Share2,
  FolderArchive,
  Wand2,
  SlidersHorizontal,
  Infinity as InfinityIcon,
  FileCode2,
  Clock,
  Brain,
  Calendar,
  Cloud,
  ShieldCheck,
  Copy,
  ExternalLink,
  BookMarked,
  Upload,
  Video,
} from 'lucide-react';
import type {
  AiGeneratorProvider,
  AutoMediaEntry,
  BookCoverConfig,
  BookCoverMotifId,
  BookCoverStyleId,
  BookLanguageOption,
  BookPaperStockId,
  BookPrintConfig,
  BookPrintLayoutMode,
  CharacterAgeGroup,
  CharacterGender,
  CharacterVoiceProfile,
  CitationFormatStyle,
  DailyAutoBookStatus,
  DailyBookTrack,
  DailyCloudSyncState,
  DocumentProject,
  ExportSettings,
  FictionFormatStyle,
  GeminiQuotaMode,
  GeminiQuotaStatus,
  GeminiTextModelId,
  GeminiVoiceName,
  GeneratedBook,
  GeneratedMediaArtifact,
  LiteraryDepth,
  LiteraryRegister,
  OromoClassicalTitleRecommendation,
  OromoRecommendFocus,
  PersonalDevDiscipline,
  SupportedLanguage,
} from '../types/studio';
import {
  assignVoiceForPersona,
  extractCharacterCastFromTexts,
  formatCharacterBadge,
} from '../utils/characterVoiceEngine';
import {
  autoConnectOllama,
  autoEditBookWithAi,
  bookToDocumentProject,
  buildDailyAvoidBooks,
  clearActiveWriteCheckpoint,
  countBookWords,
  extendBookWithMoreChapters,
  fetchDailyAutoBookStatus,
  fetchGeminiQuotaStatus,
  generateFullBook,
  groundChapterEvidenceWithSearch,
  isLoopbackOllamaUrl,
  loadActiveWriteCheckpoint,
  paginateBookToPages,
  projectToGeneratedBook,
  resetGeminiQuotaCache,
  saveActiveWriteCheckpoint,
  testOllamaEndpoint,
  transformChapterWithAi,
  triggerDailyAutoBook,
  updateDailyAutoBookConfig,
  type ActiveBookWriteCheckpoint,
  type BookGenerationProgress,
  type ChapterTransformMode,
} from '../utils/bookGenerator';
import { parseLocalFileToProject } from '../utils/docxParser';
import {
  CITATION_STYLE_OPTIONS,
  compileBookBibliography,
  computeBookEvidenceStats,
  formatBibTeX,
  formatBibliographyText,
  formatCitation,
  sanitizeSafeHttpUrl,
} from '../utils/citationEngine';
import {
  BOOK_PAPER_STOCKS,
  BOOK_PRINT_LAYOUT_OPTIONS,
  DEFAULT_BOOK_PRINT_CONFIG,
  computeBookPrintSummary,
  ensureVectorPrintFontsLoaded,
  exportAllDocumentFormatsZip,
  exportBookInFormat,
  exportBookToDocxBlob,
  exportBookToEpubBlob,
  exportBookToPdfBlob,
  exportWrapCoverToPdfBlob,
  loadSavedBookPrintConfig,
  saveBookPrintConfig,
  type DocumentExportFormatId,
} from '../utils/documentExporters';
import { BookArtifactPanel } from './BookArtifactPanel';
import { DocumentFormatMenu } from './DocumentFormatMenu';
import {
  COVER_MOTIFS,
  COVER_STYLES,
  renderBookCoverToDataUrl,
} from '../utils/coverGenerator';
import {
  dataUrlToBlob,
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';
import {
  activatePhoneSpeakerSession,
  combineChapterAudioEntriesToWholeBook,
  playMediaElementOnSpeaker,
  renderGeminiTtsAudio,
  renderOfflineFormantAudio,
  type RenderedAudioResult,
} from '../utils/audioEngine';
import { generateSrtSubtitles, renderProjectToVideoBlob } from '../utils/videoEngine';
import {
  DEFAULT_OROMO_READER_VOICE,
  DEFAULT_OROMO_TONE_PRESET,
  buildNativeOromoSpeechStyle,
} from '../utils/oromoReaderProfile';
import {
  CURATED_OROMO_CLASSICAL_TITLES,
  fetchAiOromoClassicalTitles,
  selectAutoOromoClassicalTitles,
} from '../utils/oromoClassicalTitles';

interface AiBookGeneratorViewProps {
  books: GeneratedBook[];
  activeBook: GeneratedBook | null;
  speechRate: number;
  settings?: ExportSettings;
  onChangeSettings?: (next: ExportSettings) => void;
  autoMediaMap?: Record<string, AutoMediaEntry>;
  onChangeAutoMediaMap?: React.Dispatch<React.SetStateAction<Record<string, AutoMediaEntry>>>;
  onBookCreatedOrUpdated: (book: GeneratedBook) => void;
  onSelectBook: (bookId: string) => void;
  onSendToMediaStudio: (project: DocumentProject) => void;
  onOpenOromoReader?: (
    book: GeneratedBook,
    chapterIdx?: number,
    autoPlay?: boolean
  ) => void;
  onSendChapterToNarratorVideo?: (book: GeneratedBook, chapterIdx: number) => void;
  onArtifactCreated?: (artifact: GeneratedMediaArtifact) => void;
  onSavedToLocalStore?: () => void;
  onSharePublicBook?: (book: GeneratedBook) => void;
  dailyBookStatus?: DailyAutoBookStatus | null;
  onDailyBookStatusChange?: (status: DailyAutoBookStatus | null) => void;
  cloudUser?: { uid: string; displayName?: string | null } | null;
  dailyCloudSyncState?: DailyCloudSyncState | null;
  onOpenCloudTab?: () => void;
  onBeforeForceDailyRegenerate?: (dateKey: string) => Promise<void>;
}

type ChapterMediaEntry = AutoMediaEntry;

const FALLBACK_EXPORT_SETTINGS: ExportSettings = {
  audioMode: 'gemini-tts',
  geminiVoiceName: DEFAULT_OROMO_READER_VOICE,
  geminiNarrationStyle: 'Warm, expressive fiction storyteller and clear narrator',
  oromoTonePreset: DEFAULT_OROMO_TONE_PRESET,
  localServerUrl: 'http://localhost:5002/api/tts',
  speechRate: 1.0,
  speechPitch: 1.0,
  pauseBetweenSegmentsMs: 650,
  videoTheme: 'obsidian-slate',
  videoResolution: '1280x720',
  showPhoneticsOnVideo: true,
  showWaveform: true,
  includeTitleCard: true,
  enableCharacterVoices: true,
};

function getLanguageDisplayLabel(lang: BookLanguageOption): string {
  switch (lang) {
    case 'om':
      return 'Afaan Oromoo';
    case 'am':
      return 'Amharic (አማርኛ)';
    case 'ti':
      return 'Tigrinya (ትግርኛ)';
    case 'sid':
      return 'Sidama (Sidaamu Afoo)';
    case 'wal':
      return 'Wolaytta (Wolayttatto)';
    case 'aa':
      return 'Afar (Qafar af)';
    case 'en':
      return 'English';
    default:
      return 'OM · AM · EN';
  }
}

function getLanguageNarrationStyle(
  lang: BookLanguageOption,
  baseStyle: string
): string {
  switch (lang) {
    case 'om':
      return buildNativeOromoSpeechStyle(
        DEFAULT_OROMO_TONE_PRESET,
        /Warm, expressive fiction storyteller/i.test(baseStyle) ? undefined : baseStyle
      );
    case 'am':
      return `Natural Amharic (አማርኛ) storyteller with accurate Fidel pronunciation. ${baseStyle}`;
    case 'ti':
      return `Natural Tigrinya (ትግርኛ) storyteller with accurate Fidel pronunciation. ${baseStyle}`;
    case 'sid':
      return `Natural Sidaamu Afoo storyteller with clear Sidama pronunciation. ${baseStyle}`;
    case 'wal':
      return `Natural Wolayttatto storyteller with clear Wolaytta pronunciation. ${baseStyle}`;
    case 'aa':
      return `Natural Qafar Af storyteller with clear Afar pronunciation. ${baseStyle}`;
    case 'en':
      return `Clear, expressive English storyteller. ${baseStyle}`;
    default:
      return `Multilingual Afaan Oromoo, Amharic, and English narrator. ${baseStyle}`;
  }
}

function formatQuotaDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function formatQuotaClockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

const FICTION_GENRES = [
  'Personal Development & Interdisciplinary Mastery',
  'Literary Fiction & Novel',
  'Love & Romance Fiction (Jaalala)',
  'Historical & Cultural Epic',
  'Short Story Collection',
  'Sci-Fi & Speculative Fiction',
  'Folktale & Moral Story',
  'Educational Textbook',
  'Technical Developer Guide',
];

const PERSONAL_DEV_DISCIPLINE_META: Array<{
  id: PersonalDevDiscipline;
  label: string;
  focus: string;
}> = [
  {
    id: 'psychology',
    label: 'Psychology',
    focus: 'Dual-process cognition, neuroplastic habits, emotional regulation & self-determination',
  },
  {
    id: 'critical-thinking',
    label: 'Critical Thinking',
    focus: 'First-principles reasoning, Bayesian updating, fallacy defense & steelmanning',
  },
  {
    id: 'sociology',
    label: 'Sociology',
    focus: 'Social capital, institutional norms, habitus & collective cultural dynamics',
  },
  {
    id: 'philosophy',
    label: 'Philosophy',
    focus: 'Aristotelian eudaimonia, Stoic dichotomy of control & existential agency',
  },
  {
    id: 'economics',
    label: 'Economics',
    focus: 'Opportunity cost, compounding marginal gains, game theory & antifragile incentives',
  },
];

const ALL_PERSONAL_DEV_DISCIPLINES: PersonalDevDiscipline[] = PERSONAL_DEV_DISCIPLINE_META.map(
  (d) => d.id
);

const NARRATIVE_POVS = [
  'Third Person Limited',
  'First Person',
  'Third Person Omniscient',
  'Expository / Instructional',
];

const STORY_TONES = [
  'Dramatic & Cinematic',
  'Warm Folklore',
  'Suspenseful & Atmospheric',
  'Poetic & Reflective',
  'Clear Academic',
];

const FORMAT_STYLES: Array<{ id: FictionFormatStyle; label: string }> = [
  { id: 'exemplary-treatise', label: 'Personal Development Treatise (5-Discipline)' },
  { id: 'novel-acts', label: 'Literary Novel (Acts & Scenes)' },
  { id: 'griot-oral-epic', label: 'Oral Epic / Storytelling Cadence' },
  { id: 'audio-drama-screenplay', label: 'Audio Drama / Screenplay' },
  { id: 'epistolary-chronicle', label: 'Epistolary / Chronicle' },
  { id: 'parallel-bilingual', label: 'Parallel Literary Edition' },
];

const LITERARY_REGISTERS: Array<{ id: LiteraryRegister; label: string }> = [
  { id: 'scholarly-synthesis', label: 'Scholarly Interdisciplinary Synthesis' },
  { id: 'classical-literary', label: 'Classical Literary' },
  { id: 'poetic-symbolic', label: 'Poetic & Symbolic' },
  { id: 'modern-contemporary', label: 'Modern Contemporary' },
  { id: 'folklore-proverbial', label: 'Proverbial & Ancestral Lore' },
];

const STARTER_PROMPTS: Array<{
  label: string;
  language: BookLanguageOption;
  genre: string;
  formatStyle: FictionFormatStyle;
  literaryRegister: LiteraryRegister;
  narrativePov?: string;
  tone?: string;
  personalDevMode?: boolean;
  themes: string;
  titleOrStory: string;
  characters: string;
}> = [
  {
    label: 'Personal Dev · 5-Discipline Treatise (EN)',
    language: 'en',
    genre: 'Personal Development & Interdisciplinary Mastery',
    formatStyle: 'exemplary-treatise',
    literaryRegister: 'scholarly-synthesis',
    narrativePov: 'Expository / Instructional',
    tone: 'Clear Academic',
    personalDevMode: true,
    themes:
      'Metacognition, Bayesian reasoning, Bourdieu social capital, Stoic virtue ethics, behavioral compounding & incentive design',
    titleOrStory:
      'The Architect of Sovereign Mind: An Expanded Treatise on Self-Mastery Through Psychology, Critical Thinking, Sociology, Philosophy, and Economics — equipping the reader to dismantle cognitive illusions, read invisible social structures, align daily habits with eudaimonia, and compound intellectual and economic agency across a lifetime.',
    characters:
      'Kahneman, Epictetus, Aristotle, Bourdieu, Amartya Sen, Popper — plus cross-cultural Ethiopian/African wisdom traditions (Gadaa deliberation & communitarian ethics)',
  },
  {
    label: 'Guddina Sammuu · 5-Discipline (OM)',
    language: 'om',
    genre: 'Personal Development & Interdisciplinary Mastery',
    formatStyle: 'exemplary-treatise',
    literaryRegister: 'scholarly-synthesis',
    narrativePov: 'Expository / Instructional',
    tone: 'Clear Academic',
    personalDevMode: true,
    themes:
      'Xiin-sammuu (Psychology), Xiinxala Gadi Fageenyaa (Critical Thinking), Hawaasummaa (Sociology), Falaasama (Philosophy), fi Diinagdee (Economics) waliin ogummaa Gadaa',
    titleOrStory:
      'Ogummaa Sammuu fi Guddina Dhuunfaa: Kitaaba Gadi Fageenyaa kan Xiin-sammuu, Xiinxala Sababaawaa, Saayinsii Hawaasaa, Falaasama, fi Diinagdee walitti fiduun nama dubbisu gara bilchina yaadaa, murtoo sirrii, fi ijaarsa jireenya cimaatti qajeelchu',
    characters:
      'Fakkeenyota seenaa fi jireenya ammayyaa (barsiistota, hojjettoota kalaqaa, hawaasa Gadaa fi magaalota addunyaa)',
  },
  {
    label: 'Afaan Oromoo · Sophisticated Novel',
    language: 'om',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'poetic-symbolic',
    themes: 'Gadaa patience, memory across generations, rain and highland renewal',
    titleOrStory:
      'Gaaddisa Odaa Jalatti: Seenaa Caaltuu fi Gadaa kan imala Gaara Baalee fi Soof Umar keessatti dhugaa seenaa maatii isaanii, jaalala cimaa, fi ogummaa aadaa barbaadan',
    characters: 'Caaltuu (botanist, young female), Gadaa (historian, young male), Abbaa Tolaa (elder guardian)',
  },
  {
    label: 'Afaan Oromoo · Oral Epic & Proverbs',
    language: 'om',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'folklore-proverbial',
    themes: 'Kaffa wild coffee heritage, oral wisdom (mammaaksa), covenant with the forest',
    titleOrStory:
      'Urgaa Bunaa fi Seenaa Bosona Kafaa: Seenaa maatii sanyii bunaa durii eegaa dhaloota haaraaf ogummaa fi obsaan dabarsan',
    characters: 'Akaakayyuu Tolaa (elder), Shamarree Leensaa (young artisan), Haadha Simee (elder midwife)',
  },
  {
    label: 'Amharic · ሥነ ጽሑፋዊ ልብ ወለድ',
    language: 'am',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'classical-literary',
    themes: 'ሰምና ወርቅ (wax and gold), memory, reconciliation by Lake Tana',
    titleOrStory:
      'የጠዋቱ ብርሃን በጣና ዳርቻ፡ በታሪክ፣ በቤተሰብ ቃል ኪዳን እና በላሊበላ ጥንታዊ ጽሑፎች መካከል የተደበቀ ሚስጥርን የሚመረምር የላቀ ልብ ወለድ',
    characters: 'ሳራ (ሰዓሊ), ዳዊት (የታሪክ ተመራማሪ), አባ ገብረ ማርያም (ሽማግሌ መነኩሴ), ባሕር ዳር እና ጣና',
  },
  {
    label: 'English · Speculative Literary Novel',
    language: 'en',
    genre: 'Sci-Fi & Speculative Fiction',
    formatStyle: 'epistolary-chronicle',
    literaryRegister: 'modern-contemporary',
    themes: 'Acoustic memory, Rift Valley ecology, preservation vs. invention',
    titleOrStory:
      'The Archive Beneath Entoto: Through field recordings and personal letters, an acoustic engineer uncovers a hidden vault overlooking Addis Ababa that stores highland songs in resonant light',
    characters: 'Lensa (acoustic engineer), Dawit (archivist), Weizero Aster (elder singer)',
  },
  {
    label: 'Trilingual · OM · AM · EN',
    language: 'trilingual',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'parallel-bilingual',
    literaryRegister: 'poetic-symbolic',
    themes: 'Shared highland songs, hospitality of buna, dialogue across tongues',
    titleOrStory:
      'Voices Across the Rift Valley: Travelers from Finfinnee, Gondar, and Dire Dawa weave interlocking tales in Afaan Oromoo, Amharic, and English during the night of the autumn solstice',
    characters: 'Boonaa (child), Leensaa (young traveler), Dawit (historian), Haadha Caaltuu (elder)',
  },
];

export const AiBookGeneratorView: React.FC<AiBookGeneratorViewProps> = ({
  books,
  activeBook,
  speechRate,
  settings,
  onChangeSettings,
  autoMediaMap,
  onChangeAutoMediaMap,
  onBookCreatedOrUpdated,
  onSelectBook,
  onSendToMediaStudio,
  onOpenOromoReader,
  onSendChapterToNarratorVideo,
  onArtifactCreated,
  onSavedToLocalStore,
  onSharePublicBook,
  dailyBookStatus: externalDailyBookStatus,
  onDailyBookStatusChange,
  cloudUser,
  dailyCloudSyncState,
  onOpenCloudTab,
  onBeforeForceDailyRegenerate,
}) => {
  const [titleOrStory, setTitleOrStory] = useState('');
  const [language, setLanguage] = useState<BookLanguageOption>('om');
  const [genre, setGenre] = useState<string>(FICTION_GENRES[1]);
  const [narrativePov, setNarrativePov] = useState<string>(NARRATIVE_POVS[0]);
  const [tone, setTone] = useState<string>(STORY_TONES[0]);
  const [formatStyle, setFormatStyle] = useState<FictionFormatStyle>('novel-acts');
  const [literaryRegister, setLiteraryRegister] = useState<LiteraryRegister>('classical-literary');
  const [literaryDepth, setLiteraryDepth] = useState<LiteraryDepth>('sophisticated');
  const [personalDevMode, setPersonalDevMode] = useState<boolean>(false);
  const [enableEvidenceGrounding, setEnableEvidenceGrounding] = useState<boolean>(false);
  const [citationStyle, setCitationStyle] = useState<CitationFormatStyle>('apa');
  const [groundingChapterNum, setGroundingChapterNum] = useState<number | null>(null);
  const [groundingAllBusy, setGroundingAllBusy] = useState<boolean>(false);
  const [groundingStatusMsg, setGroundingStatusMsg] = useState<string | null>(null);
  const [bibCopied, setBibCopied] = useState<boolean>(false);
  const [showAutoEditPanel, setShowAutoEditPanel] = useState<boolean>(false);
  const [autoEditMode, setAutoEditMode] = useState<ChapterTransformMode>('auto-edit');
  const [autoEditTargetLang, setAutoEditTargetLang] = useState<SupportedLanguage>('om');
  const [autoEditEnforceThird, setAutoEditEnforceThird] = useState<boolean>(true);
  const [autoEditNotes, setAutoEditNotes] = useState<string>('');
  const [autoEditBusy, setAutoEditBusy] = useState<boolean>(false);
  const [autoEditProgress, setAutoEditProgress] = useState<{
    completed: number;
    total: number;
    chapterTitle: string;
  } | null>(null);
  const [autoEditStatusMsg, setAutoEditStatusMsg] = useState<string | null>(null);
  const [uploadingBookBusy, setUploadingBookBusy] = useState<boolean>(false);
  const autoEditAbortRef = useRef<AbortController | null>(null);
  const [autoResumeEnabled, setAutoResumeEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qubee_fidel_auto_resume_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [writeCheckpoint, setWriteCheckpoint] = useState<ActiveBookWriteCheckpoint | null>(() =>
    loadActiveWriteCheckpoint()
  );
  const [autoResumeCountdown, setAutoResumeCountdown] = useState<number | null>(null);
  const [autoRetryNote, setAutoRetryNote] = useState<string | null>(null);
  const userStoppedRef = useRef<boolean>(false);
  const autoRetryCountRef = useRef<number>(0);
  const autoResumeAttemptedOnMountRef = useRef<boolean>(false);
  const resumeTimerRef = useRef<number | null>(null);
  const resumeHandlerRef = useRef<((cp: ActiveBookWriteCheckpoint) => Promise<void>) | null>(null);
  const [selectedDisciplines, setSelectedDisciplines] = useState<PersonalDevDiscipline[]>(
    ALL_PERSONAL_DEV_DISCIPLINES
  );
  const [themesOrMotifs, setThemesOrMotifs] = useState('');
  const [charactersOrSetting, setCharactersOrSetting] = useState('');
  const [targetPages, setTargetPages] = useState<number>(12);
  const [unlimitedMode, setUnlimitedMode] = useState<boolean>(false);

  const activatePersonalDevMode = useCallback(
    (enabled: boolean) => {
      setPersonalDevMode(enabled);
      if (enabled) {
        setGenre('Personal Development & Interdisciplinary Mastery');
        setFormatStyle('exemplary-treatise');
        setLiteraryRegister('scholarly-synthesis');
        setNarrativePov('Expository / Instructional');
        setTone('Clear Academic');
        setLiteraryDepth('sophisticated');
        setEnableEvidenceGrounding(true);
        setSelectedDisciplines((prev) =>
          prev.length > 0 ? prev : ALL_PERSONAL_DEV_DISCIPLINES
        );
      } else {
        if (genre === 'Personal Development & Interdisciplinary Mastery') {
          setGenre('Literary Fiction & Novel');
        }
        if (formatStyle === 'exemplary-treatise') {
          setFormatStyle('novel-acts');
        }
        if (literaryRegister === 'scholarly-synthesis') {
          setLiteraryRegister('classical-literary');
        }
      }
    },
    [formatStyle, genre, literaryRegister]
  );

  const handleToggleDiscipline = useCallback((id: PersonalDevDiscipline) => {
    setSelectedDisciplines((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((d) => d !== id) : prev;
      }
      return [...prev, id];
    });
  }, []);
  const [geminiModel, setGeminiModel] = useState<GeminiTextModelId>(() => {
    try {
      const saved = localStorage.getItem('qubee_fidel_gemini_model_v1');
      if (saved === 'gemini-4-hydrogen' || saved === 'gemini-3.5-flash-lite') {
        return saved;
      }
      const savedQuota = localStorage.getItem('qubee_fidel_quota_mode_v1');
      return savedQuota === 'balanced' ? 'gemini-4-hydrogen' : 'gemini-3.5-flash-lite';
    } catch {
      return 'gemini-4-hydrogen';
    }
  });
  const [quotaMode, setQuotaMode] = useState<GeminiQuotaMode>(() => {
    try {
      const saved = localStorage.getItem('qubee_fidel_quota_mode_v1');
      return saved === 'balanced' ? 'balanced' : 'max-daily';
    } catch {
      return 'max-daily';
    }
  });
  const [quotaStatus, setQuotaStatus] = useState<GeminiQuotaStatus | null>(null);
  const [quotaNowMs, setQuotaNowMs] = useState<number>(() => Date.now());
  const [refreshingQuota, setRefreshingQuota] = useState(false);
  const [resettingQuotaPool, setResettingQuotaPool] = useState(false);
  const [localDailyStatus, setLocalDailyStatus] = useState<DailyAutoBookStatus | null>(null);
  const [dailySaving, setDailySaving] = useState(false);
  const [dailyTriggering, setDailyTriggering] = useState(false);
  const effectiveDailyStatus = externalDailyBookStatus ?? localDailyStatus;

  const syncDailyStatusState = useCallback(
    (next: DailyAutoBookStatus | null) => {
      if (!next) return;
      setLocalDailyStatus(next);
      onDailyBookStatusChange?.(next);
    },
    [onDailyBookStatusChange]
  );

  useEffect(() => {
    if (externalDailyBookStatus) return;
    void fetchDailyAutoBookStatus().then((st) => {
      if (st) setLocalDailyStatus(st);
    });
  }, [externalDailyBookStatus]);

  const handleUpdateDailyConfig = useCallback(
    async (
      patch: Partial<{
        enabled: boolean;
        track: DailyBookTrack;
        languagePreference: 'auto' | BookLanguageOption;
        targetPages: number;
        preferredModel: GeminiTextModelId;
        quotaMode: GeminiQuotaMode;
        autoPublishToCloud: boolean;
      }>
    ) => {
      setDailySaving(true);
      try {
        const next = await updateDailyAutoBookConfig(patch);
        if (next) syncDailyStatusState(next);
      } finally {
        setDailySaving(false);
      }
    },
    [syncDailyStatusState]
  );

  const handleTriggerDailyEdition = useCallback(
    async (force = false) => {
      if (dailyTriggering) return;
      setErrorMsg(null);
      setDailyTriggering(true);
      try {
        if (force && effectiveDailyStatus?.todayDateKey && onBeforeForceDailyRegenerate) {
          await onBeforeForceDailyRegenerate(effectiveDailyStatus.todayDateKey);
        }
        const res = await triggerDailyAutoBook({
          force,
          wait: false,
          avoidBooks: buildDailyAvoidBooks(books),
        });
        if (res) {
          syncDailyStatusState(res);
          const producedBook = res.book ?? res.todayBook;
          if (producedBook) {
            onBookCreatedOrUpdated(producedBook);
            onSelectBook(producedBook.id);
            setCurrentPageIdx(0);
          }
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not start daily edition right now.'
        );
      } finally {
        setDailyTriggering(false);
      }
    },
    [
      books,
      dailyTriggering,
      effectiveDailyStatus?.todayDateKey,
      onBeforeForceDailyRegenerate,
      onBookCreatedOrUpdated,
      onSelectBook,
      syncDailyStatusState,
    ]
  );
  const [provider, setProvider] = useState<AiGeneratorProvider>('gemini-free');
  const [ollamaUrl, setOllamaUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('qubee_fidel_ollama_url_v1') || 'http://localhost:11434';
    } catch {
      return 'http://localhost:11434';
    }
  });
  const [ollamaModel, setOllamaModel] = useState<string>(() => {
    try {
      return localStorage.getItem('qubee_fidel_ollama_model_v1') || 'llama3.2';
    } catch {
      return 'llama3.2';
    }
  });
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [hasServerOllamaEnv, setHasServerOllamaEnv] = useState(false);
  const [ollamaTesting, setOllamaTesting] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<BookGenerationProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportState, setExportState] = useState<string | null>(null);
  const [readingViewMode, setReadingViewMode] = useState<'scroll' | 'paginated'>('scroll');
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [showCoverStudio, setShowCoverStudio] = useState(false);
  const [showPrintSetup, setShowPrintSetup] = useState(false);
  const [showArtifactStudio, setShowArtifactStudio] = useState(true);
  const [printConfig, setPrintConfig] = useState<BookPrintConfig>(() =>
    loadSavedBookPrintConfig()
  );
  const [vectorFontsReady, setVectorFontsReady] = useState(false);
  const [transformBusyIdx, setTransformBusyIdx] = useState<number | null>(null);
  const [chapterTargetLang, setChapterTargetLang] = useState<SupportedLanguage>('om');
  const [aiOromoTitles, setAiOromoTitles] = useState<OromoClassicalTitleRecommendation[]>([]);
  const [isLoadingOromoTitles, setIsLoadingOromoTitles] = useState(false);
  const [oromoTitleError, setOromoTitleError] = useState<string | null>(null);
  const [activeOromoPickId, setActiveOromoPickId] = useState<string | null>(null);
  const [oromoCycleOffset, setOromoCycleOffset] = useState(0);
  const [oromoRecommendFocus, setOromoRecommendFocus] =
    useState<OromoRecommendFocus>('love-golden');
  const [showOromoClassicalShelf, setShowOromoClassicalShelf] = useState(true);

  const [localMediaMap, setLocalMediaMap] = useState<
    Record<string, ChapterMediaEntry>
  >({});
  const chapterMediaMap = autoMediaMap ?? localMediaMap;
  const setChapterMediaMap = onChangeAutoMediaMap ?? setLocalMediaMap;

  const [workerTick, setWorkerTick] = useState(0);
  const [expandedPreviewKey, setExpandedPreviewKey] = useState<string | null>(null);
  const [castDirtyForBook, setCastDirtyForBook] = useState(false);
  const [pendingAutoDownload, setPendingAutoDownload] = useState<{
    key: string;
    kind: 'audio' | 'video';
  } | null>(null);

  const [coverDraft, setCoverDraft] = useState<BookCoverConfig>({
    style: 'heritage-emerald',
    motif: 'highlands',
    authorName: 'Independent Author',
  });

  const abortRef = useRef<AbortController | null>(null);
  const sharedAudioCtxRef = useRef<AudioContext | null>(null);
  const isWorkerRunningRef = useRef(false);
  const workerAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const chapterMediaRef = useRef<Record<string, ChapterMediaEntry>>({});
  const priorityKeyRef = useRef<string | null>(null);
  const pendingDownloadRef = useRef<{ key: string; kind: 'audio' | 'video' } | null>(
    null
  );
  const previewVideoRefs = useRef<Record<string, HTMLMediaElement | null>>({});
  const chapterScrollRefs = useRef<Record<number, HTMLElement | null>>({});
  const documentTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chapterMediaRef.current = chapterMediaMap;
  }, [chapterMediaMap]);

  useEffect(() => {
    pendingDownloadRef.current = pendingAutoDownload;
  }, [pendingAutoDownload]);

  useEffect(() => {
    try {
      localStorage.setItem('qubee_fidel_ollama_url_v1', ollamaUrl);
      localStorage.setItem('qubee_fidel_ollama_model_v1', ollamaModel);
      localStorage.setItem('qubee_fidel_quota_mode_v1', quotaMode);
      localStorage.setItem('qubee_fidel_gemini_model_v1', geminiModel);
    } catch {
      // ignore localStorage limits
    }
  }, [ollamaUrl, ollamaModel, quotaMode, geminiModel]);

  useEffect(() => {
    saveBookPrintConfig(printConfig);
  }, [printConfig]);

  const handleAutoConnectOllama = useCallback(
    async (opts?: { silent?: boolean; switchIfConnected?: boolean }) => {
      if (!opts?.silent) {
        setOllamaTesting(true);
        setOllamaStatus(null);
        setErrorMsg(null);
      }
      try {
        const res = await autoConnectOllama({
          preferredUrl: ollamaUrl,
          preferredModel: ollamaModel,
        });
        if (!mountedRef.current) return res;
        if (res.connected) {
          setOllamaUrl(res.url);
          setOllamaModels(res.models);
          if (res.model) setOllamaModel(res.model);
          setOllamaStatus({
            ok: true,
            message:
              res.models.length > 0
                ? `Auto-connected: ${res.label} · ${res.models.length} model${res.models.length > 1 ? 's' : ''} ready (${res.model})`
                : `Auto-connected: ${res.label}, no models pulled yet — run "ollama pull ${res.model || 'llama3.2'}"`,
          });
          if (opts?.switchIfConnected) {
            setProvider('local-ollama');
          }
        } else if (!opts?.silent) {
          setOllamaStatus({
            ok: false,
            message:
              'No local Ollama server found on 127.0.0.1:11434 or localhost:11434. Start Ollama locally (`ollama serve`), set OLLAMA_ORIGINS="*" if opening from HTTPS, or enter a public HTTPS tunnel URL.',
          });
        }
        return res;
      } catch (err) {
        if (!opts?.silent && mountedRef.current) {
          setOllamaStatus({
            ok: false,
            message: err instanceof Error ? err.message : 'Failed to auto-connect Ollama.',
          });
        }
        return null;
      } finally {
        if (!opts?.silent && mountedRef.current) {
          setOllamaTesting(false);
        }
      }
    },
    [ollamaModel, ollamaUrl]
  );

  useEffect(() => {
    let cancelled = false;
    void ensureVectorPrintFontsLoaded().then((ready) => {
      if (!cancelled && ready) setVectorFontsReady(true);
    });
    Promise.all([
      fetch('/api/health')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      autoConnectOllama({
        preferredUrl: ollamaUrl,
        preferredModel: ollamaModel,
      }).catch(() => null),
      fetchGeminiQuotaStatus().catch(() => null),
    ]).then(([healthData, ollamaRes, qStatus]) => {
      if (cancelled) return;
      const health = healthData as { hasGeminiKey?: boolean; hasOllamaEnv?: boolean } | null;
      if (health?.hasOllamaEnv) {
        setHasServerOllamaEnv(true);
      }
      if (qStatus) {
        setQuotaStatus(qStatus);
      }
      if (ollamaRes?.connected) {
        setOllamaUrl(ollamaRes.url);
        setOllamaModels(ollamaRes.models);
        if (ollamaRes.model) setOllamaModel(ollamaRes.model);
        setOllamaStatus({
          ok: true,
          message:
            ollamaRes.models.length > 0
              ? `Auto-connected: ${ollamaRes.label} · ${ollamaRes.models.length} model${ollamaRes.models.length > 1 ? 's' : ''} ready (${ollamaRes.model})`
              : `Auto-connected: ${ollamaRes.label}, no models pulled yet — run "ollama pull ${ollamaRes.model || 'llama3.2'}"`,
        });
        if (health && health.hasGeminiKey === false) {
          setProvider('local-ollama');
        }
      }
    });
    return () => {
      cancelled = true;
    };
    // Run startup auto-detection once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshQuotaStatus = useCallback(async (manual = false) => {
    if (manual) setRefreshingQuota(true);
    try {
      const status = await fetchGeminiQuotaStatus();
      if (mountedRef.current && status) {
        setQuotaStatus(status);
        setQuotaNowMs(Date.now());
      }
    } finally {
      if (mountedRef.current && manual) {
        setRefreshingQuota(false);
      }
    }
  }, []);

  const handleResetQuotaPool = useCallback(async () => {
    setResettingQuotaPool(true);
    try {
      await resetGeminiQuotaCache();
      await refreshQuotaStatus();
    } finally {
      if (mountedRef.current) setResettingQuotaPool(false);
    }
  }, [refreshQuotaStatus]);

  const hasCoolingQuotaModel = Boolean(
    quotaStatus?.models.some((m) => m.status === 'cooldown')
  );

  useEffect(() => {
    if (provider !== 'gemini-free' && !hasCoolingQuotaModel) return;
    setQuotaNowMs(Date.now());
    const id = window.setInterval(() => {
      setQuotaNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [provider, hasCoolingQuotaModel]);

  useEffect(() => {
    if (!isGenerating || provider !== 'gemini-free') return;
    const id = window.setInterval(() => {
      void refreshQuotaStatus();
    }, 12_000);
    return () => window.clearInterval(id);
  }, [isGenerating, provider, refreshQuotaStatus]);

  useEffect(() => {
    if (!quotaStatus) return;
    const justExpired = quotaStatus.models.some(
      (m) =>
        m.status === 'cooldown' &&
        m.resumeAtIso &&
        new Date(m.resumeAtIso).getTime() <= quotaNowMs
    );
    if (justExpired) {
      void refreshQuotaStatus();
    }
  }, [quotaNowMs, quotaStatus, refreshQuotaStatus]);

  const handleTestOllamaConnection = async (targetUrl = ollamaUrl) => {
    setOllamaTesting(true);
    setOllamaStatus(null);
    setErrorMsg(null);
    try {
      const res = await testOllamaEndpoint(targetUrl);
      setOllamaModels(res.models);
      if (res.models.length > 0 && !res.models.includes(ollamaModel.trim())) {
        setOllamaModel(res.models[0]);
      }
      const modeLabel =
        targetUrl === '__server_local__'
          ? 'via Local Server Proxy (127.0.0.1:11434)'
          : targetUrl === '__server_env__'
            ? 'via Server Environment'
            : res.transport === 'proxy'
              ? 'via Server Proxy'
              : 'Direct Local';
      setOllamaStatus({
        ok: true,
        message:
          res.models.length > 0
            ? `Connected (${modeLabel}) · ${res.models.length} model${res.models.length > 1 ? 's' : ''} ready`
            : `Connected (${modeLabel}), no models pulled yet — run "ollama pull ${ollamaModel || 'llama3.2'}"`,
      });
    } catch (err) {
      setOllamaStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach Ollama endpoint.',
      });
    } finally {
      setOllamaTesting(false);
    }
  };

  const ensureAudioCtxUnlocked = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!sharedAudioCtxRef.current || sharedAudioCtxRef.current.state === 'closed') {
        sharedAudioCtxRef.current = new AudioContext();
      }
      if (sharedAudioCtxRef.current.state === 'suspended') {
        void sharedAudioCtxRef.current.resume().catch(() => undefined);
      }
    } catch {
      // ignore AudioContext restriction until next interaction
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onFirstGesture = () => {
      ensureAudioCtxUnlocked();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pointerdown', onFirstGesture);
      workerAbortRef.current?.abort();
      if (!autoMediaMap) {
        for (const entry of Object.values(chapterMediaRef.current)) {
          if (entry.audioUrl) URL.revokeObjectURL(entry.audioUrl);
          if (entry.videoUrl) URL.revokeObjectURL(entry.videoUrl);
        }
      }
      if (sharedAudioCtxRef.current && sharedAudioCtxRef.current.state !== 'closed') {
        void sharedAudioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [ensureAudioCtxUnlocked, autoMediaMap]);

  // Sync cover draft when active book changes, and auto-generate initial cover if missing
  useEffect(() => {
    if (!activeBook) return;
    if (activeBook.cover?.dataUrl) {
      setCoverDraft(activeBook.cover);
      return;
    }
    const defaultCfg: BookCoverConfig = {
      style:
        activeBook.language === 'am'
          ? 'clothbound-ivory'
          : activeBook.language === 'om'
            ? 'heritage-emerald'
            : 'modern-minimal',
      motif: activeBook.genre.includes('Sci-Fi') ? 'acoustic-waves' : 'highlands',
      authorName: activeBook.cover?.authorName || 'Independent Author',
    };
    const dataUrl = renderBookCoverToDataUrl(activeBook, defaultCfg);
    const withData: BookCoverConfig = { ...defaultCfg, dataUrl };
    setCoverDraft(withData);
    onBookCreatedOrUpdated({ ...activeBook, cover: withData });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBook?.id, activeBook?.title]);

  const effectiveExportSettings = useMemo<ExportSettings>(() => {
    const base = settings ?? FALLBACK_EXPORT_SETTINGS;
    return {
      ...base,
      speechRate: speechRate || base.speechRate || 1.0,
    };
  }, [settings, speechRate]);

  const resolvedBookCast = useMemo<CharacterVoiceProfile[]>(() => {
    if (!activeBook) return [];
    const allTexts = activeBook.chapters.flatMap((ch) =>
      ch.sections.flatMap((sec) => sec.paragraphs)
    );
    return extractCharacterCastFromTexts(
      allTexts,
      activeBook.characterCast ?? [],
      effectiveExportSettings.geminiVoiceName
    );
  }, [activeBook, effectiveExportSettings.geminiVoiceName]);

  const handleUpdateBookCharacter = (
    charId: string,
    patch: Partial<Pick<CharacterVoiceProfile, 'gender' | 'ageGroup' | 'voiceName'>>
  ) => {
    if (!activeBook) return;
    const nextCast = resolvedBookCast.map((ch, idx) => {
      if (ch.id !== charId) return ch;
      const nextGender = patch.gender ?? ch.gender;
      const nextAge = patch.ageGroup ?? ch.ageGroup;
      const personaChanged =
        (patch.gender !== undefined && patch.gender !== ch.gender) ||
        (patch.ageGroup !== undefined && patch.ageGroup !== ch.ageGroup);
      const spec = assignVoiceForPersona(
        nextGender,
        nextAge,
        idx,
        effectiveExportSettings.geminiVoiceName
      );
      return {
        ...ch,
        gender: nextGender,
        ageGroup: nextAge,
        voiceName: patch.voiceName ?? (personaChanged ? spec.voiceName : ch.voiceName),
        voiceStyle: personaChanged ? spec.voiceStyle : ch.voiceStyle,
      };
    });
    setCastDirtyForBook(true);
    onBookCreatedOrUpdated({
      ...activeBook,
      characterCast: nextCast,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRegenerateBookMediaWithUpdatedCast = () => {
    if (!activeBook) return;
    const prefix = `${activeBook.id}::`;
    workerAbortRef.current?.abort();
    setChapterMediaMap((prev) => {
      const next: Record<string, ChapterMediaEntry> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith(prefix)) {
          if (v.audioUrl) URL.revokeObjectURL(v.audioUrl);
          if (v.videoUrl) URL.revokeObjectURL(v.videoUrl);
        } else {
          next[k] = v;
        }
      }
      return next;
    });
    setCastDirtyForBook(false);
    setWorkerTick((t) => t + 1);
  };

  const effectiveDataMode =
    effectiveExportSettings.dataUsageMode ??
    (effectiveExportSettings.lowDataMode ? 'low' : 'standard');
  const isLowDataMode = effectiveDataMode === 'low';
  void onChangeSettings;

  // Automatic background Audio & Video generator per chapter AND whole book (paused in Low Data Mode unless explicitly clicked)
  useEffect(() => {
    if (!activeBook || activeBook.chapters.length === 0) return;
    if (isWorkerRunningRef.current) return;

    const wholeKey = `${activeBook.id}::__whole__`;
    const isLowData =
      (effectiveExportSettings.dataUsageMode ??
        (effectiveExportSettings.lowDataMode ? 'low' : 'standard')) === 'low';

    const findNextTarget = (): { kind: 'chapter'; chapterNumber: number } | { kind: 'whole' } | null => {
      const priorityKey = priorityKeyRef.current;
      if (priorityKey && priorityKey !== wholeKey) {
        const prioCh = activeBook.chapters.find(
          (ch) => `${activeBook.id}::${ch.chapterNumber}` === priorityKey
        );
        const prioEntry = chapterMediaRef.current[priorityKey];
        if (
          prioCh &&
          prioEntry?.status !== 'ready' &&
          prioEntry?.status !== 'error'
        ) {
          return { kind: 'chapter', chapterNumber: prioCh.chapterNumber };
        }
      }

      if (priorityKey === wholeKey && !isGenerating) {
        const wholeEntry = chapterMediaRef.current[wholeKey];
        if (wholeEntry?.status !== 'ready' && wholeEntry?.status !== 'error') {
          return { kind: 'whole' };
        }
      }

      if (isLowData || isGenerating) {
        return null;
      }

      const nextChapter = activeBook.chapters.find((ch) => {
        const k = `${activeBook.id}::${ch.chapterNumber}`;
        const existing = chapterMediaRef.current[k];
        return !existing || (existing.status !== 'ready' && existing.status !== 'error');
      });
      if (nextChapter) {
        return { kind: 'chapter', chapterNumber: nextChapter.chapterNumber };
      }

      if (!isGenerating) {
        const wholeEntry = chapterMediaRef.current[wholeKey];
        const staleCount =
          wholeEntry &&
          wholeEntry.chapterCount !== undefined &&
          wholeEntry.chapterCount !== activeBook.chapters.length;
        if (
          !wholeEntry ||
          staleCount ||
          (wholeEntry.status !== 'ready' && wholeEntry.status !== 'error')
        ) {
          return { kind: 'whole' };
        }
      }

      return null;
    };

    const nextTarget = findNextTarget();
    if (!nextTarget) return;

    const bookSnapshot = activeBook;
    const isWholeTarget = nextTarget.kind === 'whole';
    const key = isWholeTarget
      ? wholeKey
      : `${bookSnapshot.id}::${nextTarget.chapterNumber}`;
    if (priorityKeyRef.current === key) {
      priorityKeyRef.current = null;
    }

    const chapterProject = bookToDocumentProject(
      bookSnapshot,
      effectiveExportSettings.speechRate,
      isWholeTarget ? undefined : nextTarget.chapterNumber
    );

    const languageLabel = getLanguageDisplayLabel(bookSnapshot.language);
    if (chapterProject.segments.length === 0) {
      setChapterMediaMap((prev) => ({
        ...prev,
        [key]: {
          status: 'error',
          progressPct: 0,
          statusLabel: 'No readable text',
          languageLabel,
          chapterCount: bookSnapshot.chapters.length,
          error: isWholeTarget
            ? 'Book contains no text segments.'
            : 'Chapter contains no text segments.',
        },
      }));
      return;
    }

    const chapterSettings: ExportSettings = {
      ...effectiveExportSettings,
      geminiNarrationStyle: getLanguageNarrationStyle(
        bookSnapshot.language,
        effectiveExportSettings.geminiNarrationStyle
      ),
    };
    const bookCast = extractCharacterCastFromTexts(
      bookSnapshot.chapters.flatMap((ch) =>
        ch.sections.flatMap((sec) => sec.paragraphs)
      ),
      bookSnapshot.characterCast ?? [],
      chapterSettings.geminiVoiceName
    );
    const projectWithCast: DocumentProject = {
      ...chapterProject,
      characterCast: bookCast,
    };

    const slugBase =
      bookSnapshot.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'chapter';
    const langTag = bookSnapshot.language;
    const controller = new AbortController();
    workerAbortRef.current = controller;
    isWorkerRunningRef.current = true;

    const updateEntry = (patch: Partial<ChapterMediaEntry>) => {
      setChapterMediaMap((prev) => {
        const current = prev[key] ?? {
          status: 'queued',
          progressPct: 0,
          statusLabel: 'Preparing...',
          languageLabel,
        };
        if (patch.audioUrl && current.audioUrl && current.audioUrl !== patch.audioUrl) {
          URL.revokeObjectURL(current.audioUrl);
        }
        if (patch.videoUrl && current.videoUrl && current.videoUrl !== patch.videoUrl) {
          URL.revokeObjectURL(current.videoUrl);
        }
        return {
          ...prev,
          [key]: { ...current, ...patch },
        };
      });
    };

    void (async () => {
      try {
        updateEntry({
          status: 'audio',
          progressPct: 8,
          statusLabel: isWholeTarget
            ? `Combining whole ${languageLabel} book audio...`
            : `Generating ${languageLabel} audio...`,
          chapterCount: bookSnapshot.chapters.length,
        });

        let renderedAudio: RenderedAudioResult | null = null;

        if (isWholeTarget) {
          const chapterEntriesForStitch = bookSnapshot.chapters.map((ch) => {
            const cKey = `${bookSnapshot.id}::${ch.chapterNumber}`;
            const cEntry = chapterMediaRef.current[cKey];
            const cProj = bookToDocumentProject(
              bookSnapshot,
              chapterSettings.speechRate,
              ch.chapterNumber
            );
            return {
              wavBlob: cEntry?.audioBlob,
              segments: cProj.segments,
              segmentTimings: cEntry?.segmentTimings,
            };
          });

          if (chapterEntriesForStitch.every((c) => Boolean(c.wavBlob))) {
            renderedAudio = await combineChapterAudioEntriesToWholeBook(
              chapterEntriesForStitch.map((c) => ({
                wavBlob: c.wavBlob as Blob,
                segments: c.segments,
                segmentTimings: c.segmentTimings,
              })),
              projectWithCast.segments,
              chapterSettings,
              (pct, label) => {
                updateEntry({
                  status: 'audio',
                  progressPct: Math.max(8, Math.round(pct * 0.45)),
                  statusLabel: label,
                });
              }
            );
          }
        }

        if (!renderedAudio) {
          const shouldUseGemini =
            chapterSettings.audioMode === 'gemini-tts' ||
            chapterSettings.audioMode === 'afaan-oromoo-native';
          if (shouldUseGemini) {
            try {
              renderedAudio = await renderGeminiTtsAudio(
                projectWithCast.segments,
                chapterSettings,
                (pct, label) => {
                  updateEntry({
                    status: 'audio',
                    progressPct: Math.max(8, Math.round(pct * 0.45)),
                    statusLabel: label,
                  });
                },
                controller.signal,
                bookCast
              );
            } catch (gemErr) {
              if (controller.signal.aborted) throw gemErr;
              renderedAudio = await renderOfflineFormantAudio(
                projectWithCast.segments,
                chapterSettings,
                (pct, label) => {
                  updateEntry({
                    status: 'audio',
                    progressPct: Math.max(8, Math.round(pct * 0.45)),
                    statusLabel: label,
                  });
                },
                bookCast
              );
            }
          } else {
            renderedAudio = await renderOfflineFormantAudio(
              projectWithCast.segments,
              chapterSettings,
              (pct, label) => {
                updateEntry({
                  status: 'audio',
                  progressPct: Math.max(8, Math.round(pct * 0.45)),
                  statusLabel: label,
                });
              },
              bookCast
            );
          }
        }

        if (controller.signal.aborted) return;

        const audioFileName = isWholeTarget
          ? `${slugBase}-whole-book-${langTag}.wav`
          : `${slugBase}-ch${nextTarget.chapterNumber}-${langTag}.wav`;
        const audioTitle = isWholeTarget
          ? `${bookSnapshot.title} — Whole Book (${languageLabel} Audio)`
          : `${bookSnapshot.title} — Ch. ${nextTarget.chapterNumber} (${languageLabel} Audio)`;

        await saveExportedFileToLocalStore({
          title: audioTitle,
          fileName: audioFileName,
          kind: 'audio',
          mimeType: 'audio/wav',
          blob: renderedAudio.wavBlob,
          durationSec: renderedAudio.durationSec,
        });
        onSavedToLocalStore?.();

        const audioUrl = URL.createObjectURL(renderedAudio.wavBlob);
        if (onArtifactCreated) {
          onArtifactCreated({
            id: `ch_aud_${Date.now().toString(36)}_${isWholeTarget ? 'whole' : nextTarget.chapterNumber}`,
            kind: 'audio',
            fileName: audioFileName,
            mimeType: 'audio/wav',
            blobUrl: URL.createObjectURL(renderedAudio.wavBlob),
            sizeBytes: renderedAudio.wavBlob.size,
            durationSec: renderedAudio.durationSec,
            createdAt: new Date().toISOString(),
          });
        }

        updateEntry({
          status: 'video',
          progressPct: 48,
          statusLabel: isWholeTarget
            ? `Encoding whole ${languageLabel} book video...`
            : `Encoding ${languageLabel} video...`,
          chapterCount: bookSnapshot.chapters.length,
          audioBlob: renderedAudio.wavBlob,
          audioUrl,
          audioFileName,
          audioDurationSec: renderedAudio.durationSec,
          segmentTimings: renderedAudio.segmentTimings,
        });

        if (
          pendingDownloadRef.current?.key === key &&
          pendingDownloadRef.current.kind === 'audio'
        ) {
          triggerLocalFileDownload(renderedAudio.wavBlob, audioFileName);
          if (mountedRef.current) setPendingAutoDownload(null);
        }

        const videoResult = await renderProjectToVideoBlob(
          projectWithCast,
          chapterSettings,
          renderedAudio,
          (pct, label) => {
            updateEntry({
              status: 'video',
              progressPct: 48 + Math.round(pct * 0.52),
              statusLabel: label,
            });
          },
          controller.signal,
          sharedAudioCtxRef.current ?? undefined
        );

        if (controller.signal.aborted) return;

        const videoExt = videoResult.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const videoFileName = isWholeTarget
          ? `${slugBase}-whole-book-${langTag}.${videoExt}`
          : `${slugBase}-ch${nextTarget.chapterNumber}-${langTag}.${videoExt}`;
        const videoTitle = isWholeTarget
          ? `${bookSnapshot.title} — Whole Book (${languageLabel} Video)`
          : `${bookSnapshot.title} — Ch. ${nextTarget.chapterNumber} (${languageLabel} Video)`;

        await saveExportedFileToLocalStore({
          title: videoTitle,
          fileName: videoFileName,
          kind: 'video',
          mimeType: videoResult.mimeType,
          blob: videoResult.videoBlob,
          durationSec: videoResult.durationSec,
        });
        onSavedToLocalStore?.();

        const videoUrl = URL.createObjectURL(videoResult.videoBlob);
        if (onArtifactCreated) {
          onArtifactCreated({
            id: `ch_vid_${Date.now().toString(36)}_${isWholeTarget ? 'whole' : nextTarget.chapterNumber}`,
            kind: 'video',
            fileName: videoFileName,
            mimeType: videoResult.mimeType,
            blobUrl: URL.createObjectURL(videoResult.videoBlob),
            sizeBytes: videoResult.videoBlob.size,
            durationSec: videoResult.durationSec,
            createdAt: new Date().toISOString(),
          });
        }

        updateEntry({
          status: 'ready',
          progressPct: 100,
          statusLabel: 'Audio & Video ready',
          chapterCount: bookSnapshot.chapters.length,
          videoBlob: videoResult.videoBlob,
          videoUrl,
          videoMimeType: videoResult.mimeType,
          videoFileName,
          videoDurationSec: videoResult.durationSec,
        });

        if (
          pendingDownloadRef.current?.key === key &&
          pendingDownloadRef.current.kind === 'video'
        ) {
          triggerLocalFileDownload(videoResult.videoBlob, videoFileName);
          if (mountedRef.current) setPendingAutoDownload(null);
        }
      } catch (err) {
        if (controller.signal.aborted) {
          updateEntry({
            status: 'queued',
            progressPct: 0,
            statusLabel: 'Queued',
          });
          return;
        }
        if (mountedRef.current) {
          updateEntry({
            status: 'error',
            progressPct: 0,
            statusLabel: 'Retry media',
            error: err instanceof Error ? err.message : 'Media generation failed.',
          });
          if (pendingDownloadRef.current?.key === key) {
            setPendingAutoDownload(null);
          }
        }
      } finally {
        isWorkerRunningRef.current = false;
        workerAbortRef.current = null;
        if (mountedRef.current) {
          setWorkerTick((t) => t + 1);
        }
      }
    })();
  }, [
    activeBook,
    isGenerating,
    effectiveExportSettings,
    onArtifactCreated,
    onSavedToLocalStore,
    setChapterMediaMap,
    workerTick,
  ]);

  const deferredActiveBook = useDeferredValue(activeBook);
  const deferredPrintConfig = useDeferredValue(printConfig);

  const pages = useMemo(() => {
    if (!activeBook) return [];
    return paginateBookToPages(activeBook);
  }, [activeBook]);

  const printSummary = useMemo(() => {
    if (!deferredActiveBook) return null;
    void vectorFontsReady;
    return computeBookPrintSummary(deferredActiveBook, deferredPrintConfig);
  }, [deferredActiveBook, deferredPrintConfig, vectorFontsReady]);

  const activeBookBibliography = useMemo(() => {
    if (!activeBook) return [];
    return compileBookBibliography(activeBook);
  }, [activeBook]);

  const activeBookEvidenceStats = useMemo(() => {
    if (!activeBook) {
      return {
        groundedChapters: 0,
        totalChapters: 0,
        totalSources: 0,
        verifiedSearchSources: 0,
        totalClaims: 0,
        supportedClaims: 0,
        contestedClaims: 0,
        counterArgumentsCount: 0,
        limitationsCount: 0,
      };
    }
    return computeBookEvidenceStats(activeBook);
  }, [activeBook]);

  const activeCitationStyle: CitationFormatStyle =
    activeBook?.citationStyle ?? citationStyle;

  const safePageIdx = Math.min(currentPageIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safePageIdx] ?? null;

  const handleApplyCoverConfig = (patch: Partial<BookCoverConfig>) => {
    if (!activeBook) return;
    const nextCfg: BookCoverConfig = { ...coverDraft, ...patch };
    const dataUrl = renderBookCoverToDataUrl(activeBook, nextCfg);
    const complete: BookCoverConfig = { ...nextCfg, dataUrl };
    setCoverDraft(complete);
    onBookCreatedOrUpdated({
      ...activeBook,
      cover: complete,
      updatedAt: new Date().toISOString(),
    });
  };

  const autoRecommendedOromoTitles = useMemo(() => {
    const matchedCurated = selectAutoOromoClassicalTitles({
      genre,
      literaryRegister,
      formatStyle,
      focusMode: oromoRecommendFocus,
      count: CURATED_OROMO_CLASSICAL_TITLES.length,
    });
    const filteredAi =
      oromoRecommendFocus === 'love-golden'
        ? aiOromoTitles.filter(
            (t) =>
              t.isLoveBased ||
              /love|romance|jaalala|waadaa/i.test(`${t.genre} ${t.themes} ${t.titleOromo}`)
          )
        : aiOromoTitles;
    const combined = [...filteredAi, ...matchedCurated];
    const startIdx =
      combined.length > 3 ? (oromoCycleOffset * 3) % combined.length : 0;
    const windowPicks: OromoClassicalTitleRecommendation[] = [];
    for (let i = 0; i < Math.min(3, combined.length); i++) {
      windowPicks.push(combined[(startIdx + i) % combined.length]);
    }
    return windowPicks;
  }, [aiOromoTitles, formatStyle, genre, literaryRegister, oromoCycleOffset, oromoRecommendFocus]);

  const applyOromoClassicalBlueprint = useCallback(
    (rec: OromoClassicalTitleRecommendation, keepCurrentPageTarget = false) => {
      setLanguage((prev) => (prev === 'trilingual' ? 'trilingual' : 'om'));
      setGenre(rec.genre);
      setFormatStyle(rec.formatStyle);
      setLiteraryRegister(rec.literaryRegister);
      setLiteraryDepth('sophisticated');
      setNarrativePov(rec.narrativePov);
      setTone(rec.tone);
      setTitleOrStory(`${rec.titleOromo}: ${rec.premiseOromo}`);
      setThemesOrMotifs(
        rec.proverbAnchor
          ? `${rec.themes} | Mammaaksa: "${rec.proverbAnchor}"`
          : rec.themes
      );
      setCharactersOrSetting(rec.charactersOrSetting);
      if (!keepCurrentPageTarget && rec.suggestedPages > 0) {
        setTargetPages(rec.suggestedPages);
      }
      setActiveOromoPickId(rec.id);
      setErrorMsg(null);
    },
    []
  );

  const handleCycleOromoAutoPick = useCallback(() => {
    const nextOffset = oromoCycleOffset + 1;
    setOromoCycleOffset(nextOffset);
    const filteredAi =
      oromoRecommendFocus === 'love-golden'
        ? aiOromoTitles.filter(
            (t) =>
              t.isLoveBased ||
              /love|romance|jaalala|waadaa/i.test(`${t.genre} ${t.themes} ${t.titleOromo}`)
          )
        : aiOromoTitles;
    const pool = [
      ...filteredAi,
      ...selectAutoOromoClassicalTitles({
        genre,
        literaryRegister,
        formatStyle,
        focusMode: oromoRecommendFocus,
        count: CURATED_OROMO_CLASSICAL_TITLES.length,
      }),
    ];
    if (pool.length === 0) return;
    const currentIdx = pool.findIndex((p) => p.id === activeOromoPickId);
    const pick = pool[(currentIdx + 1) % pool.length];
    if (pick) {
      applyOromoClassicalBlueprint(pick, true);
    }
  }, [
    activeOromoPickId,
    aiOromoTitles,
    applyOromoClassicalBlueprint,
    formatStyle,
    genre,
    literaryRegister,
    oromoCycleOffset,
    oromoRecommendFocus,
  ]);

  const handleFetchFreshOromoTitles = useCallback(async () => {
    setIsLoadingOromoTitles(true);
    setOromoTitleError(null);
    try {
      const excludeTitles = [
        ...CURATED_OROMO_CLASSICAL_TITLES.map((t) => t.titleOromo),
        ...aiOromoTitles.map((t) => t.titleOromo),
      ];
      const fresh = await fetchAiOromoClassicalTitles({
        genre:
          oromoRecommendFocus === 'love-golden'
            ? 'Love & Romance Fiction (Jaalala)'
            : genre,
        formatStyle,
        literaryRegister,
        narrativePov,
        tone,
        focusMode: oromoRecommendFocus,
        seedIdea: titleOrStory.trim().slice(0, 140),
        excludeTitles,
        count: 3,
        provider,
        preferredModel: geminiModel,
        quotaMode,
        ollamaUrl,
        ollamaModel,
      });
      setAiOromoTitles((prev) => [...fresh, ...prev].slice(0, 12));
      setOromoCycleOffset(0);
      setShowOromoClassicalShelf(true);
    } catch (err) {
      setOromoTitleError(
        err instanceof Error
          ? err.message
          : 'Could not fetch AI classical Afaan Oromoo titles right now.'
      );
    } finally {
      setIsLoadingOromoTitles(false);
      void refreshQuotaStatus();
    }
  }, [
    aiOromoTitles,
    formatStyle,
    geminiModel,
    genre,
    literaryRegister,
    narrativePov,
    ollamaModel,
    ollamaUrl,
    oromoRecommendFocus,
    provider,
    quotaMode,
    refreshQuotaStatus,
    titleOrStory,
    tone,
  ]);

  const runBookGeneration = async (override?: {
    titleOrStory: string;
    language: BookLanguageOption;
    genre: string;
    narrativePov: string;
    tone: string;
    formatStyle: FictionFormatStyle;
    literaryRegister: LiteraryRegister;
    literaryDepth: LiteraryDepth;
    themesOrMotifs: string;
    charactersOrSetting: string;
    targetPages: number;
    unlimitedMode?: boolean;
    personalDevMode?: boolean;
    disciplines?: PersonalDevDiscipline[];
  }) => {
    const cfg = override ?? {
      titleOrStory,
      language,
      genre,
      narrativePov,
      tone,
      formatStyle,
      literaryRegister,
      literaryDepth,
      themesOrMotifs,
      charactersOrSetting,
      targetPages,
      unlimitedMode,
      personalDevMode,
      disciplines: selectedDisciplines,
    };
    const isPersonalDevActive = Boolean(
      cfg.personalDevMode ||
        cfg.formatStyle === 'exemplary-treatise' ||
        /personal\s*dev|self[-\s]*mastery|interdisciplinary/i.test(cfg.genre)
    );
    const activeDisciplines =
      cfg.disciplines && cfg.disciplines.length > 0
        ? cfg.disciplines
        : selectedDisciplines.length > 0
          ? selectedDisciplines
          : ALL_PERSONAL_DEV_DISCIPLINES;

    setErrorMsg(null);
    if (!cfg.titleOrStory.trim()) {
      setErrorMsg('Enter a title, thesis, or story prompt first.');
      return;
    }

    userStoppedRef.current = false;
    autoRetryCountRef.current = 0;
    setAutoRetryNote(null);
    setAutoResumeCountdown(null);
    if (resumeTimerRef.current !== null) {
      window.clearInterval(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }

    ensureAudioCtxUnlocked();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setCurrentPageIdx(0);

    try {
      await generateFullBook(
        {
          ...cfg,
          personalDevMode: isPersonalDevActive,
          disciplines: isPersonalDevActive ? activeDisciplines : undefined,
          enableEvidenceGrounding,
          citationStyle,
          unlimitedMode: cfg.unlimitedMode ?? unlimitedMode,
          quotaMode,
          preferredModel: geminiModel,
          provider,
          ollamaUrl,
          ollamaModel,
        },
        {
          onProgress: setProgress,
          onBookUpdated: (updatedBook) => {
            onBookCreatedOrUpdated(updatedBook);
          },
          onCheckpointChanged: (cp) => {
            setWriteCheckpoint(cp);
          },
        },
        controller.signal
      );
    } catch (err) {
      const latestCp = loadActiveWriteCheckpoint();
      if (latestCp) setWriteCheckpoint(latestCp);
      if (userStoppedRef.current || (err instanceof Error && err.name === 'AbortError')) {
        setErrorMsg('Generation paused. Completed chapters are saved — resume anytime.');
      } else if (autoResumeEnabled && latestCp && autoRetryCountRef.current < 3) {
        autoRetryCountRef.current += 1;
        const delaySec = autoRetryCountRef.current === 1 ? 4 : autoRetryCountRef.current === 2 ? 8 : 15;
        setAutoRetryNote(
          `Connection interrupted (${err instanceof Error ? err.message : 'network error'}). Auto-resuming from Chapter ${(latestCp.nextChapterIndexInOutline || 0) + 1} in ${delaySec}s (attempt ${autoRetryCountRef.current}/3)...`
        );
        setAutoResumeCountdown(delaySec);
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to generate document.'
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      void refreshQuotaStatus();
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await runBookGeneration();
  };

  const handleWriteRecommendedOromoBook = async (rec: OromoClassicalTitleRecommendation) => {
    if (isGenerating) return;
    applyOromoClassicalBlueprint(rec, false);
    const nextLang: BookLanguageOption = language === 'trilingual' ? 'trilingual' : 'om';
    await runBookGeneration({
      titleOrStory: `${rec.titleOromo}: ${rec.premiseOromo}`,
      language: nextLang,
      genre: rec.genre,
      narrativePov: rec.narrativePov,
      tone: rec.tone,
      formatStyle: rec.formatStyle,
      literaryRegister: rec.literaryRegister,
      literaryDepth: 'sophisticated',
      themesOrMotifs: rec.proverbAnchor
        ? `${rec.themes} | Mammaaksa: "${rec.proverbAnchor}"`
        : rec.themes,
      charactersOrSetting: rec.charactersOrSetting,
      targetPages: rec.suggestedPages > 0 ? rec.suggestedPages : targetPages,
      unlimitedMode,
    });
  };

  const handleExtendBook = async (additionalPages = 20, unlimited = false) => {
    if (!activeBook || isGenerating) return;
    userStoppedRef.current = false;
    autoRetryCountRef.current = 0;
    setAutoRetryNote(null);
    setAutoResumeCountdown(null);
    ensureAudioCtxUnlocked();
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    try {
      await extendBookWithMoreChapters(
        activeBook,
        additionalPages,
        {
          provider,
          ollamaUrl,
          ollamaModel,
        },
        {
          onProgress: setProgress,
          onBookUpdated: (updatedBook) => {
            onBookCreatedOrUpdated(updatedBook);
          },
          onCheckpointChanged: (cp) => {
            setWriteCheckpoint(cp);
          },
        },
        controller.signal,
        { unlimited, quotaMode, preferredModel: geminiModel }
      );
    } catch (err) {
      const latestCp = loadActiveWriteCheckpoint();
      if (latestCp) setWriteCheckpoint(latestCp);
      if (userStoppedRef.current || (err instanceof Error && err.name === 'AbortError')) {
        setErrorMsg('Continuation paused. Completed chapters are saved — resume anytime.');
      } else if (autoResumeEnabled && latestCp && autoRetryCountRef.current < 3) {
        autoRetryCountRef.current += 1;
        const delaySec = autoRetryCountRef.current === 1 ? 4 : autoRetryCountRef.current === 2 ? 8 : 15;
        setAutoRetryNote(
          `Connection interrupted. Auto-resuming continuation in ${delaySec}s (attempt ${autoRetryCountRef.current}/3)...`
        );
        setAutoResumeCountdown(delaySec);
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to continue writing chapters.'
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      void refreshQuotaStatus();
    }
  };

  const cancelAutoResumeCountdown = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearInterval(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setAutoResumeCountdown(null);
    setAutoRetryNote(null);
  }, []);

  const handleToggleAutoResume = (checked: boolean) => {
    setAutoResumeEnabled(checked);
    try {
      localStorage.setItem('qubee_fidel_auto_resume_v1', String(checked));
    } catch {
      // ignore
    }
    if (!checked) {
      cancelAutoResumeCountdown();
    }
  };

  const handlePauseBookGeneration = () => {
    userStoppedRef.current = true;
    cancelAutoResumeCountdown();
    abortRef.current?.abort();
    const latest = loadActiveWriteCheckpoint();
    if (latest) {
      const paused: ActiveBookWriteCheckpoint = {
        ...latest,
        status: 'paused',
        savedAt: new Date().toISOString(),
      };
      saveActiveWriteCheckpoint(paused);
      setWriteCheckpoint(paused);
    }
  };

  const handleDiscardWriteCheckpoint = () => {
    cancelAutoResumeCountdown();
    clearActiveWriteCheckpoint();
    setWriteCheckpoint(null);
    setErrorMsg(null);
  };

  const handleResumeFromCheckpoint = async (cp: ActiveBookWriteCheckpoint) => {
    if (isGenerating) return;
    cancelAutoResumeCountdown();
    const targetBook = books.find((b) => b.id === cp.bookId);
    if (!targetBook) {
      clearActiveWriteCheckpoint();
      setWriteCheckpoint(null);
      setErrorMsg('Saved draft book could not be found in your library.');
      return;
    }

    onSelectBook(targetBook.id);
    userStoppedRef.current = false;
    setErrorMsg(null);
    ensureAudioCtxUnlocked();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    try {
      if (cp.mode === 'extend') {
        await extendBookWithMoreChapters(
          targetBook,
          cp.remainingPages ?? 20,
          {
            provider: cp.request.provider || provider,
            ollamaUrl: cp.request.ollamaUrl || ollamaUrl,
            ollamaModel: cp.request.ollamaModel || ollamaModel,
          },
          {
            onProgress: setProgress,
            onBookUpdated: (updatedBook) => {
              onBookCreatedOrUpdated(updatedBook);
            },
            onCheckpointChanged: (nextCp) => {
              setWriteCheckpoint(nextCp);
            },
          },
          controller.signal,
          {
            unlimited: cp.request.unlimitedMode,
            quotaMode: cp.request.quotaMode ?? quotaMode,
            preferredModel: cp.request.preferredModel ?? geminiModel,
            resumeCheckpoint: cp,
          }
        );
      } else {
        await generateFullBook(
          cp.request,
          {
            onProgress: setProgress,
            onBookUpdated: (updatedBook) => {
              onBookCreatedOrUpdated(updatedBook);
            },
            onCheckpointChanged: (nextCp) => {
              setWriteCheckpoint(nextCp);
            },
          },
          controller.signal,
          {
            existingBook: targetBook,
            checkpoint: cp,
          }
        );
      }
      autoRetryCountRef.current = 0;
    } catch (err) {
      const latestCp = loadActiveWriteCheckpoint();
      if (latestCp) setWriteCheckpoint(latestCp);
      if (userStoppedRef.current || (err instanceof Error && err.name === 'AbortError')) {
        setErrorMsg('Generation paused. Completed chapters are saved — resume anytime.');
      } else if (autoResumeEnabled && latestCp && autoRetryCountRef.current < 3) {
        autoRetryCountRef.current += 1;
        const delaySec = autoRetryCountRef.current === 1 ? 4 : autoRetryCountRef.current === 2 ? 8 : 15;
        setAutoRetryNote(
          `Connection interrupted. Auto-resuming in ${delaySec}s (attempt ${autoRetryCountRef.current}/3)...`
        );
        setAutoResumeCountdown(delaySec);
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to resume book writing.'
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      void refreshQuotaStatus();
    }
  };

  useEffect(() => {
    resumeHandlerRef.current = handleResumeFromCheckpoint;
  });

  // Auto-resume on reload/reopen if an unfinished writing session exists
  useEffect(() => {
    if (autoResumeAttemptedOnMountRef.current) return;
    if (!autoResumeEnabled || isGenerating) return;
    const cp = loadActiveWriteCheckpoint();
    if (!cp || cp.status === 'paused') return;
    const exists = books.some((b) => b.id === cp.bookId);
    if (!exists) return;
    autoResumeAttemptedOnMountRef.current = true;
    setWriteCheckpoint(cp);
    setAutoRetryNote(
      `Found interrupted book "${cp.bookTitle}". Auto-resuming from Chapter ${(cp.nextChapterIndexInOutline || 0) + 1}...`
    );
    setAutoResumeCountdown(3);
  }, [autoResumeEnabled, isGenerating, books]);

  // Drive the countdown timer cleanly and resume online when ready
  useEffect(() => {
    if (autoResumeCountdown === null) return;
    if (isGenerating || !autoResumeEnabled) {
      cancelAutoResumeCountdown();
      return;
    }
    if (autoResumeCountdown <= 0) {
      const cp = loadActiveWriteCheckpoint() ?? writeCheckpoint;
      cancelAutoResumeCountdown();
      if (!cp) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setAutoRetryNote('Waiting for internet connection to auto-resume...');
        const onOnline = () => {
          window.removeEventListener('online', onOnline);
          if (resumeHandlerRef.current) {
            void resumeHandlerRef.current(cp);
          }
        };
        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
      }
      if (resumeHandlerRef.current) {
        void resumeHandlerRef.current(cp);
      }
      return;
    }
    const id = window.setTimeout(() => {
      setAutoResumeCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [autoResumeCountdown, isGenerating, autoResumeEnabled, writeCheckpoint, cancelAutoResumeCountdown]);

  const handleExportDocx = async () => {
    if (!activeBook) return;
    setErrorMsg(null);
    setExportState('Building print-ready Word book (.docx)...');
    try {
      const blob = await exportBookToDocxBlob(activeBook, printConfig);
      const base =
        activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'generated-story';
      const fileName = `${base}.docx`;
      await saveExportedFileToLocalStore({
        title: activeBook.title,
        fileName,
        kind: 'docx',
        mimeType: blob.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create Word document.');
    } finally {
      setExportState(null);
    }
  };

  const handleExportPdf = async () => {
    if (!activeBook || pages.length === 0) return;
    setErrorMsg(null);
    setExportState('Typesetting A4 book PDF (0%)...');
    try {
      const blob = await exportBookToPdfBlob(
        activeBook,
        pages,
        (pct) => {
          setExportState(`Typesetting A4 book PDF (${pct}%)...`);
        },
        printConfig
      );
      const base =
        activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'generated-story';
      const fileName = `${base}.pdf`;
      await saveExportedFileToLocalStore({
        title: activeBook.title,
        fileName,
        kind: 'pdf',
        mimeType: 'application/pdf',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create PDF file.');
    } finally {
      setExportState(null);
    }
  };

  const handleExportWrapCoverPdf = async () => {
    if (!activeBook) return;
    setErrorMsg(null);
    setExportState('Preparing print-ready wrap cover PDF with spine...');
    try {
      const { blob, spineWidthMm } = await exportWrapCoverToPdfBlob(activeBook, printConfig);
      const base =
        activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'generated-story';
      const fileName = `${base}-wrap-cover-${spineWidthMm}mm.pdf`;
      await saveExportedFileToLocalStore({
        title: `${activeBook.title} (Wrap Cover)`,
        fileName,
        kind: 'pdf',
        mimeType: 'application/pdf',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create wrap cover PDF.');
    } finally {
      setExportState(null);
    }
  };

  const handleExportEpub = async () => {
    if (!activeBook) return;
    setErrorMsg(null);
    setExportState('Building EPUB 3 e-book...');
    try {
      const blob = await exportBookToEpubBlob(activeBook);
      const base =
        activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'generated-book';
      const fileName = `${base}.epub`;
      await saveExportedFileToLocalStore({
        title: activeBook.title,
        fileName,
        kind: 'epub',
        mimeType: 'application/epub+zip',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create EPUB file.');
    } finally {
      setExportState(null);
    }
  };

  const handleExportAnyFormat = async (formatId: DocumentExportFormatId) => {
    if (!activeBook) return;
    setErrorMsg(null);
    setExportState(`Exporting ${formatId.toUpperCase()} document...`);
    try {
      const { blob, fileName, meta } = await exportBookInFormat(
        activeBook,
        formatId,
        pages,
        printConfig,
        (pct) => setExportState(`Preparing ${metaLabelForProgress(formatId)} (${pct}%)...`)
      );
      await saveExportedFileToLocalStore({
        title:
          formatId === 'wrap-cover-pdf'
            ? `${activeBook.title} (Wrap Cover)`
            : activeBook.title,
        fileName,
        kind: meta.kind,
        mimeType: meta.mimeType,
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export document.');
    } finally {
      setExportState(null);
    }
  };

  const metaLabelForProgress = (formatId: DocumentExportFormatId) =>
    formatId === 'pdf' ? 'Print PDF' : formatId.toUpperCase();

  const handleExportBundleZip = async () => {
    if (!activeBook) return;
    setErrorMsg(null);
    setExportState('Packaging all 14 document formats + audio/subtitles ZIP...');
    try {
      const extraItems: Array<{ fileName: string; blobOrText: Blob | string }> = [];
      for (const ch of activeBook.chapters) {
        const key = `${activeBook.id}::${ch.chapterNumber}`;
        const entry = chapterMediaMap[key];
        const chProj = bookToDocumentProject(activeBook, speechRate, ch.chapterNumber);
        if (entry?.segmentTimings && chProj.segments.length > 0) {
          extraItems.push({
            fileName: `subtitles/chapter-${ch.chapterNumber}.srt`,
            blobOrText: generateSrtSubtitles(chProj, entry.segmentTimings),
          });
        }
        if (entry?.audioBlob) {
          extraItems.push({
            fileName: `audio/${entry.audioFileName || `chapter-${ch.chapterNumber}.wav`}`,
            blobOrText: entry.audioBlob,
          });
        }
      }
      const { blob: zipBlob, fileName } = await exportAllDocumentFormatsZip(
        activeBook,
        pages,
        printConfig,
        extraItems,
        (msg) => setExportState(msg)
      );
      await saveExportedFileToLocalStore({
        title: `${activeBook.title} (All Document Formats ZIP)`,
        fileName,
        kind: 'zip',
        mimeType: 'application/zip',
        blob: zipBlob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(zipBlob, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to package book ZIP bundle.');
    } finally {
      setExportState(null);
    }
  };

  const handleTransformChapter = async (
    chapterIdx: number,
    mode: ChapterTransformMode,
    targetLang: SupportedLanguage
  ) => {
    if (!activeBook || transformBusyIdx !== null) return;
    const ch = activeBook.chapters[chapterIdx];
    if (!ch) return;
    setErrorMsg(null);
    setTransformBusyIdx(chapterIdx);
    try {
      const transformed = await transformChapterWithAi({
        chapter: ch,
        mode,
        targetLanguage: targetLang,
        bookTitle: activeBook.title,
        characterCast: resolvedBookCast,
        literaryRegister: activeBook.literaryRegister ?? literaryRegister,
        preferredModel: geminiModel,
        quotaMode,
      });
      const updatedChapters = activeBook.chapters.map((c, idx) =>
        idx === chapterIdx ? transformed : c
      );
      const nextCast = extractCharacterCastFromTexts(
        updatedChapters.flatMap((c) => c.sections.flatMap((s) => s.paragraphs)),
        activeBook.characterCast ?? [],
        effectiveExportSettings.geminiVoiceName
      );
      onBookCreatedOrUpdated({
        ...activeBook,
        chapters: updatedChapters,
        characterCast: nextCast,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to transform chapter.');
    } finally {
      setTransformBusyIdx(null);
      void refreshQuotaStatus();
    }
  };

  const handleUploadBookForAutoEdit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setAutoEditStatusMsg(null);
    setUploadingBookBusy(true);
    try {
      const lower = file.name.toLowerCase();
      let imported: GeneratedBook;
      if (lower.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as Partial<GeneratedBook>;
        if (!parsed || !Array.isArray(parsed.chapters) || parsed.chapters.length === 0) {
          throw new Error('JSON file does not contain a valid book with chapters.');
        }
        const now = new Date().toISOString();
        imported = {
          ...(parsed as GeneratedBook),
          id: `book_imp_${Date.now().toString(36)}`,
          promptInput: parsed.promptInput || `Imported from ${file.name}`,
          title: (parsed.title || file.name.replace(/\.json$/i, '')).trim(),
          subtitle: parsed.subtitle || `Imported from ${file.name}`,
          synopsis: parsed.synopsis || `Imported manuscript from ${file.name}.`,
          language: parsed.language || 'om',
          genre: parsed.genre || 'Literary Fiction',
          narrativePov:
            parsed.personalDevTrack || /^third\s*person/i.test(String(parsed.narrativePov || ''))
              ? parsed.narrativePov || 'Third Person Limited'
              : 'Third Person Limited',
          targetPages: parsed.targetPages || Math.max(1, parsed.chapters.length * 2),
          provider: parsed.provider || 'gemini-free',
          createdAt: parsed.createdAt || now,
          updatedAt: now,
        };
      } else {
        const project = await parseLocalFileToProject(file, 'auto', speechRate);
        if (!project.segments.length) {
          throw new Error('No readable text was found inside that file.');
        }
        imported = projectToGeneratedBook(project, {
          narrativePov: 'Third Person Limited',
        });
      }
      onBookCreatedOrUpdated(imported);
      onSelectBook(imported.id);
      setCurrentPageIdx(0);
      setAutoEditTargetLang(
        imported.language === 'trilingual' ? 'om' : imported.language
      );
      setAutoEditEnforceThird(!imported.personalDevTrack);
      setShowAutoEditPanel(true);
      setAutoEditStatusMsg(
        `Uploaded "${imported.title}" (${imported.chapters.length} chapter(s)). Ready to auto-edit.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to upload book for auto-editing.'
      );
    } finally {
      setUploadingBookBusy(false);
    }
  };

  const handleStopAutoEdit = () => {
    autoEditAbortRef.current?.abort();
  };

  const handleAutoEditEntireBook = async () => {
    if (!activeBook || autoEditBusy || transformBusyIdx !== null) return;
    setErrorMsg(null);
    setAutoEditStatusMsg(null);
    const controller = new AbortController();
    autoEditAbortRef.current = controller;
    setAutoEditBusy(true);
    setAutoEditProgress({
      completed: 0,
      total: activeBook.chapters.length,
      chapterTitle: activeBook.chapters[0]?.chapterTitle || 'Chapter 1',
    });
    const bookLang: SupportedLanguage =
      autoEditMode === 'translate'
        ? autoEditTargetLang
        : activeBook.language === 'trilingual'
          ? 'om'
          : activeBook.language;
    try {
      const updated = await autoEditBookWithAi(
        activeBook,
        {
          mode: autoEditMode,
          targetLanguage: bookLang,
          enforceThirdPerson: autoEditEnforceThird && !activeBook.personalDevTrack,
          editNotes: autoEditNotes,
          preferredModel: geminiModel,
          quotaMode,
          onProgress: ({ completed, total, chapterTitle, updatedBook }) => {
            onBookCreatedOrUpdated(updatedBook);
            setAutoEditProgress({ completed, total, chapterTitle });
          },
        },
        controller.signal
      );
      onBookCreatedOrUpdated(updated);
      setAutoEditStatusMsg(
        `Auto-edit completed across ${updated.chapters.length} chapter(s) (${updated.narrativePov || 'Third Person Limited'}).`
      );
    } catch (err) {
      if (controller.signal.aborted) {
        setAutoEditStatusMsg('Auto-edit paused. Completed chapters were saved.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Auto-edit failed.');
      }
    } finally {
      setAutoEditBusy(false);
      setAutoEditProgress(null);
      autoEditAbortRef.current = null;
      void refreshQuotaStatus();
    }
  };

  const handleGroundChapter = async (chapterIdx: number) => {
    if (!activeBook || groundingChapterNum !== null || groundingAllBusy) return;
    const ch = activeBook.chapters[chapterIdx];
    if (!ch) return;
    setErrorMsg(null);
    setGroundingStatusMsg(`Grounding Chapter ${ch.chapterNumber} with live Google Search...`);
    setGroundingChapterNum(ch.chapterNumber);
    try {
      const pack = await groundChapterEvidenceWithSearch(activeBook, ch, {
        preferredModel: geminiModel,
        quotaMode,
      });
      const updatedChapters = activeBook.chapters.map((c, idx) =>
        idx === chapterIdx ? { ...c, evidencePack: pack } : c
      );
      const nextBook: GeneratedBook = {
        ...activeBook,
        chapters: updatedChapters,
        evidenceGroundingEnabled: true,
        citationStyle: activeBook.citationStyle ?? citationStyle,
        updatedAt: new Date().toISOString(),
      };
      nextBook.bibliography = compileBookBibliography(nextBook);
      onBookCreatedOrUpdated(nextBook);
      const verifiedCount = (pack.sources ?? []).filter((s) => s.verifiedBySearch).length;
      setGroundingStatusMsg(
        `Chapter ${ch.chapterNumber} grounded: ${pack.claims.length} claim(s) reviewed, ${verifiedCount} live source(s) verified.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to ground chapter with search.'
      );
      setGroundingStatusMsg(null);
    } finally {
      setGroundingChapterNum(null);
      void refreshQuotaStatus();
    }
  };

  const handleGroundAllChapters = async () => {
    if (!activeBook || groundingAllBusy || groundingChapterNum !== null) return;
    const pending = activeBook.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => !ch.evidencePack);
    if (pending.length === 0) {
      setGroundingStatusMsg('All chapters already have evidence reviews attached.');
      return;
    }
    setErrorMsg(null);
    setGroundingAllBusy(true);
    let workingBook: GeneratedBook = { ...activeBook };
    let verifiedTotal = 0;
    try {
      for (let i = 0; i < pending.length; i += 1) {
        const { ch, idx } = pending[i];
        setGroundingChapterNum(ch.chapterNumber);
        setGroundingStatusMsg(
          `Verifying Chapter ${ch.chapterNumber} (${i + 1}/${pending.length}) via Google Search...`
        );
        const pack = await groundChapterEvidenceWithSearch(workingBook, ch, {
          preferredModel: geminiModel,
          quotaMode,
        });
        verifiedTotal += (pack.sources ?? []).filter((s) => s.verifiedBySearch).length;
        const updatedChapters = workingBook.chapters.map((c, cIdx) =>
          cIdx === idx ? { ...c, evidencePack: pack } : c
        );
        workingBook = {
          ...workingBook,
          chapters: updatedChapters,
          evidenceGroundingEnabled: true,
          citationStyle: workingBook.citationStyle ?? citationStyle,
          updatedAt: new Date().toISOString(),
        };
        workingBook.bibliography = compileBookBibliography(workingBook);
        onBookCreatedOrUpdated(workingBook);
      }
      setGroundingStatusMsg(
        `Completed: ${pending.length} chapter(s) grounded · ${verifiedTotal} new search-verified source(s).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch evidence verification paused.';
      setErrorMsg(msg);
      setGroundingStatusMsg(
        `Paused with completed chapters saved. ${msg}`
      );
    } finally {
      setGroundingChapterNum(null);
      setGroundingAllBusy(false);
      void refreshQuotaStatus();
    }
  };

  const handleChangeCitationStyle = (nextStyle: CitationFormatStyle) => {
    setCitationStyle(nextStyle);
    if (!activeBook) return;
    const nextBook: GeneratedBook = {
      ...activeBook,
      citationStyle: nextStyle,
      bibliography: compileBookBibliography(activeBook),
      updatedAt: new Date().toISOString(),
    };
    onBookCreatedOrUpdated(nextBook);
  };

  const handleCopyBibliography = async () => {
    if (!activeBook || activeBookBibliography.length === 0) return;
    const text = formatBibliographyText(activeBookBibliography, activeCitationStyle);
    try {
      await navigator.clipboard.writeText(text);
      setBibCopied(true);
      setGroundingStatusMsg(
        `Copied ${activeBookBibliography.length} formatted reference(s) (${CITATION_STYLE_OPTIONS.find((s) => s.id === activeCitationStyle)?.label ?? 'APA 7th'}).`
      );
      window.setTimeout(() => setBibCopied(false), 2000);
    } catch {
      setErrorMsg('Clipboard access unavailable. Use .bib export instead.');
    }
  };

  const handleDownloadBibTeX = () => {
    if (!activeBook || activeBookBibliography.length === 0) return;
    const bibtex = formatBibTeX(activeBookBibliography);
    const base =
      activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
      'bibliography';
    const blob = new Blob([bibtex], { type: 'application/x-bibtex;charset=utf-8' });
    triggerLocalFileDownload(blob, `${base}-references.bib`);
    setGroundingStatusMsg(`Downloaded ${base}-references.bib (${activeBookBibliography.length} entries).`);
  };

  const handleDownloadCoverPng = async () => {
    if (!activeBook || !coverDraft.dataUrl) return;
    const base =
      activeBook.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
      'book-cover';
    const fileName = `${base}-cover.png`;
    const blob = dataUrlToBlob(coverDraft.dataUrl);
    await saveExportedFileToLocalStore({
      title: `${activeBook.title} (Cover)`,
      fileName,
      kind: 'cover',
      mimeType: 'image/png',
      blob,
    });
    onSavedToLocalStore?.();
    triggerLocalFileDownload(blob, fileName);
  };

  const handleJumpToChapter = (chapterNumber: number) => {
    const idx = pages.findIndex((p) => p.chapterNumber === chapterNumber);
    if (idx >= 0) {
      setCurrentPageIdx(idx);
    }
    if (readingViewMode === 'scroll') {
      chapterScrollRefs.current[chapterNumber]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  };

  const handleConvertChapterToMedia = (chapterNumber?: number) => {
    if (!activeBook) return;
    const project = bookToDocumentProject(activeBook, speechRate, chapterNumber);
    onSendToMediaStudio(project);
  };

  const totalWords = activeBook ? countBookWords(activeBook) : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 no-print">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          AI Fiction &amp; Book Writer (Unlimited Pages)
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Enter any title or story premise in Afaan Oromoo, Amharic, or English. Generate unlimited multi-chapter fiction and long-form books with a custom Book Cover, present as paginated PDF and Word (.docx), and convert into narrated audio and video.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{errorMsg}</span>
          </div>
          {provider === 'gemini-free' && (
            <button
              type="button"
              onClick={() => {
                setProvider('local-ollama');
                setErrorMsg(null);
                void handleAutoConnectOllama();
              }}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-200 whitespace-nowrap shrink-0"
            >
              Switch to Ollama Endpoint
            </button>
          )}
        </div>
      )}

      {/* Automated Daily Book Generator Card */}
      {effectiveDailyStatus && (() => {
        const cfg = effectiveDailyStatus.config;
        const nextDailySec = effectiveDailyStatus.nextResetIso
          ? Math.max(
              0,
              Math.ceil(
                (new Date(effectiveDailyStatus.nextResetIso).getTime() - quotaNowMs) / 1000
              )
            )
          : effectiveDailyStatus.resetRemainingSec;
        const todayBookInLib =
          books.find(
            (b) =>
              (effectiveDailyStatus.todayBook && b.id === effectiveDailyStatus.todayBook.id) ||
              b.dailyEditionDateKey === effectiveDailyStatus.todayDateKey
          ) ?? effectiveDailyStatus.todayBook;
        const todayBookFormattedPages = todayBookInLib
          ? paginateBookToPages(todayBookInLib).length
          : 0;
        const isWritingNow = effectiveDailyStatus.isGeneratingToday || dailyTriggering;
        const liveProgress = effectiveDailyStatus.activeProgress;
        const progressPct =
          liveProgress && liveProgress.targetPages > 0
            ? Math.min(
                100,
                Math.round(
                  (liveProgress.estimatedPagesGenerated / liveProgress.targetPages) * 100
                )
              )
            : 0;
        const dailyPageOptions = Array.from(
          new Set([210, 220, 250, 300, Math.max(205, cfg.targetPages || 220)])
        ).sort((a, b) => a - b);

        return (
          <section
            aria-label="Automated Daily Book Generator"
            className="no-print space-y-3 rounded-xl border border-teal-200/80 bg-teal-50/35 p-4 dark:border-teal-900/60 dark:bg-teal-950/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Calendar className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Daily Automatic Book Edition</span>
                  <span className="font-mono text-[11px] font-medium text-teal-700 dark:text-teal-300">
                    ({effectiveDailyStatus.todayDateKey})
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Automatically writes 1 complete 200+ page Afaan Oromoo book every day (Fiction or Personal Development) and adds it directly to your library.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={dailySaving}
                  onClick={() => void handleUpdateDailyConfig({ enabled: !cfg.enabled })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cfg.enabled
                      ? 'border-teal-600 bg-teal-700 text-white hover:bg-teal-800 dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Auto-Daily: {cfg.enabled ? 'ON (1 Book/Day)' : 'Paused'}
                </button>

                <button
                  type="button"
                  disabled={dailySaving}
                  onClick={() =>
                    void handleUpdateDailyConfig({
                      autoPublishToCloud: cfg.autoPublishToCloud === false,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    cfg.autoPublishToCloud !== false
                      ? 'border-emerald-600/40 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span>
                    Auto-Publish Cloud:{' '}
                    {cfg.autoPublishToCloud !== false ? 'ON' : 'Private Only'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isWritingNow}
                  onClick={() => void handleTriggerDailyEdition(Boolean(todayBookInLib))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/50 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200 whitespace-nowrap"
                >
                  {isWritingNow ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isWritingNow
                      ? 'Writing Daily Book...'
                      : todayBookInLib
                        ? 'Write Bonus Daily Edition'
                        : "Generate Today's Book Now"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="daily-track-select"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Daily Topic (Fiction or Personal Dev)
                </label>
                <select
                  id="daily-track-select"
                  value={cfg.track === 'multilingual-treatise' ? 'alternating' : cfg.track}
                  disabled={dailySaving}
                  onChange={(e) =>
                    void handleUpdateDailyConfig({ track: e.target.value as DailyBookTrack })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="alternating">
                    Alternating (Oromo Fiction &amp; Personal Development)
                  </option>
                  <option value="personal-dev">
                    Personal Development in Afaan Oromoo (5-Discipline)
                  </option>
                  <option value="oromo-love">
                    Afaan Oromoo Fiction · Love &amp; Romance (Jaalala)
                  </option>
                  <option value="oromo-classical">
                    Afaan Oromoo Fiction · Classical &amp; Cultural Epic
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="daily-lang-select"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Daily Language
                </label>
                <select
                  id="daily-lang-select"
                  value={cfg.languagePreference === 'auto' ? 'om' : cfg.languagePreference}
                  disabled={dailySaving}
                  onChange={(e) =>
                    void handleUpdateDailyConfig({
                      languagePreference: e.target.value as BookLanguageOption,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="om">Afaan Oromoo (Qubee · Default)</option>
                  <option value="am">Amharic (አማርኛ)</option>
                  <option value="en">English</option>
                  <option value="trilingual">Trilingual (OM · AM · EN)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="daily-pages-select"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Daily Length (&gt; 200 Pages) &amp; Reset Countdown
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="daily-pages-select"
                    value={Math.max(205, cfg.targetPages || 220)}
                    disabled={dailySaving}
                    onChange={(e) =>
                      void handleUpdateDailyConfig({ targetPages: Number(e.target.value) })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {dailyPageOptions.map((pg) => (
                      <option key={pg} value={pg}>
                        {pg} pages (~{Math.max(20, Math.round(pg / 9))} ch)
                      </option>
                    ))}
                  </select>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                    Next in {formatQuotaDuration(nextDailySec)}
                  </span>
                </div>
              </div>
            </div>

            {isWritingNow && effectiveDailyStatus.activeStatusMessage && (
              <div className="space-y-1.5 rounded-lg border border-teal-200 bg-white/90 px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-teal-700 dark:text-teal-400" />
                    <span className="truncate">{effectiveDailyStatus.activeStatusMessage}</span>
                  </div>
                  {liveProgress && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
                      {liveProgress.estimatedPagesGenerated} / {liveProgress.targetPages} pp (
                      {progressPct}%)
                    </span>
                  )}
                </div>
                {liveProgress && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-100 dark:bg-teal-950">
                    <div
                      className="h-full bg-teal-700 transition-all duration-300 dark:bg-teal-400"
                      style={{ width: `${Math.max(3, progressPct)}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {todayBookInLib && !isWritingNow && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white/95 px-3.5 py-2.5 dark:border-emerald-900/50 dark:bg-slate-900">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Today&apos;s Daily Book Ready: {todayBookInLib.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {todayBookInLib.genre}
                    {todayBookInLib.formatStyle
                      ? ` · ${
                          FORMAT_STYLES.find((o) => o.id === todayBookInLib.formatStyle)
                            ?.label ?? todayBookInLib.formatStyle
                        }`
                      : ''}{' '}
                    · {todayBookInLib.chapters.length} chapters ·{' '}
                    {todayBookFormattedPages} pages ·{' '}
                    {getLanguageDisplayLabel(todayBookInLib.language)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onBookCreatedOrUpdated(todayBookInLib);
                      onSelectBook(todayBookInLib.id);
                      setCurrentPageIdx(0);
                    }}
                    className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
                  >
                    Read Today&apos;s Book
                  </button>
                  {onOpenOromoReader && (
                    <button
                      type="button"
                      onClick={() => {
                        onBookCreatedOrUpdated(todayBookInLib);
                        onOpenOromoReader(todayBookInLib, 0, false);
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Audio Reader
                    </button>
                  )}
                </div>
              </div>
            )}

            {cfg.lastError && !todayBookInLib && !isWritingNow && (
              <div className="text-[11px] text-amber-800 dark:text-amber-300">
                Scheduled run waiting to retry ({cfg.lastError}). Click &ldquo;Generate Today&apos;s Book Now&rdquo; anytime to run immediately.
              </div>
            )}

            {Array.isArray(cfg.history) && cfg.history.length > 0 && (
              <div className="border-t border-teal-200/60 pt-2 text-[11px] text-slate-600 dark:border-teal-900/50 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Recent unique editions ({cfg.history.length} excluded from repeats):
                </span>{' '}
                {cfg.history
                  .slice(0, 5)
                  .map((h) => {
                    const fmt = h.formatStyle
                      ? FORMAT_STYLES.find((o) => o.id === h.formatStyle)?.label.split(' ')[0] ??
                        h.formatStyle
                      : null;
                    return `${h.dateKey}: ${h.title}${fmt ? ` (${fmt})` : ''}`;
                  })
                  .join(' · ')}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white/80 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
                <Cloud className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                {cloudUser ? (
                  <span className="truncate">
                    {dailyCloudSyncState?.publishedBookId
                      ? `Firestore Archive & Cloud Library: Complete edition (${dailyCloudSyncState.syncedChapters} chapters)${
                          dailyCloudSyncState.publishedShareId
                            ? ' + Public Catalog link active'
                            : ' backed up privately'
                        }.`
                      : dailyCloudSyncState?.isSyncing
                        ? `Backing up daily checkpoint to Firestore (${dailyCloudSyncState.syncedChapters}/${Math.max(dailyCloudSyncState.plannedChapters, dailyCloudSyncState.syncedChapters)} ch)...`
                        : dailyCloudSyncState && dailyCloudSyncState.syncedChapters > 0
                          ? `${dailyCloudSyncState.restoredFromCloud ? 'Restored from Firestore · ' : ''}Firestore Checkpoint Active: Chapter ${dailyCloudSyncState.syncedChapters}/${Math.max(dailyCloudSyncState.plannedChapters, dailyCloudSyncState.syncedChapters)} safely persisted across restarts.`
                          : effectiveDailyStatus.activeDraftSummary
                            ? `Checkpoint queued for Firestore sync (${effectiveDailyStatus.activeDraftSummary.completedCount} ch ready).`
                            : 'Firestore Checkpoint & Cloud Library Sync ready for 200+ page volumes.'}
                  </span>
                ) : (
                  <span className="truncate">
                    Sign in under Cloud Sync to persist 200+ page checkpoints across server restarts &amp; auto-publish finished editions.
                  </span>
                )}
              </div>
              {onOpenCloudTab && (
                <button
                  type="button"
                  onClick={onOpenCloudTab}
                  className="font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300 whitespace-nowrap shrink-0"
                >
                  {cloudUser ? 'Open Cloud Library' : 'Sign In & Sync'}
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {/* Generator Configuration Panel */}
      <form
        onSubmit={handleGenerate}
        className="no-print space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Story &amp; Literary Blueprint
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {STARTER_PROMPTS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => {
                  setLanguage(sp.language);
                  setGenre(sp.genre);
                  setFormatStyle(sp.formatStyle);
                  setLiteraryRegister(sp.literaryRegister);
                  if (sp.narrativePov) setNarrativePov(sp.narrativePov);
                  if (sp.tone) setTone(sp.tone);
                  setLiteraryDepth('sophisticated');
                  const isPD = Boolean(sp.personalDevMode || sp.formatStyle === 'exemplary-treatise');
                  setPersonalDevMode(isPD);
                  if (isPD) {
                    setSelectedDisciplines(ALL_PERSONAL_DEV_DISCIPLINES);
                  }
                  setThemesOrMotifs(sp.themes);
                  setTitleOrStory(sp.titleOrStory);
                  setCharactersOrSetting(sp.characters);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  sp.personalDevMode
                    ? 'border-teal-600/50 bg-teal-50/80 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-teal-400'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              Quick Focus:
            </span>
            {(
              [
                { id: 'om', label: 'Afaan Oromoo (Qubee)' },
                { id: 'am', label: 'Amharic (አማርኛ)' },
                { id: 'en', label: 'English' },
                { id: 'trilingual', label: 'Trilingual (OM · AM · EN)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setLanguage(opt.id);
                  setShowOromoClassicalShelf(opt.id === 'om' || opt.id === 'trilingual');
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  language === opt.id
                    ? 'border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => activatePersonalDevMode(!personalDevMode)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                personalDevMode
                  ? 'border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                  : 'border-teal-600/40 bg-teal-50/70 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/30 dark:text-teal-200'
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              <span>Personal Development Book (5-Discipline)</span>
            </button>

            <button
              type="button"
              onClick={() => setEnableEvidenceGrounding((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                enableEvidenceGrounding
                  ? 'border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Evidence &amp; Citations</span>
            </button>

            {enableEvidenceGrounding && (
              <select
                aria-label="Bibliography citation style"
                value={citationStyle}
                onChange={(e) => setCitationStyle(e.target.value as CitationFormatStyle)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {CITATION_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowOromoClassicalShelf((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>
              {showOromoClassicalShelf
                ? 'Hide Classical Oromo Titles'
                : 'Show Classical Oromo Titles'}
            </span>
          </button>
        </div>

        {(personalDevMode ||
          formatStyle === 'exemplary-treatise' ||
          genre === 'Personal Development & Interdisciplinary Mastery') && (
          <section
            aria-label="Personal Development 5-Discipline Treatise Studio"
            className="space-y-3 rounded-xl border border-teal-200/80 bg-teal-50/40 p-4 dark:border-teal-900/60 dark:bg-teal-950/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-900 dark:text-teal-200">
                  <Brain className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>
                    Personal Development Treatise Mode · Expanded Knowledge &amp; Exemplary 5-Lens Architecture
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Every chapter weaves deep analytical prose with structured Discipline Synthesis Cards, an Exemplary Case Study, and a Mastery Protocol + Socratic Inquiry.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    label: 'Decision & Critical Mastery',
                    title:
                      'Mental Sovereignty & First-Principles Judgment: Mastering Cognitive Bias, Bayesian Reasoning, Institutional Power, Philosophical Clarity, and Economic Trade-Offs',
                    themes:
                      'Kahneman heuristics, falsification, sociological norms, Stoic judgment, expected value & asymmetric risk',
                  },
                  {
                    label: 'Economic Agency & Resilience',
                    title:
                      'The Compounding Human: Building Psychological Grit, Critical Literacy, Social Capital, Ethical Purpose, and Economic Freedom in an Uncertain Era',
                    themes:
                      'Self-determination theory, analytical skepticism, Bourdieu social capital, Aristotelian virtue, antifragile compounding',
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTitleOrStory(preset.title);
                      setThemesOrMotifs(preset.themes);
                    }}
                    className="rounded-md border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {PERSONAL_DEV_DISCIPLINE_META.map((disc) => {
                const active = selectedDisciplines.includes(disc.id);
                return (
                  <button
                    key={disc.id}
                    type="button"
                    onClick={() => handleToggleDiscipline(disc.id)}
                    className={`flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-teal-600 bg-white shadow-xs dark:border-teal-500 dark:bg-slate-900'
                        : 'border-slate-200 bg-slate-50/70 opacity-65 hover:opacity-100 dark:border-slate-800 dark:bg-slate-900/40'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {disc.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono ${
                          active
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {active ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <p className="text-[10px] leading-snug text-slate-600 dark:text-slate-400">
                      {disc.focus}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {(language === 'om' || language === 'trilingual' || showOromoClassicalShelf) &&
          showOromoClassicalShelf && (
            <section
              aria-label="Auto-Recommended Classical Afaan Oromoo Fiction Titles"
              className="space-y-3 border-y border-slate-100 py-4 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {oromoRecommendFocus === 'love-golden'
                      ? 'Golden-Quality Afaan Oromoo Love Fiction Picks'
                      : 'Classical Afaan Oromoo Fiction Picks'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {oromoRecommendFocus === 'love-golden'
                      ? 'Jaalala & Waadaa · Golden-tier romantic fiction with mammaaksa anchors and dual-voice Oromo casts'
                      : `Auto-matched to ${genre} · High-yield Qubee titles with mammaaksa proverb anchors and multi-voice casts`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setOromoRecommendFocus('love-golden');
                        setOromoCycleOffset(0);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        oromoRecommendFocus === 'love-golden'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      Love &amp; Devotion (Jaalala)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOromoRecommendFocus('all-classical');
                        setOromoCycleOffset(0);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        oromoRecommendFocus === 'all-classical'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      All Classical Picks
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCycleOromoAutoPick}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Next Auto-Pick</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingOromoTitles}
                    onClick={() => void handleFetchFreshOromoTitles()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                  >
                    {isLoadingOromoTitles ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isLoadingOromoTitles
                        ? 'Composing Titles...'
                        : oromoRecommendFocus === 'love-golden'
                          ? 'Fresh Love Titles (AI)'
                          : 'Generate Fresh AI Titles'}
                    </span>
                  </button>
                </div>
              </div>

              {oromoTitleError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  {oromoTitleError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {autoRecommendedOromoTitles.map((rec) => {
                  const isSelected = activeOromoPickId === rec.id;
                  return (
                    <article
                      key={rec.id}
                      className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/40 dark:border-teal-500 dark:bg-teal-950/20'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{rec.genre}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums whitespace-nowrap shrink-0">
                            {rec.suggestedPages} pages
                          </span>
                          {rec.isLoveBased && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                                Golden Tier
                              </span>
                            </>
                          )}
                          {rec.source === 'ai-generated' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                                AI Pick
                              </span>
                            </>
                          )}
                        </div>

                        <div>
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {rec.titleOromo}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {rec.subtitleEnglish}
                          </p>
                        </div>

                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {rec.premiseOromo}
                        </p>

                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {rec.literaryYieldNote}
                        </p>

                        {rec.proverbAnchor && (
                          <p className="text-[11px] italic text-slate-600 dark:text-slate-400">
                            “{rec.proverbAnchor}”
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                        <button
                          type="button"
                          onClick={() => applyOromoClassicalBlueprint(rec, false)}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:border-teal-600 hover:text-teal-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                        >
                          {isSelected ? 'Loaded in Form' : 'Use Blueprint'}
                        </button>
                        <button
                          type="button"
                          disabled={isGenerating}
                          onClick={() => void handleWriteRecommendedOromoBook(rec)}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>Write Book</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="story-prompt-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {personalDevMode
                    ? 'Book Title or Personal Development Thesis'
                    : 'Book Title or Literary Story Idea'}
                </label>
                <button
                  type="button"
                  onClick={handleCycleOromoAutoPick}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300 whitespace-nowrap"
                >
                  Auto-fill Classical Oromo Title
                </button>
              </div>
              <textarea
                id="story-prompt-input"
                rows={3}
                value={titleOrStory}
                onChange={(e) => setTitleOrStory(e.target.value)}
                placeholder={
                  personalDevMode
                    ? 'Enter your Personal Development treatise topic, transformational question, or domain mastery goal...'
                    : 'Enter a title or story premise in Afaan Oromoo (Qubee), Amharic (አማርኛ), or English...'
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-teal-400"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="story-characters-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {personalDevMode
                    ? 'Key Thinkers, Case Domains & Audience (Optional)'
                    : 'Characters, Cast & Setting (Optional)'}
                </label>
                <input
                  id="story-characters-input"
                  type="text"
                  value={charactersOrSetting}
                  onChange={(e) => setCharactersOrSetting(e.target.value)}
                  placeholder={
                    personalDevMode
                      ? 'e.g., Kahneman, Epictetus, Bourdieu, Sen, leaders & builders'
                      : 'e.g., Caaltuu, Dawit, Lake Tana, Bale Mountains'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-teal-400"
                />
              </div>

              <div>
                <label
                  htmlFor="story-themes-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {personalDevMode
                    ? 'Core Concepts, Mental Models & Principles (Optional)'
                    : 'Themes, Proverbs & Cultural Motifs (Optional)'}
                </label>
                <input
                  id="story-themes-input"
                  type="text"
                  value={themesOrMotifs}
                  onChange={(e) => setThemesOrMotifs(e.target.value)}
                  placeholder={
                    personalDevMode
                      ? 'e.g., First-principles thinking, neuroplasticity, social capital, opportunity cost'
                      : 'e.g., Mammaaksa wisdom, wax-and-gold, resilience'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-teal-400"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gen-lang-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Output Language
                </label>
                <select
                  id="gen-lang-select"
                  value={language}
                  onChange={(e) => {
                    const nextLang = e.target.value as BookLanguageOption;
                    setLanguage(nextLang);
                    setShowOromoClassicalShelf(nextLang === 'om' || nextLang === 'trilingual');
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="om">Afaan Oromoo (Qubee)</option>
                  <option value="am">Amharic (አማርኛ)</option>
                  <option value="ti">Tigrinya (ትግርኛ)</option>
                  <option value="sid">Sidama (Sidaamu Afoo)</option>
                  <option value="wal">Wolaytta (Wolayttatto)</option>
                  <option value="aa">Afar (Qafar af)</option>
                  <option value="en">English</option>
                  <option value="trilingual">Trilingual (OM · AM · EN)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="gen-genre-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Genre
                </label>
                <select
                  id="gen-genre-select"
                  value={genre}
                  onChange={(e) => {
                    const nextGenre = e.target.value;
                    setGenre(nextGenre);
                    if (/love|romance|jaalala/i.test(nextGenre)) {
                      setOromoRecommendFocus('love-golden');
                    }
                    if (/personal\s*dev|interdisciplinary/i.test(nextGenre)) {
                      activatePersonalDevMode(true);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {FICTION_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gen-format-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Literary Format Style
                </label>
                <select
                  id="gen-format-select"
                  value={formatStyle}
                  onChange={(e) => {
                    const nextFmt = e.target.value as FictionFormatStyle;
                    setFormatStyle(nextFmt);
                    if (nextFmt === 'exemplary-treatise') {
                      activatePersonalDevMode(true);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {FORMAT_STYLES.map((fs) => (
                    <option key={fs.id} value={fs.id}>
                      {fs.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="gen-register-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Prose Style &amp; Register
                </label>
                <select
                  id="gen-register-select"
                  value={literaryRegister}
                  onChange={(e) => setLiteraryRegister(e.target.value as LiteraryRegister)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {LITERARY_REGISTERS.map((lr) => (
                    <option key={lr.id} value={lr.id}>
                      {lr.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="gen-pov-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Narrative POV
                </label>
                <select
                  id="gen-pov-select"
                  value={narrativePov}
                  onChange={(e) => setNarrativePov(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {NARRATIVE_POVS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="gen-tone-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Story Tone
                </label>
                <select
                  id="gen-tone-select"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {STORY_TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="gen-depth-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Craft Depth
                </label>
                <select
                  id="gen-depth-select"
                  value={literaryDepth}
                  onChange={(e) => setLiteraryDepth(e.target.value as LiteraryDepth)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="sophisticated">Sophisticated Edition</option>
                  <option value="standard">Standard Draft</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="target-pages-range"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Target Page Count (Unlimited)
                </label>
                {unlimitedMode ? (
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                    <InfinityIcon className="h-3.5 w-3.5" />
                    <span>Continuous until stopped</span>
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label="Target page count number"
                      type="number"
                      min={1}
                      value={targetPages}
                      onChange={(e) => {
                        setUnlimitedMode(false);
                        setTargetPages(Math.max(1, Number(e.target.value) || 1));
                      }}
                      className="w-20 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">pages</span>
                  </div>
                )}
              </div>
              <input
                id="target-pages-range"
                type="range"
                min={1}
                max={1000}
                disabled={unlimitedMode}
                value={Math.min(1000, targetPages)}
                onChange={(e) => {
                  setUnlimitedMode(false);
                  setTargetPages(Number(e.target.value));
                }}
                className="w-full accent-teal-700 disabled:opacity-40 dark:accent-teal-400"
              />
              <div className="flex flex-wrap gap-1.5">
                {[5, 25, 100, 250, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setUnlimitedMode(false);
                      setTargetPages(preset);
                    }}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                      !unlimitedMode && targetPages === preset
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {preset}p
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setUnlimitedMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                    unlimitedMode
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200'
                  }`}
                >
                  <InfinityIcon className="h-3 w-3" />
                  <span>Unlimited</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Free AI Engine"
                value={provider}
                onChange={(e) => {
                  const nextProvider = e.target.value as AiGeneratorProvider;
                  setProvider(nextProvider);
                  if (nextProvider === 'local-ollama' && !ollamaStatus?.ok) {
                    void handleAutoConnectOllama();
                  }
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="gemini-free">
                  Gemini AI ({geminiModel === 'gemini-4-hydrogen' ? 'Hydrogen' : 'Flash-Lite'} · Auto-Failover)
                </option>
                <option value="local-ollama">Free Ollama (Auto-Connect Local / Server)</option>
              </select>

              {provider === 'gemini-free' && ollamaStatus?.ok && (
                <button
                  type="button"
                  onClick={() => setProvider('local-ollama')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Free Ollama Ready ({ollamaModel})</span>
                </button>
              )}

              {provider === 'local-ollama' && (
                <>
                  <input
                    aria-label="Ollama Endpoint URL"
                    type="text"
                    value={ollamaUrl}
                    onChange={(e) => {
                      setOllamaUrl(e.target.value);
                      setOllamaModels([]);
                      setOllamaStatus(null);
                    }}
                    placeholder="http://localhost:11434 or https://your-tunnel.ngrok-free.app"
                    className="min-w-[210px] flex-1 max-w-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />

                  <div className="relative">
                    <input
                      aria-label="Ollama Model"
                      type="text"
                      list="ollama-models-datalist"
                      value={ollamaModel}
                      onChange={(e) => setOllamaModel(e.target.value)}
                      placeholder="llama3.2"
                      className="w-36 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <datalist id="ollama-models-datalist">
                      {ollamaModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>

                  <button
                    type="button"
                    disabled={ollamaTesting}
                    onClick={() => void handleAutoConnectOllama()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${ollamaTesting ? 'animate-spin' : ''}`} />
                    <span>{ollamaTesting ? 'Detecting...' : 'Auto-Connect Local'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={ollamaTesting}
                    onClick={() => void handleTestOllamaConnection()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    <span>Test URL</span>
                  </button>

                  {hasServerOllamaEnv && ollamaUrl !== '__server_env__' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOllamaUrl('__server_env__');
                        void handleTestOllamaConnection('__server_env__');
                      }}
                      className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200 whitespace-nowrap"
                    >
                      Use Server OLLAMA_BASE_URL
                    </button>
                  )}
                </>
              )}
            </div>

            {provider === 'gemini-free' && (() => {
              const resetSec = quotaStatus?.nextDailyResetIso
                ? Math.max(
                    0,
                    Math.ceil(
                      (new Date(quotaStatus.nextDailyResetIso).getTime() - quotaNowMs) / 1000
                    )
                  )
                : (quotaStatus?.dailyResetRemainingSec ?? 0);
              const resetClock = formatQuotaClockTime(quotaStatus?.nextDailyResetIso);
              const totalReqToday =
                quotaStatus?.models.reduce((sum, m) => sum + m.requestsToday, 0) ?? 0;

              return (
                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => setGeminiModel('gemini-4-hydrogen')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            geminiModel === 'gemini-4-hydrogen'
                              ? 'bg-teal-700 text-white dark:bg-teal-600'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          Gemini 4 Hydrogen
                        </button>
                        <button
                          type="button"
                          onClick={() => setGeminiModel('gemini-3.5-flash-lite')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            geminiModel === 'gemini-3.5-flash-lite'
                              ? 'bg-teal-700 text-white dark:bg-teal-600'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          Gemini 3.5 Flash-Lite
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setQuotaMode((prev) => (prev === 'max-daily' ? 'balanced' : 'max-daily'))
                        }
                        title="High-Yield Packing packs ~6-10 pages per chapter so daily requests go further"
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          quotaMode === 'max-daily'
                            ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        High-Yield Packing: {quotaMode === 'max-daily' ? 'On' : 'Standard'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        <span>
                          Daily reset in{' '}
                          <strong className="font-semibold text-slate-900 dark:text-slate-100">
                            {quotaStatus ? formatQuotaDuration(resetSec) : '--'}
                          </strong>
                          {resetClock ? ` (${resetClock})` : ''}
                        </span>
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono tabular-nums">
                        {totalReqToday} req today
                        {quotaStatus && quotaStatus.cacheHitsToday > 0
                          ? ` · ${quotaStatus.cacheHitsToday} cached`
                          : ''}
                      </span>
                      <button
                        type="button"
                        disabled={refreshingQuota}
                        onClick={() => void refreshQuotaStatus(true)}
                        title="Refresh daily limit and resume timers"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${refreshingQuota ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </button>
                      {hasCoolingQuotaModel && (
                        <button
                          type="button"
                          disabled={resettingQuotaPool}
                          onClick={() => void handleResetQuotaPool()}
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${resettingQuotaPool ? 'animate-spin' : ''}`}
                          />
                          <span>Reset Pool</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {quotaStatus && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {quotaStatus.models.map((m) => {
                        const isSelected = m.model === geminiModel;
                        const pct = Math.min(
                          100,
                          Math.round((m.requestsToday / Math.max(1, m.dailyLimit)) * 100)
                        );
                        const liveCooldownSec = m.resumeAtIso
                          ? Math.max(
                              0,
                              Math.ceil(
                                (new Date(m.resumeAtIso).getTime() - quotaNowMs) / 1000
                              )
                            )
                          : m.cooldownRemainingSec;
                        const resumeClock = formatQuotaClockTime(m.resumeAtIso);
                        const isCooling = m.status === 'cooldown' && liveCooldownSec > 0;

                        return (
                          <button
                            key={m.model}
                            type="button"
                            onClick={() =>
                              setGeminiModel(
                                m.model === 'gemini-3.5-flash-lite'
                                  ? 'gemini-3.5-flash-lite'
                                  : 'gemini-4-hydrogen'
                              )
                            }
                            className={`text-left rounded-md border px-2.5 py-2 transition-colors ${
                              isSelected
                                ? 'border-teal-600/60 bg-white dark:border-teal-500/60 dark:bg-slate-900'
                                : 'border-slate-200 bg-white/70 hover:bg-white dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-900'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {m.model === 'gemini-3.5-flash-lite'
                                  ? 'Gemini 3.5 Flash-Lite'
                                  : 'Gemini 4 Hydrogen'}
                                {isSelected && (
                                  <span className="ml-1.5 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                                    (Primary)
                                  </span>
                                )}
                              </span>
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {m.requestsToday} / {m.dailyLimit} req{' '}
                                <span className="text-[10px] text-slate-400">
                                  ({m.limitSource === 'observed' ? 'limit hit' : 'est. limit'})
                                </span>
                              </span>
                            </div>

                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isCooling
                                    ? 'bg-amber-500'
                                    : pct >= 85
                                      ? 'bg-rose-500'
                                      : 'bg-teal-600 dark:bg-teal-400'
                                }`}
                                style={{ width: `${Math.max(m.requestsToday > 0 ? 3 : 0, pct)}%` }}
                              />
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                              {isCooling ? (
                                <span className="font-medium text-amber-700 dark:text-amber-300">
                                  Resume in {formatQuotaDuration(liveCooldownSec)}
                                  {resumeClock ? ` (at ${resumeClock})` : ''}
                                  {m.cooldownReason === 'daily-quota'
                                    ? ' · Daily cap'
                                    : ' · Rate limit'}
                                </span>
                              ) : (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Ready now · {m.remainingToday} left today
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {provider === 'local-ollama' && (
              <div className="space-y-1.5">
                {ollamaStatus ? (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                      ollamaStatus.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    {ollamaStatus.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    )}
                    <span>{ollamaStatus.message}</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {ollamaUrl === '__server_local__'
                      ? 'Connected via Local App Server Proxy (127.0.0.1:11434) — zero browser CORS configuration needed.'
                      : ollamaUrl === '__server_env__'
                        ? 'Using server-configured OLLAMA_BASE_URL via Server Proxy (zero CORS needed).'
                        : isLoopbackOllamaUrl(ollamaUrl)
                          ? 'Direct Local Mode: run Ollama locally (with OLLAMA_ORIGINS="*" if accessed from an HTTPS domain) or run the app server locally for zero-CORS auto-connect.'
                          : 'Remote HTTPS Tunnel Mode: routed through the app server proxy (works with ngrok, Cloudflare Tunnel, or public Ollama servers).'}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoResumeEnabled}
                onChange={(e) => handleToggleAutoResume(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Auto-Resume</span>
            </label>
            {isGenerating && (
              <button
                type="button"
                onClick={handlePauseBookGeneration}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
                <span>Pause &amp; Save Progress</span>
              </button>
            )}
            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
            >
              {unlimitedMode ? (
                <InfinityIcon className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {isGenerating
                  ? progress?.unlimitedMode
                    ? 'Writing Unlimited Chapters...'
                    : 'Generating Chapters...'
                  : unlimitedMode
                    ? provider === 'gemini-free'
                      ? 'Start Unlimited Gemini Book'
                      : 'Start Unlimited Ollama Book'
                    : `Generate ${targetPages}-Page Document`}
              </span>
            </button>
          </div>
        </div>

        {!isGenerating && writeCheckpoint && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300/80 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-100">
            <div className="space-y-0.5">
              <div className="font-semibold">
                {autoResumeCountdown !== null
                  ? `Auto-resuming "${writeCheckpoint.bookTitle}" in ${autoResumeCountdown}s...`
                  : `Saved draft ready to resume: "${writeCheckpoint.bookTitle}"`}
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-200/90">
                {autoRetryNote ||
                  `Stopped at Chapter ${(writeCheckpoint.nextChapterIndexInOutline || 0) + 1} (${writeCheckpoint.mode === 'extend' ? 'continuation' : `Vol. ${writeCheckpoint.volumeNumber}`}). All completed chapters are saved.`}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleResumeFromCheckpoint(writeCheckpoint)}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Resume Now</span>
              </button>
              {autoResumeCountdown !== null && (
                <button
                  type="button"
                  onClick={() => {
                    cancelAutoResumeCountdown();
                    const paused: ActiveBookWriteCheckpoint = {
                      ...writeCheckpoint,
                      status: 'paused',
                    };
                    saveActiveWriteCheckpoint(paused);
                    setWriteCheckpoint(paused);
                  }}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  Pause
                </button>
              )}
              <button
                type="button"
                onClick={handleDiscardWriteCheckpoint}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {isGenerating && progress && (
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-teal-950 dark:text-teal-100">
                {progress.statusMessage}
              </span>
              <span className="font-mono font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
                {progress.unlimitedMode ? (
                  <>
                    {progress.completedChapters} chapters ·{' '}
                    {progress.estimatedPagesGenerated} pages ready · ∞ Continuous
                  </>
                ) : (
                  <>
                    Chapter {progress.completedChapters} / {progress.totalChapters} ·{' '}
                    {progress.estimatedPagesGenerated} pages ready
                  </>
                )}
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-teal-200/70 dark:bg-teal-900">
              <div
                className={`h-full bg-teal-700 transition-all duration-200 dark:bg-teal-400 ${
                  progress.unlimitedMode ? 'animate-pulse' : ''
                }`}
                style={{
                  width: progress.unlimitedMode
                    ? '100%'
                    : `${Math.max(
                        6,
                        Math.round(
                          (progress.completedChapters / Math.max(1, progress.totalChapters)) * 100
                        )
                      )}%`,
                }}
              />
            </div>
          </div>
        )}
      </form>

      {/* Generated Document History Strip */}
      <div className="no-print flex flex-wrap items-center gap-2">
        {books.length > 0 && (
          <>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              Generated Library:
            </span>
            {books.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  onSelectBook(b.id);
                  setCurrentPageIdx(0);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors truncate max-w-[260px] ${
                  activeBook?.id === b.id
                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {b.dailyEditionDateKey && (
                  <Calendar className="h-3 w-3 shrink-0 text-teal-700 dark:text-teal-400" />
                )}
                <span className="truncate">{b.title}</span>
              </button>
            ))}
          </>
        )}
        <input
          id="upload-book-auto-edit-input"
          type="file"
          accept=".docx,.doc,.pdf,.rtf,.txt,.md,.json"
          onChange={(e) => void handleUploadBookForAutoEdit(e)}
          className="sr-only"
        />
        <label
          htmlFor="upload-book-auto-edit-input"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-teal-600/60 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-500/60 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/40 whitespace-nowrap shrink-0"
        >
          {uploadingBookBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          <span>{uploadingBookBusy ? 'Importing...' : 'Upload Book to Auto-Edit'}</span>
        </label>
      </div>

      {/* Paginated Book & Fiction Presenter + Cover Designer + Export Actions */}
      {activeBook && (
        <div className="no-print space-y-5">
          <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <BookOpen className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>{activeBook.title}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{activeBook.chapters.length} chapters</span>
                <span aria-hidden="true">·</span>
                <span>
                  {printSummary
                    ? `${printSummary.logicalPages} book pages · ${printSummary.physicalSheets} A4 sheets · ${printSummary.insideMarginMm}mm gutter`
                    : `${pages.length} A4 pages`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{totalWords.toLocaleString()} words</span>
                {exportState && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-700 dark:text-teal-400">{exportState}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!isGenerating && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleExtendBook(20)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200 dark:hover:bg-teal-950/70 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Continue (+20p)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExtendBook(100)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 bg-white px-3 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-500 dark:bg-slate-800 dark:text-teal-300 dark:hover:bg-teal-950/50 whitespace-nowrap shrink-0"
                  >
                    <span>+100p</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExtendBook(120, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                  >
                    <InfinityIcon className="h-3.5 w-3.5" />
                    <span>Keep Writing (∞)</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowPrintSetup((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showPrintSetup
                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>A4 Book Print Setup</span>
              </button>

              <button
                type="button"
                onClick={() => setShowArtifactStudio((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showArtifactStudio
                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Book Artifact</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCoverStudio((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showCoverStudio
                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Book Cover Designer</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportDocx()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Word (.docx)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>PDF (.pdf)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportEpub()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>EPUB (.epub)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportBundleZip()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FolderArchive className="h-3.5 w-3.5" />
                <span>All Formats (.zip)</span>
              </button>

              <DocumentFormatMenu
                disabled={exportState !== null}
                onSelectFormat={handleExportAnyFormat}
                onExportAllFormatsZip={handleExportBundleZip}
              />

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print View</span>
              </button>

              {onSharePublicBook && (
                <button
                  type="button"
                  onClick={() => onSharePublicBook(activeBook)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share Link</span>
                </button>
              )}

              {onOpenOromoReader && (
                <button
                  type="button"
                  disabled={activeBook.chapters.length === 0}
                  onClick={() => {
                    const chIdx = currentPage?.chapterNumber
                      ? Math.max(0, currentPage.chapterNumber - 1)
                      : 0;
                    onOpenOromoReader(activeBook, chIdx, false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200 whitespace-nowrap shrink-0"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  <span>Afaan Oromoo Reader</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setAutoEditTargetLang(
                    activeBook.language === 'trilingual' ? 'om' : activeBook.language
                  );
                  setAutoEditEnforceThird(!activeBook.personalDevTrack);
                  setShowAutoEditPanel((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showAutoEditPanel
                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Auto-Edit Book</span>
              </button>

              {onSendChapterToNarratorVideo && (
                <button
                  type="button"
                  disabled={activeBook.chapters.length === 0}
                  onClick={() => {
                    const chIdx = currentPage?.chapterNumber
                      ? Math.max(0, currentPage.chapterNumber - 1)
                      : 0;
                    onSendChapterToNarratorVideo(activeBook, chIdx);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 bg-white px-3.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500 dark:bg-slate-800 dark:text-teal-300 whitespace-nowrap shrink-0"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>Narrator Video</span>
                </button>
              )}

              <button
                type="button"
                disabled={activeBook.chapters.length === 0}
                onClick={() => handleConvertChapterToMedia(undefined)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
              >
                <Clapperboard className="h-3.5 w-3.5" />
                <span>Present as Audio &amp; Video</span>
              </button>
            </div>
          </div>

          {showAutoEditPanel && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 space-y-4 dark:border-teal-900 dark:bg-teal-950/20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Wand2 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <span>Auto-Edit Book: {activeBook.title}</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Automatically revise every chapter of this generated or uploaded manuscript — saving progress after each chapter while preserving bibliography and citations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAutoEditPanel(false)}
                  aria-label="Close auto-edit panel"
                  className="rounded-md p-1 text-slate-500 hover:bg-white dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Edit Mode
                  </span>
                  <select
                    value={autoEditMode}
                    onChange={(e) => setAutoEditMode(e.target.value as ChapterTransformMode)}
                    disabled={autoEditBusy}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="auto-edit">Full Auto-Edit (Flow, Grammar, Style &amp; Clarity)</option>
                    <option value="third-person">Convert Narration to Third Person</option>
                    <option value="polish">Literary Polish</option>
                    <option value="expand">Expand Scenes (~1.7x Depth)</option>
                    <option value="dialogue">Sharpen Dialogue</option>
                    <option value="translate">Translate Entire Book</option>
                  </select>
                </label>

                {autoEditMode === 'translate' ? (
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Target Language
                    </span>
                    <select
                      value={autoEditTargetLang}
                      onChange={(e) => setAutoEditTargetLang(e.target.value as SupportedLanguage)}
                      disabled={autoEditBusy}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="om">Afaan Oromoo (Qubee)</option>
                      <option value="am">Amharic (አማርኛ)</option>
                      <option value="ti">Tigrinya (ትግርኛ)</option>
                      <option value="sid">Sidama (Sidaamu Afoo)</option>
                      <option value="wal">Wolaytta</option>
                      <option value="aa">Afar</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                ) : (
                  <label className="space-y-1 md:col-span-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Optional Editorial Instructions
                    </span>
                    <input
                      type="text"
                      value={autoEditNotes}
                      onChange={(e) => setAutoEditNotes(e.target.value)}
                      disabled={autoEditBusy}
                      placeholder="e.g., Fix Qubee double vowels, tighten pacing, elevate vocabulary"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoEditEnforceThird}
                    onChange={(e) => setAutoEditEnforceThird(e.target.checked)}
                    disabled={autoEditBusy || Boolean(activeBook.personalDevTrack)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    Enforce Third Person Narrator (inni / isheen / he / she) for fiction
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  {autoEditBusy ? (
                    <button
                      type="button"
                      onClick={handleStopAutoEdit}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={transformBusyIdx !== null || activeBook.chapters.length === 0}
                      onClick={() => void handleAutoEditEntireBook()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Auto-Edit Entire Book ({activeBook.chapters.length} ch.)</span>
                    </button>
                  )}
                </div>
              </div>

              {autoEditProgress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-teal-900 dark:text-teal-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Editing: {autoEditProgress.chapterTitle}</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {autoEditProgress.completed} / {autoEditProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-200/70 dark:bg-teal-900">
                    <div
                      className="h-full bg-teal-700 transition-all duration-300 dark:bg-teal-400"
                      style={{
                        width: `${Math.max(
                          5,
                          Math.round(
                            (autoEditProgress.completed / Math.max(1, autoEditProgress.total)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {autoEditStatusMsg && (
                <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                  <span>{autoEditStatusMsg}</span>
                </div>
              )}
            </div>
          )}

          {resolvedBookCast.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Character Voice Cast ({resolvedBookCast.length} distinct voices)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Each character automatically speaks with a gender-matched (dhiira / dhalaa) and age-matched (child, young, adult, elder) voice.
                  </p>
                </div>
                {castDirtyForBook && (
                  <button
                    type="button"
                    onClick={handleRegenerateBookMediaWithUpdatedCast}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Re-render Chapters with New Voices
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {resolvedBookCast.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ch.name}
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                        {formatCharacterBadge(ch.gender, ch.ageGroup)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        aria-label={`Gender for ${ch.name}`}
                        value={ch.gender}
                        onChange={(e) =>
                          handleUpdateBookCharacter(ch.id, {
                            gender: e.target.value as CharacterGender,
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="neutral">Narrator</option>
                      </select>
                      <select
                        aria-label={`Age for ${ch.name}`}
                        value={ch.ageGroup}
                        onChange={(e) =>
                          handleUpdateBookCharacter(ch.id, {
                            ageGroup: e.target.value as CharacterAgeGroup,
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <option value="child">Child</option>
                        <option value="young">Young</option>
                        <option value="adult">Adult</option>
                        <option value="elder">Elder</option>
                      </select>
                      <select
                        aria-label={`Gemini voice for ${ch.name}`}
                        value={ch.voiceName}
                        onChange={(e) =>
                          handleUpdateBookCharacter(ch.id, {
                            voiceName: e.target.value as GeminiVoiceName,
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {(['Kore', 'Zephyr', 'Puck', 'Fenrir', 'Charon'] as GeminiVoiceName[]).map(
                          (vn) => (
                            <option key={vn} value={vn}>
                              {vn}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showArtifactStudio && (
            <BookArtifactPanel
              book={activeBook}
              onClose={() => setShowArtifactStudio(false)}
              onSavedToLocalStore={onSavedToLocalStore}
            />
          )}

          {/* Book Cover Designer Panel */}
          {showCoverStudio && (
            <div className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-12">
              <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-950 md:col-span-5">
                {coverDraft.dataUrl ? (
                  <img
                    src={coverDraft.dataUrl}
                    alt={`Book cover for ${activeBook.title}`}
                    referrerPolicy="no-referrer"
                    className="max-h-[380px] w-auto rounded shadow-md"
                  />
                ) : (
                  <div className="flex h-[320px] w-[213px] items-center justify-center rounded bg-slate-200 text-xs text-slate-500 dark:bg-slate-800">
                    Rendering Cover...
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between space-y-4 md:col-span-7">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Book Cover Artwork Generator (1200×1800)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Automatically included on Page 1 of your Word (.docx) and PDF (.pdf) exports, or download as standalone PNG.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="cover-style-select"
                        className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Edition Style
                      </label>
                      <select
                        id="cover-style-select"
                        value={coverDraft.style}
                        onChange={(e) =>
                          handleApplyCoverConfig({
                            style: e.target.value as BookCoverStyleId,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {Object.entries(COVER_STYLES).map(([id, s]) => (
                          <option key={id} value={id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cover-motif-select"
                        className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Artwork Motif
                      </label>
                      <select
                        id="cover-motif-select"
                        value={coverDraft.motif}
                        onChange={(e) =>
                          handleApplyCoverConfig({
                            motif: e.target.value as BookCoverMotifId,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {COVER_MOTIFS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="cover-author-input"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Author Name on Cover
                    </label>
                    <input
                      id="cover-author-input"
                      type="text"
                      value={coverDraft.authorName}
                      onChange={(e) =>
                        handleApplyCoverConfig({ authorName: e.target.value })
                      }
                      placeholder="Author Name"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={handleDownloadCoverPng}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>Download Cover PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyCoverConfig({})}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Refresh Cover Render
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* A4 Book Print & Binding Modification Panel */}
          {showPrintSetup && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    A4 Book Print &amp; Binding Setup
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Prepare any A4 manuscript into a print-ready book with mirrored spine gutter, chapter recto breaks, front-matter copyright page, and optional 2-up booklet imposition or crop marks.
                  </p>
                </div>
                {printSummary && (
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0 text-right">
                    <div>
                      {printSummary.logicalPages} pages · {printSummary.physicalSheets} A4 sheets
                      {printSummary.signatureCount > 0 ? ` · ${printSummary.signatureCount} signatures` : ''}
                    </div>
                    <div className="text-[11px] text-teal-700 dark:text-teal-400">
                      Spine {printSummary.spineWidthMm} mm · Wrap {printSummary.wrapTotalWidthMm}×{printSummary.wrapTotalHeightMm} mm
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="md:col-span-2">
                  <label
                    htmlFor="book-print-layout-select"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    A4 Sheet &amp; Book Imposition Format
                  </label>
                  <select
                    id="book-print-layout-select"
                    value={printConfig.layoutMode}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        layoutMode: e.target.value as BookPrintLayoutMode,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {BOOK_PRINT_LAYOUT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {BOOK_PRINT_LAYOUT_OPTIONS.find((o) => o.id === printConfig.layoutMode)?.description}
                    {printConfig.layoutMode === 'a4-booklet-2up'
                      ? ' Print duplex with Flip on Short Edge, fold sheets along the center line, and staple or sew the spine.'
                      : ''}
                  </p>
                </div>

                {printConfig.layoutMode === 'a4-booklet-2up' ? (
                  <div>
                    <label
                      htmlFor="book-print-signature-select"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Booklet Folding Signatures
                    </label>
                    <select
                      id="book-print-signature-select"
                      value={printConfig.signaturePages}
                      onChange={(e) =>
                        setPrintConfig((prev) => ({
                          ...prev,
                          signaturePages: Number(e.target.value) as 0 | 16 | 32,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value={0}>Whole Book (Saddle-Stitch Booklet)</option>
                      <option value={16}>16-Page Signatures (4 A4 Sheets Each)</option>
                      <option value={32}>32-Page Signatures (8 A4 Sheets Each)</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="book-print-font-select"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Body Font Size &amp; Line Spacing
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        id="book-print-font-select"
                        value={printConfig.fontSizePt}
                        onChange={(e) =>
                          setPrintConfig((prev) => ({
                            ...prev,
                            fontSizePt: Number(e.target.value),
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value={10}>10 pt</option>
                        <option value={11}>11 pt</option>
                        <option value={12}>12 pt</option>
                        <option value={13}>13 pt</option>
                      </select>
                      <select
                        aria-label="Line spacing"
                        value={printConfig.lineHeight}
                        onChange={(e) =>
                          setPrintConfig((prev) => ({
                            ...prev,
                            lineHeight: Number(e.target.value),
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value={1.35}>1.35× tight</option>
                        <option value={1.5}>1.5× book</option>
                        <option value={1.65}>1.65× airy</option>
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="book-print-gutter-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Spine Binding Gutter (mm)
                  </label>
                  <input
                    id="book-print-gutter-input"
                    type="number"
                    min={0}
                    max={24}
                    step={1}
                    value={printConfig.bindingGutterMm}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        bindingGutterMm: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="book-print-outer-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Outer Fore-Edge Margin (mm)
                  </label>
                  <input
                    id="book-print-outer-input"
                    type="number"
                    min={10}
                    max={28}
                    step={1}
                    value={printConfig.outerMarginMm}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        outerMarginMm: Math.max(10, Math.min(28, Number(e.target.value) || 16)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="book-print-tb-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Top / Bottom Page Margin (mm)
                  </label>
                  <input
                    id="book-print-tb-input"
                    type="number"
                    min={12}
                    max={30}
                    step={1}
                    value={printConfig.topBottomMarginMm}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        topBottomMarginMm: Math.max(12, Math.min(30, Number(e.target.value) || 20)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="book-print-imprint-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Publisher / Imprint Name
                  </label>
                  <input
                    id="book-print-imprint-input"
                    type="text"
                    value={printConfig.publisherImprint}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({ ...prev, publisherImprint: e.target.value }))
                    }
                    placeholder="Qubee & Fidel Press"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="book-print-edition-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Edition Notice
                  </label>
                  <input
                    id="book-print-edition-input"
                    type="text"
                    value={printConfig.editionNotice}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({ ...prev, editionNotice: e.target.value }))
                    }
                    placeholder="First A4 Print Edition"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="book-print-isbn-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    ISBN / Print Reference (Optional)
                  </label>
                  <input
                    id="book-print-isbn-input"
                    type="text"
                    value={printConfig.isbnOrCatalog}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({ ...prev, isbnOrCatalog: e.target.value }))
                    }
                    placeholder="ISBN 978-..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="md:col-span-2 lg:col-span-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label
                        htmlFor="book-print-paper-stock"
                        className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                      >
                        Paper Stock (Spine Width Calculation)
                      </label>
                      <select
                        id="book-print-paper-stock"
                        value={printConfig.paperStock ?? '80gsm-white'}
                        onChange={(e) =>
                          setPrintConfig((prev) => ({
                            ...prev,
                            paperStock: e.target.value as BookPaperStockId,
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {BOOK_PAPER_STOCKS.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {printSummary && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {printSummary.bindingRecommendation} · {printSummary.spineWidthMm} mm spine
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Full cover wrap with 3mm bleed: {printSummary.wrapTotalWidthMm} × {printSummary.wrapTotalHeightMm} mm
                          {vectorFontsReady ? ' · Vector Noto Serif + Ethiopic ready' : ''}
                        </div>
                      </div>
                    )}
                  </div>
                  {printSummary && Math.abs(printSummary.recommendedGutterMm - printConfig.bindingGutterMm) >= 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPrintConfig((prev) => ({
                          ...prev,
                          bindingGutterMm: printSummary.recommendedGutterMm,
                        }))
                      }
                      className="rounded-lg border border-teal-600/40 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap shrink-0"
                    >
                      Use Recommended {printSummary.recommendedGutterMm} mm Gutter
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.mirrorMargins}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({ ...prev, mirrorMargins: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Mirror inner/outer margins for duplex binding</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.rectoChapterStart}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        rectoChapterStart: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Start chapters on right-hand (odd) page</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.includeRunningHeaders}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        includeRunningHeaders: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Alternating book / chapter running headers</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.includeCropMarks}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        includeCropMarks: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Corner trim &amp; fold crop marks</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.includeCopyrightPage}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        includeCopyrightPage: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Copyright &amp; colophon front-matter page</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printConfig.includeCoverPage}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        includeCoverPage: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Include Book Cover on Page 1</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Export A4 Print Book (.pdf)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportWrapCoverPdf()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap shrink-0"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>
                    Wrap Cover PDF ({printSummary ? `${printSummary.spineWidthMm} mm spine` : 'Spine'})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDocx()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Export Bound Word (.docx)</span>
                </button>
                <DocumentFormatMenu
                  disabled={exportState !== null}
                  onSelectFormat={handleExportAnyFormat}
                  onExportAllFormatsZip={handleExportBundleZip}
                  buttonLabel="More Formats (ODT/RTF/DOC/HTML/MD/TEX/FB2)"
                  align="left"
                />
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Browser A4 Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintConfig(DEFAULT_BOOK_PRINT_CONFIG)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0"
                >
                  Reset A4 Defaults
                </button>
              </div>
            </div>
          )}

          {/* Chapter Navigator + A4 Paginated Book Reader */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4 max-h-[760px] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Chapters · Auto Audio &amp; Video ({getLanguageDisplayLabel(activeBook.language)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCurrentPageIdx(0);
                  if (readingViewMode === 'scroll') {
                    documentTopRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }
                }}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  safePageIdx === 0
                    ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-200'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                }`}
              >
                Cover &amp; Table of Contents
              </button>

              {(() => {
                const wholeKey = `${activeBook.id}::__whole__`;
                const wholeEntry = chapterMediaMap[wholeKey];
                const isWholeAudioReady = Boolean(wholeEntry?.audioBlob && wholeEntry?.audioFileName);
                const isWholeVideoReady = Boolean(wholeEntry?.videoBlob && wholeEntry?.videoFileName);
                const isWholePendingAudio =
                  pendingAutoDownload?.key === wholeKey && pendingAutoDownload.kind === 'audio';
                const isWholePendingVideo =
                  pendingAutoDownload?.key === wholeKey && pendingAutoDownload.kind === 'video';
                const isWholePreviewOpen = expandedPreviewKey === wholeKey;

                return (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-800/70 dark:bg-teal-950/20">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Whole Book ({activeBook.chapters.length} Chapters)
                      </span>
                      <span className="font-mono text-[10px] font-medium text-teal-700 dark:text-teal-400">
                        {getLanguageDisplayLabel(activeBook.language)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {wholeEntry?.statusLabel ||
                        (isLowDataMode
                          ? 'Low Data Mode — tap Whole Audio or Video to download compressed media'
                          : 'Auto-generates complete audio & video after chapters finish')}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          ensureAudioCtxUnlocked();
                          if (isWholeAudioReady && wholeEntry?.audioBlob && wholeEntry.audioFileName) {
                            triggerLocalFileDownload(wholeEntry.audioBlob, wholeEntry.audioFileName);
                          } else {
                            priorityKeyRef.current = wholeKey;
                            setPendingAutoDownload({ key: wholeKey, kind: 'audio' });
                            if (wholeEntry?.status === 'error') {
                              setChapterMediaMap((prev) => {
                                const copy = { ...prev };
                                delete copy[wholeKey];
                                return copy;
                              });
                            }
                            setWorkerTick((t) => t + 1);
                          }
                        }}
                        className={`inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          isWholeAudioReady
                            ? 'border-teal-600/40 bg-white text-teal-900 hover:bg-teal-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200'
                            : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isWholeAudioReady || (isLowDataMode && !isWholePendingAudio && wholeEntry?.status !== 'audio') ? (
                          <Download className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin text-teal-700 dark:text-teal-400" />
                        )}
                        <Music className="h-3 w-3" />
                        <span>
                          {isWholeAudioReady
                            ? 'Whole Audio (.wav)'
                            : isWholePendingAudio
                              ? 'Saving WAV...'
                              : wholeEntry?.status === 'audio'
                                ? `Audio ${wholeEntry.progressPct}%`
                                : isLowDataMode
                                  ? 'Whole Audio'
                                  : 'Auto Whole Audio'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          ensureAudioCtxUnlocked();
                          if (isWholeVideoReady && wholeEntry?.videoBlob && wholeEntry.videoFileName) {
                            triggerLocalFileDownload(wholeEntry.videoBlob, wholeEntry.videoFileName);
                          } else {
                            priorityKeyRef.current = wholeKey;
                            setPendingAutoDownload({ key: wholeKey, kind: 'video' });
                            if (wholeEntry?.status === 'error') {
                              setChapterMediaMap((prev) => {
                                const copy = { ...prev };
                                delete copy[wholeKey];
                                return copy;
                              });
                            }
                            setWorkerTick((t) => t + 1);
                          }
                        }}
                        className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          isWholeVideoReady
                            ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
                            : 'border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isWholeVideoReady || (isLowDataMode && !isWholePendingVideo && wholeEntry?.status !== 'video') ? (
                          <Download className="h-3 w-3" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin text-teal-700 dark:text-teal-400" />
                        )}
                        <Film className="h-3 w-3" />
                        <span>
                          {isWholeVideoReady
                            ? `Whole Video (${wholeEntry?.videoMimeType?.includes('mp4') ? '.mp4' : '.webm'})`
                            : isWholePendingVideo
                              ? 'Saving Video...'
                              : wholeEntry?.status === 'video'
                                ? `Video ${wholeEntry.progressPct}%`
                                : isLowDataMode
                                  ? 'Whole Video'
                                  : 'Auto Whole Video'}
                        </span>
                      </button>

                      {(isWholeAudioReady || isWholeVideoReady) && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewKey((curr) => (curr === wholeKey ? null : wholeKey))
                          }
                          aria-label="Play whole book on speaker"
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Volume2 className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                          <span>{isWholePreviewOpen ? 'Hide' : 'Play'}</span>
                        </button>
                      )}
                    </div>

                    {wholeEntry?.status === 'error' && wholeEntry.error && (
                      <div className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                        {wholeEntry.error} (Tap Audio or Video to retry)
                      </div>
                    )}

                    {isWholePreviewOpen && (isWholeAudioReady || isWholeVideoReady) && (
                      <div className="mt-2.5 space-y-2 border-t border-teal-200/70 pt-2.5 dark:border-teal-800/60">
                        {wholeEntry?.audioUrl && (
                          <audio
                            controls
                            preload="metadata"
                            src={wholeEntry.audioUrl}
                            onPlay={(e) => {
                              activatePhoneSpeakerSession(
                                wholeEntry.audioFileName || activeBook.title
                              );
                              void playMediaElementOnSpeaker(
                                e.currentTarget,
                                wholeEntry.audioFileName || activeBook.title
                              ).catch(() => undefined);
                            }}
                            className="h-9 w-full"
                          />
                        )}
                        {wholeEntry?.videoUrl && (
                          <video
                            ref={(el) => {
                              previewVideoRefs.current[wholeKey] = el;
                            }}
                            controls
                            playsInline
                            preload="metadata"
                            src={wholeEntry.videoUrl}
                            onPlay={() =>
                              activatePhoneSpeakerSession(
                                wholeEntry.videoFileName || activeBook.title
                              )
                            }
                            className="max-h-44 w-full rounded-md border border-slate-200 bg-slate-950 dark:border-slate-700"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {activeBook.chapters.map((ch, idx) => {
                const isActiveChapter = currentPage?.chapterNumber === ch.chapterNumber;
                const key = `${activeBook.id}::${ch.chapterNumber}`;
                const entry = chapterMediaMap[key];
                const isAudioReady = Boolean(entry?.audioBlob && entry?.audioFileName);
                const isVideoReady = Boolean(entry?.videoBlob && entry?.videoFileName);
                const isPendingAudio =
                  pendingAutoDownload?.key === key && pendingAutoDownload.kind === 'audio';
                const isPendingVideo =
                  pendingAutoDownload?.key === key && pendingAutoDownload.kind === 'video';
                const isPreviewOpen = expandedPreviewKey === key;

                return (
                  <div
                    key={`${ch.chapterNumber}-${idx}`}
                    className={`rounded-lg border p-3 transition-colors ${
                      isActiveChapter
                        ? 'border-teal-600 bg-teal-50/60 dark:border-teal-500 dark:bg-teal-950/30'
                        : 'border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleJumpToChapter(ch.chapterNumber)}
                      className="w-full text-left text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {ch.chapterNumber}. {ch.chapterTitle}
                    </button>

                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {ch.sections.length} sections · {getLanguageDisplayLabel(activeBook.language)}
                      </span>
                      <div className="flex items-center gap-2.5">
                        {onOpenOromoReader && (
                          <button
                            type="button"
                            onClick={() => {
                              ensureAudioCtxUnlocked();
                              onOpenOromoReader(activeBook, idx, true);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-400"
                          >
                            <Headphones className="h-3 w-3" />
                            <span>Listen Online</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleConvertChapterToMedia(ch.chapterNumber)}
                          className="font-medium text-teal-700 hover:underline dark:text-teal-400"
                        >
                          Studio
                        </button>
                      </div>
                    </div>

                    {/* Direct Per-Chapter Auto-Generated Audio & Video Download Controls */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          ensureAudioCtxUnlocked();
                          if (isAudioReady && entry?.audioBlob && entry.audioFileName) {
                            triggerLocalFileDownload(entry.audioBlob, entry.audioFileName);
                          } else {
                            priorityKeyRef.current = key;
                            setPendingAutoDownload({ key, kind: 'audio' });
                            if (entry?.status === 'error') {
                              setChapterMediaMap((prev) => {
                                const copy = { ...prev };
                                delete copy[key];
                                return copy;
                              });
                            }
                            setWorkerTick((t) => t + 1);
                          }
                        }}
                        className={`inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          isAudioReady
                            ? 'border-teal-600/40 bg-white text-teal-900 hover:bg-teal-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200'
                            : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isAudioReady || (isLowDataMode && !isPendingAudio && entry?.status !== 'audio') ? (
                          <Download className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin text-teal-700 dark:text-teal-400" />
                        )}
                        <Music className="h-3 w-3" />
                        <span>
                          {isAudioReady
                            ? 'Audio (.wav)'
                            : isPendingAudio
                              ? 'Saving WAV...'
                              : entry?.status === 'audio'
                                ? `Audio ${entry.progressPct}%`
                                : isLowDataMode
                                  ? 'Audio (.wav)'
                                  : 'Auto Audio'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          ensureAudioCtxUnlocked();
                          if (isVideoReady && entry?.videoBlob && entry.videoFileName) {
                            triggerLocalFileDownload(entry.videoBlob, entry.videoFileName);
                          } else {
                            priorityKeyRef.current = key;
                            setPendingAutoDownload({ key, kind: 'video' });
                            if (entry?.status === 'error') {
                              setChapterMediaMap((prev) => {
                                const copy = { ...prev };
                                delete copy[key];
                                return copy;
                              });
                            }
                            setWorkerTick((t) => t + 1);
                          }
                        }}
                        className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          isVideoReady
                            ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
                            : 'border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isVideoReady || (isLowDataMode && !isPendingVideo && entry?.status !== 'video') ? (
                          <Download className="h-3 w-3" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin text-teal-700 dark:text-teal-400" />
                        )}
                        <Film className="h-3 w-3" />
                        <span>
                          {isVideoReady
                            ? `Video (${entry?.videoMimeType?.includes('mp4') ? '.mp4' : '.webm'})`
                            : isPendingVideo
                              ? 'Saving Video...'
                              : entry?.status === 'video'
                                ? `Video ${entry.progressPct}%`
                                : isLowDataMode
                                  ? 'Video (.webm)'
                                  : 'Auto Video'}
                        </span>
                      </button>

                      {(isAudioReady || isVideoReady) && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewKey((curr) => (curr === key ? null : key))
                          }
                          aria-label={`Play Chapter ${ch.chapterNumber} on speaker`}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Volume2 className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                          <span>{isPreviewOpen ? 'Hide' : 'Play'}</span>
                        </button>
                      )}
                    </div>

                    {entry?.status === 'error' && entry.error && (
                      <div className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                        {entry.error} (Tap Audio or Video to retry)
                      </div>
                    )}

                    {isPreviewOpen && (isAudioReady || isVideoReady) && (
                      <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                        {entry?.audioUrl && (
                          <audio
                            controls
                            preload="metadata"
                            src={entry.audioUrl}
                            onPlay={(e) => {
                              activatePhoneSpeakerSession(
                                entry.audioFileName || ch.chapterTitle
                              );
                              void playMediaElementOnSpeaker(
                                e.currentTarget,
                                entry.audioFileName || ch.chapterTitle
                              ).catch(() => undefined);
                            }}
                            className="h-9 w-full"
                          />
                        )}
                        {entry?.videoUrl && (
                          <video
                            ref={(el) => {
                              previewVideoRefs.current[key] = el;
                            }}
                            controls
                            playsInline
                            preload="metadata"
                            src={entry.videoUrl}
                            onPlay={() =>
                              activatePhoneSpeakerSession(
                                entry.videoFileName || ch.chapterTitle
                              )
                            }
                            className="max-h-44 w-full rounded-md border border-slate-200 bg-slate-950 dark:border-slate-700"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div ref={documentTopRef} className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setReadingViewMode('scroll')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      readingViewMode === 'scroll'
                        ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Continuous Scroll
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadingViewMode('paginated')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      readingViewMode === 'paginated'
                        ? 'bg-white text-teal-800 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Page-by-Page
                  </button>
                </div>

                {readingViewMode === 'paginated' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePageIdx === 0}
                      onClick={() => setCurrentPageIdx((p) => Math.max(0, p - 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Previous</span>
                    </button>

                    <div className="flex items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>Page</span>
                      <input
                        aria-label="Jump to page number"
                        type="number"
                        min={1}
                        max={Math.max(1, pages.length)}
                        value={safePageIdx + 1}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 1;
                          setCurrentPageIdx(
                            Math.max(0, Math.min(pages.length - 1, val - 1))
                          );
                        }}
                        className="w-14 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-center text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <span>of {pages.length}</span>
                    </div>

                    <button
                      type="button"
                      disabled={safePageIdx >= pages.length - 1}
                      onClick={() =>
                        setCurrentPageIdx((p) => Math.min(pages.length - 1, p + 1))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {activeBook.formatStyle
                      ? FORMAT_STYLES.find((f) => f.id === activeBook.formatStyle)?.label || activeBook.genre
                      : activeBook.genre}
                    {' · '}
                    {activeBook.chapters.length} chapters
                    {' · '}
                    {pages.length} pages
                  </div>
                )}
              </div>

              {readingViewMode === 'paginated' && currentPage?.chapterNumber && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <Wand2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>In-Place Chapter Editor (Ch. {currentPage.chapterNumber})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const chIdx = Math.max(
                        0,
                        activeBook.chapters.findIndex(
                          (c) => c.chapterNumber === currentPage.chapterNumber
                        )
                      );
                      const isBusy = transformBusyIdx === chIdx;
                      const isGroundingThis = groundingChapterNum === currentPage.chapterNumber;
                      const bookLang: SupportedLanguage =
                        activeBook.language === 'trilingual' ? 'om' : activeBook.language;
                      return (
                        <>
                          <button
                            type="button"
                            disabled={transformBusyIdx !== null || autoEditBusy}
                            onClick={() => void handleTransformChapter(chIdx, 'auto-edit', bookLang)}
                            className="rounded-md border border-teal-700 bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 whitespace-nowrap"
                          >
                            {isBusy ? 'Editing...' : 'Auto-Edit'}
                          </button>
                          <button
                            type="button"
                            disabled={transformBusyIdx !== null || autoEditBusy}
                            onClick={() => void handleTransformChapter(chIdx, 'polish', bookLang)}
                            className="rounded-md border border-teal-600/40 bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap"
                          >
                            {isBusy ? 'Polishing...' : 'Literary Polish'}
                          </button>
                          <button
                            type="button"
                            disabled={transformBusyIdx !== null}
                            onClick={() => void handleTransformChapter(chIdx, 'expand', bookLang)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                          >
                            {isBusy ? 'Working...' : 'Expand Scene (~1.7x)'}
                          </button>
                          <button
                            type="button"
                            disabled={transformBusyIdx !== null}
                            onClick={() => void handleTransformChapter(chIdx, 'dialogue', bookLang)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                          >
                            Convert to Dialogue
                          </button>
                          <select
                            aria-label="Target language for chapter translation"
                            value={chapterTargetLang}
                            onChange={(e) => setChapterTargetLang(e.target.value as SupportedLanguage)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <option value="om">Afaan Oromoo</option>
                            <option value="am">Amharic (አማርኛ)</option>
                            <option value="ti">Tigrinya (ትግርኛ)</option>
                            <option value="sid">Sidama</option>
                            <option value="wal">Wolaytta</option>
                            <option value="aa">Afar</option>
                            <option value="en">English</option>
                          </select>
                          <button
                            type="button"
                            disabled={transformBusyIdx !== null}
                            onClick={() =>
                              void handleTransformChapter(chIdx, 'translate', chapterTargetLang)
                            }
                            className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 whitespace-nowrap"
                          >
                            Translate Ch.
                          </button>
                          <button
                            type="button"
                            disabled={groundingChapterNum !== null || groundingAllBusy}
                            onClick={() => void handleGroundChapter(chIdx)}
                            className="inline-flex items-center gap-1 rounded-md border border-teal-600/50 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-300 whitespace-nowrap"
                          >
                            {isGroundingThis ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3 w-3" />
                            )}
                            <span>{isGroundingThis ? 'Verifying...' : 'Verify Chapter'}</span>
                          </button>
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* Evidence & Automated Bibliography Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <BookMarked className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Evidence &amp; Bibliography
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {activeBookEvidenceStats.groundedChapters}/{activeBookEvidenceStats.totalChapters} ch grounded · {activeBookEvidenceStats.verifiedSearchSources} search-verified · {activeBookBibliography.length} refs
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Citation style"
                    value={activeCitationStyle}
                    onChange={(e) =>
                      handleChangeCitationStyle(e.target.value as CitationFormatStyle)
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {CITATION_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={groundingAllBusy || groundingChapterNum !== null}
                    onClick={() => void handleGroundAllChapters()}
                    className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                  >
                    {groundingAllBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" />
                    )}
                    <span>
                      {groundingAllBusy
                        ? `Verifying Ch. ${groundingChapterNum ?? ''}...`
                        : 'Verify All Chapters'}
                    </span>
                  </button>
                  {activeBookBibliography.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCopyBibliography()}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{bibCopied ? 'Copied' : 'Copy Refs'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBibTeX}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                      >
                        <Download className="h-3 w-3" />
                        <span>.bib</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              {groundingStatusMsg && (
                <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-200">
                  {groundingStatusMsg}
                </div>
              )}

              {readingViewMode === 'scroll' ? (
                <article className="rounded-xl border border-slate-200 bg-white px-8 py-10 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:px-12 sm:py-12 space-y-10">
                  {/* Cover & Title Front Matter */}
                  <header className="space-y-6 border-b border-slate-100 pb-8 dark:border-slate-800">
                    {coverDraft.dataUrl && (
                      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
                        <img
                          src={coverDraft.dataUrl}
                          alt={`Cover artwork for ${activeBook.title}`}
                          referrerPolicy="no-referrer"
                          className="w-44 shrink-0 rounded-md shadow-md"
                        />
                        <div className="space-y-2.5">
                          <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                            {COVER_STYLES[coverDraft.style].name} · {getLanguageDisplayLabel(activeBook.language)}
                          </div>
                          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                            {activeBook.title}
                          </h2>
                          {activeBook.subtitle && (
                            <p className="text-base font-medium text-slate-600 dark:text-slate-400">
                              {activeBook.subtitle}
                            </p>
                          )}
                          {activeBook.synopsis && (
                            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                              {activeBook.synopsis}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                    {!coverDraft.dataUrl && (
                      <div className="space-y-2">
                        <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                          {activeBook.title}
                        </h2>
                        {activeBook.subtitle && (
                          <p className="text-base font-medium text-slate-600 dark:text-slate-400">
                            {activeBook.subtitle}
                          </p>
                        )}
                        {activeBook.synopsis && (
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                            {activeBook.synopsis}
                          </p>
                        )}
                      </div>
                    )}
                  </header>

                  {/* Continuous Chapters */}
                  <div className="space-y-14">
                    {activeBook.chapters.map((ch, chIdx) => {
                      const isBusy = transformBusyIdx === chIdx;
                      const bookLang: SupportedLanguage =
                        activeBook.language === 'trilingual' ? 'om' : activeBook.language;
                      return (
                        <section
                          key={`${ch.chapterNumber}-${chIdx}`}
                          ref={(el) => {
                            chapterScrollRefs.current[ch.chapterNumber] = el;
                          }}
                          className="space-y-5 border-b border-slate-100 pb-10 last:border-b-0 last:pb-0 dark:border-slate-800 scroll-mt-6"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              {(ch.settingCue || ch.narrativeArcBeat) && (
                                <div className="text-xs italic text-teal-700 dark:text-teal-400">
                                  {[ch.settingCue, ch.narrativeArcBeat].filter(Boolean).join(' · ')}
                                </div>
                              )}
                              <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                                Chapter {ch.chapterNumber}: {ch.chapterTitle}
                              </h3>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={transformBusyIdx !== null || autoEditBusy}
                                onClick={() => void handleTransformChapter(chIdx, 'auto-edit', bookLang)}
                                className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 whitespace-nowrap"
                              >
                                {isBusy ? 'Working...' : 'Auto-Edit'}
                              </button>
                              <button
                                type="button"
                                disabled={transformBusyIdx !== null || autoEditBusy}
                                onClick={() => void handleTransformChapter(chIdx, 'polish', bookLang)}
                                className="rounded-md border border-teal-600/40 bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap"
                              >
                                {isBusy ? 'Working...' : 'Literary Polish'}
                              </button>
                              <button
                                type="button"
                                disabled={transformBusyIdx !== null}
                                onClick={() => void handleTransformChapter(chIdx, 'expand', bookLang)}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                              >
                                Expand (~1.7x)
                              </button>
                              <button
                                type="button"
                                disabled={transformBusyIdx !== null}
                                onClick={() => void handleTransformChapter(chIdx, 'dialogue', bookLang)}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                              >
                                Dialogue
                              </button>
                              <button
                                type="button"
                                disabled={transformBusyIdx !== null}
                                onClick={() =>
                                  void handleTransformChapter(chIdx, 'translate', chapterTargetLang)
                                }
                                className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 whitespace-nowrap"
                              >
                                Translate → {chapterTargetLang.toUpperCase()}
                              </button>
                              <button
                                type="button"
                                disabled={groundingChapterNum !== null || groundingAllBusy}
                                onClick={() => void handleGroundChapter(chIdx)}
                                className="inline-flex items-center gap-1 rounded-md border border-teal-600/50 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-300 whitespace-nowrap"
                              >
                                {groundingChapterNum === ch.chapterNumber ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <ShieldCheck className="h-3 w-3" />
                                )}
                                <span>
                                  {groundingChapterNum === ch.chapterNumber
                                    ? 'Verifying...'
                                    : ch.evidencePack
                                      ? 'Re-verify'
                                      : 'Verify Chapter'}
                                </span>
                              </button>
                            </div>
                          </div>

                          {ch.epigraph?.quote && (
                            <blockquote className="my-4 border-y border-slate-100 py-3 px-4 italic text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
                              <p>“{ch.epigraph.quote}”</p>
                              {ch.epigraph.attribution && (
                                <footer className="mt-1 text-xs not-italic text-slate-500 dark:text-slate-400">
                                  — {ch.epigraph.attribution}
                                </footer>
                              )}
                            </blockquote>
                          )}

                          <div className="space-y-4">
                            {ch.sections.map((sec, sIdx) => (
                              <div key={sIdx} className="space-y-3">
                                {sec.heading && (
                                  <h4 className="pt-2 font-display text-base font-semibold text-teal-700 dark:text-teal-400">
                                    {sec.heading}
                                  </h4>
                                )}
                                {sec.paragraphs.map((para, pIdx) => (
                                  <p
                                    key={pIdx}
                                    className="text-[15px] leading-[1.8] text-slate-800 dark:text-slate-200"
                                  >
                                    {para}
                                  </p>
                                ))}
                              </div>
                            ))}
                          </div>

                          {Array.isArray(ch.disciplineInsights) &&
                            ch.disciplineInsights.length > 0 && (
                              <div className="mt-6 space-y-3 rounded-xl border border-teal-200/80 bg-teal-50/35 p-4 dark:border-teal-900/50 dark:bg-teal-950/20">
                                <div className="flex items-center justify-between gap-2">
                                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-900 dark:text-teal-300">
                                    <Brain className="h-3.5 w-3.5" />
                                    <span>5-Discipline Synthesis Matrix</span>
                                  </h4>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {ch.disciplineInsights.length} Analytical Lenses
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  {ch.disciplineInsights.map((ins, iIdx) => (
                                    <div
                                      key={iIdx}
                                      className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                                          {ins.discipline}
                                        </span>
                                        {ins.keyThinkerOrTheory && (
                                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                            {ins.keyThinkerOrTheory}
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                        {ins.conceptName}
                                      </div>
                                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                                        {ins.explanation}
                                      </p>
                                      {ins.practicalApplication && (
                                        <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-teal-900 dark:border-slate-800 dark:text-teal-200">
                                          <strong className="font-semibold">Practice: </strong>
                                          {ins.practicalApplication}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                          {ch.caseStudy?.scenario && (
                            <aside className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                                Exemplary Case Study · {ch.caseStudy.title}
                              </div>
                              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                                {ch.caseStudy.scenario}
                              </p>
                              {ch.caseStudy.interdisciplinaryAnalysis && (
                                <p className="border-t border-slate-200/80 pt-2 text-xs leading-relaxed text-slate-800 dark:border-slate-700/80 dark:text-slate-200">
                                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                                    Multi-Lens Analysis:{' '}
                                  </strong>
                                  {ch.caseStudy.interdisciplinaryAnalysis}
                                </p>
                              )}
                            </aside>
                          )}

                          {ch.actionProtocol &&
                            ((ch.actionProtocol.steps && ch.actionProtocol.steps.length > 0) ||
                              ch.actionProtocol.socraticQuestion) && (
                              <aside className="mt-5 rounded-xl border border-amber-200/80 bg-amber-50/45 p-4 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-2.5">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                                  Applied Mastery Protocol · {ch.actionProtocol.pillarTitle}
                                </div>
                                {ch.actionProtocol.steps && ch.actionProtocol.steps.length > 0 && (
                                  <ol className="list-decimal pl-5 space-y-1 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                                    {ch.actionProtocol.steps.map((step, stIdx) => (
                                      <li key={stIdx}>{step}</li>
                                    ))}
                                  </ol>
                                )}
                                {ch.actionProtocol.socraticQuestion && (
                                  <div className="border-t border-amber-200/80 pt-2 text-xs italic leading-relaxed text-amber-950 dark:border-amber-900/50 dark:text-amber-200">
                                    <strong className="not-italic font-semibold">
                                      Socratic Inquiry:{' '}
                                    </strong>
                                    {ch.actionProtocol.socraticQuestion}
                                  </div>
                                )}
                              </aside>
                            )}

                          {Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0 && (
                            <aside className="mt-6 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                              <div className="mb-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
                                Literary &amp; Scholarly Notes
                              </div>
                              <dl className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                                {ch.culturalNotes.map((note, nIdx) => (
                                  <div key={nIdx} className="leading-relaxed">
                                    <dt className="inline font-semibold text-slate-900 dark:text-slate-100">
                                      {note.term}:{' '}
                                    </dt>
                                    <dd className="inline">{note.meaning}</dd>
                                  </div>
                                ))}
                              </dl>
                            </aside>
                          )}

                          {ch.evidencePack && (
                            <aside className="mt-6 space-y-3 rounded-xl border border-teal-200/80 bg-slate-50/80 p-4 dark:border-teal-900/50 dark:bg-slate-800/45">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-900 dark:text-teal-300">
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>Evidence Review &amp; Counter-Arguments</span>
                                </h4>
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {(() => {
                                    const vc = (ch.evidencePack.sources ?? []).filter(
                                      (s) => s.verifiedBySearch
                                    ).length;
                                    return `${vc} search-verified source${vc === 1 ? '' : 's'}`;
                                  })()}
                                </span>
                              </div>

                              {Array.isArray(ch.evidencePack.claims) &&
                                ch.evidencePack.claims.length > 0 && (
                                  <div className="space-y-2">
                                    {ch.evidencePack.claims.map((cl, clIdx) => (
                                      <div
                                        key={clIdx}
                                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                                      >
                                        <div className="flex flex-wrap items-baseline gap-2">
                                          <span
                                            className={`font-mono text-[10px] font-bold uppercase ${
                                              cl.status === 'supported'
                                                ? 'text-teal-700 dark:text-teal-400'
                                                : cl.status === 'contested'
                                                  ? 'text-amber-700 dark:text-amber-400'
                                                  : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                          >
                                            [{cl.status}]
                                          </span>
                                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                                            {cl.claim}
                                          </span>
                                        </div>
                                        <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                                          {cl.evidenceSummary}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                )}

                              {Array.isArray(ch.evidencePack.counterArguments) &&
                                ch.evidencePack.counterArguments.length > 0 && (
                                  <div className="text-xs text-slate-700 dark:text-slate-300">
                                    <div className="mb-1 font-semibold text-amber-900 dark:text-amber-300">
                                      Counter-Arguments &amp; Competing Perspectives
                                    </div>
                                    <ul className="list-disc space-y-1 pl-5 leading-relaxed">
                                      {ch.evidencePack.counterArguments.map((ca, i) => (
                                        <li key={i}>{ca}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                              {Array.isArray(ch.evidencePack.limitations) &&
                                ch.evidencePack.limitations.length > 0 && (
                                  <div className="text-xs text-slate-700 dark:text-slate-300">
                                    <div className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                                      Scope &amp; Limitations
                                    </div>
                                    <ul className="list-disc space-y-1 pl-5 leading-relaxed">
                                      {ch.evidencePack.limitations.map((lim, i) => (
                                        <li key={i}>{lim}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                              {Array.isArray(ch.evidencePack.sources) &&
                                ch.evidencePack.sources.length > 0 && (
                                  <div className="border-t border-slate-200 pt-2.5 text-xs dark:border-slate-700">
                                    <div className="mb-1.5 font-semibold text-slate-900 dark:text-slate-100">
                                      Chapter Sources
                                    </div>
                                    <ol className="list-decimal space-y-1.5 pl-5 text-slate-700 dark:text-slate-300">
                                      {ch.evidencePack.sources.map((src, sIdx) => {
                                        const safeUrl = sanitizeSafeHttpUrl(src.url);
                                        return (
                                          <li key={src.id || sIdx} className="leading-relaxed">
                                            <span
                                              className={`mr-1.5 font-mono text-[10px] font-bold uppercase ${
                                                src.verifiedBySearch
                                                  ? 'text-teal-700 dark:text-teal-400'
                                                  : 'text-slate-500 dark:text-slate-400'
                                              }`}
                                            >
                                              {src.verifiedBySearch ? '[Verified]' : '[Ref]'}
                                            </span>
                                            <span>
                                              {formatCitation(src, activeCitationStyle, sIdx + 1)}
                                            </span>
                                            {safeUrl && (
                                              <a
                                                href={safeUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="ml-1.5 inline-flex items-center gap-0.5 text-teal-700 underline hover:text-teal-900 dark:text-teal-400 dark:hover:text-teal-200"
                                              >
                                                <span>Open</span>
                                                <ExternalLink className="h-3 w-3" />
                                              </a>
                                            )}
                                          </li>
                                        );
                                      })}
                                    </ol>
                                  </div>
                                )}
                            </aside>
                          )}
                        </section>
                      );
                    })}
                  </div>

                  {/* Automated Deduplicated Book Bibliography */}
                  {activeBookBibliography.length > 0 && (
                    <section className="space-y-4 border-t border-slate-200 pt-8 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                            References &amp; Bibliography
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {CITATION_STYLE_OPTIONS.find((s) => s.id === activeCitationStyle)
                              ?.label ?? 'APA 7th'}{' '}
                            · {activeBookBibliography.length} unique source(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyBibliography()}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>{bibCopied ? 'Copied' : 'Copy Bibliography'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadBibTeX}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Export .bib</span>
                          </button>
                        </div>
                      </div>
                      <ol className="list-decimal space-y-2.5 pl-6 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {activeBookBibliography.map((src, idx) => {
                          const safeUrl = sanitizeSafeHttpUrl(src.url);
                          return (
                            <li key={src.id || idx}>
                              <span
                                className={`mr-1.5 font-mono text-[10px] font-bold uppercase ${
                                  src.verifiedBySearch
                                    ? 'text-teal-700 dark:text-teal-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {src.verifiedBySearch ? '[Search-Verified]' : '[Scholarly Ref]'}
                              </span>
                              <span>
                                {formatCitation(src, activeCitationStyle, idx + 1)}
                              </span>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-1.5 inline-flex items-center gap-0.5 text-teal-700 underline hover:text-teal-900 dark:text-teal-400 dark:hover:text-teal-200 break-all"
                                >
                                  <span>{src.publisherOrVenue || 'Source Link'}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  )}
                </article>
              ) : (
                currentPage && (
                  <article className="min-h-[620px] rounded-xl border border-slate-200 bg-white px-8 py-10 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:px-12 sm:py-12">
                    {currentPage.kind !== 'cover' && (
                      <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-3 text-xs text-slate-400 dark:border-slate-800">
                        <span className="truncate max-w-[70%]">{activeBook.title}</span>
                        <span className="font-mono tabular-nums">
                          {currentPage.chapterTitle || 'Contents'}
                        </span>
                      </div>
                    )}

                    {/* Display generated cover artwork thumbnail on Page 1 alongside synopsis */}
                    {currentPage.kind === 'cover' && coverDraft.dataUrl && (
                      <div className="mb-8 flex flex-col items-center gap-6 border-b border-slate-100 pb-8 dark:border-slate-800 sm:flex-row sm:items-start">
                        <img
                          src={coverDraft.dataUrl}
                          alt={`Cover artwork for ${activeBook.title}`}
                          referrerPolicy="no-referrer"
                          className="w-44 shrink-0 rounded-md shadow-md"
                        />
                        <div className="space-y-2">
                          <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                            Generated Cover Edition · {COVER_STYLES[coverDraft.style].name}
                          </div>
                          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            This cover artwork is embedded on Page 1 of your Word (.docx) and PDF (.pdf) exports. Open Book Cover Designer above to change style, motif, or author name.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="space-y-4">
                      {currentPage.blocks.map((block, bIdx) => {
                        if (block.type === 'title') {
                          return (
                            <h2
                              key={bIdx}
                              className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
                            >
                              {block.text}
                            </h2>
                          );
                        }
                        if (block.type === 'subtitle') {
                          return (
                            <p
                              key={bIdx}
                              className="text-lg font-medium text-slate-600 dark:text-slate-400"
                            >
                              {block.text}
                            </p>
                          );
                        }
                        if (block.type === 'chapter-heading') {
                          return (
                            <h3
                              key={bIdx}
                              className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100"
                            >
                              {block.text}
                            </h3>
                          );
                        }
                        if (block.type === 'setting-cue') {
                          return (
                            <p
                              key={bIdx}
                              className="text-xs italic text-teal-700 dark:text-teal-400"
                            >
                              {block.meta ? `${block.text} · ${block.meta}` : block.text}
                            </p>
                          );
                        }
                        if (block.type === 'epigraph') {
                          return (
                            <blockquote
                              key={bIdx}
                              className="my-3 border-y border-slate-100 py-3 px-4 italic text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400"
                            >
                              <p>“{block.text}”</p>
                              {block.meta && (
                                <footer className="mt-1 text-xs not-italic text-slate-500 dark:text-slate-400">
                                  — {block.meta}
                                </footer>
                              )}
                            </blockquote>
                          );
                        }
                        if (block.type === 'discipline-insight') {
                          return (
                            <div
                              key={bIdx}
                              className="rounded-lg border border-teal-200/80 bg-teal-50/40 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-teal-900/50 dark:bg-teal-950/20 dark:text-slate-200"
                            >
                              {block.meta && (
                                <div className="mb-1 text-[11px] font-bold text-teal-800 dark:text-teal-300">
                                  {block.meta}
                                </div>
                              )}
                              <p>{block.text}</p>
                            </div>
                          );
                        }
                        if (block.type === 'case-study') {
                          return (
                            <div
                              key={bIdx}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300 whitespace-pre-line"
                            >
                              {block.meta && (
                                <div className="mb-1 text-[11px] font-bold text-slate-900 dark:text-slate-100">
                                  {block.meta}
                                </div>
                              )}
                              <p>{block.text}</p>
                            </div>
                          );
                        }
                        if (block.type === 'action-protocol') {
                          return (
                            <div
                              key={bIdx}
                              className="rounded-lg border border-amber-200/80 bg-amber-50/45 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-slate-200 whitespace-pre-line"
                            >
                              {block.meta && (
                                <div className="mb-1 text-[11px] font-bold text-amber-900 dark:text-amber-300">
                                  {block.meta}
                                </div>
                              )}
                              <p>{block.text}</p>
                            </div>
                          );
                        }
                        if (block.type === 'cultural-note') {
                          return (
                            <p
                              key={bIdx}
                              className="rounded-md bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/50 dark:text-slate-300"
                            >
                              {block.meta && (
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {block.meta}:{' '}
                                </strong>
                              )}
                              {block.text}
                            </p>
                          );
                        }
                        if (block.type === 'evidence-pack') {
                          return (
                            <div
                              key={bIdx}
                              className="rounded-lg border border-teal-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-teal-900/50 dark:bg-slate-800/45 dark:text-slate-300 whitespace-pre-line"
                            >
                              {block.meta && (
                                <div className="mb-1 text-[11px] font-bold text-teal-800 dark:text-teal-300">
                                  {block.meta}
                                </div>
                              )}
                              <p>{block.text}</p>
                            </div>
                          );
                        }
                        if (block.type === 'bibliography-entry') {
                          const safeUrl = sanitizeSafeHttpUrl(block.url);
                          return (
                            <div
                              key={bIdx}
                              className="border-b border-slate-100 py-1.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300"
                            >
                              {block.meta && (
                                <span
                                  className={`mr-1.5 font-mono text-[10px] font-bold uppercase ${
                                    block.verified
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {block.meta}
                                </span>
                              )}
                              <span>{block.text}</span>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-1.5 inline-flex items-center gap-0.5 text-teal-700 underline dark:text-teal-400"
                                >
                                  <span>Source</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          );
                        }
                        if (block.type === 'section-heading') {
                          return (
                            <h4
                              key={bIdx}
                              className="pt-3 font-display text-base font-semibold text-teal-700 dark:text-teal-400"
                            >
                              {block.text}
                            </h4>
                          );
                        }
                        if (block.type === 'toc-item') {
                          return (
                            <div
                              key={bIdx}
                              className="flex items-baseline justify-between border-b border-slate-100 py-1.5 text-sm text-slate-800 dark:border-slate-800 dark:text-slate-200"
                            >
                              <span>{block.text}</span>
                              {block.meta && (
                                <span className="font-mono text-xs text-slate-400 tabular-nums">
                                  {block.meta}
                                </span>
                              )}
                            </div>
                          );
                        }
                        return (
                          <p
                            key={bIdx}
                            className="text-[15px] leading-[1.75] text-slate-800 dark:text-slate-200"
                          >
                            {block.text}
                          </p>
                        );
                      })}
                    </div>

                    <div className="mt-10 pt-4 border-t border-slate-100 text-center font-mono text-xs text-slate-400 dark:border-slate-800 tabular-nums">
                      Page {currentPage.pageNumber} of {pages.length}
                    </div>
                  </article>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hidden Print-Only Full Multi-Page Output for Browser Native Print-to-PDF */}
      {activeBook && (
        <div
          className="hidden print-only-book"
          style={{
            fontSize: `${printConfig.fontSizePt}pt`,
            lineHeight: String(printConfig.lineHeight),
          }}
        >
          {printConfig.includeCoverPage && coverDraft.dataUrl && (
            <div className="print-page-break flex justify-center py-8">
              <img
                src={coverDraft.dataUrl}
                alt={`Print cover for ${activeBook.title}`}
                className="max-h-[940px] w-auto"
              />
            </div>
          )}

          {printConfig.includeCopyrightPage && (
            <div className="print-page-break flex min-h-[245mm] flex-col justify-end py-8 text-xs text-slate-700 space-y-2">
              <p className="font-semibold text-slate-900">{activeBook.title}</p>
              {activeBook.subtitle && <p>{activeBook.subtitle}</p>}
              <p>
                By {activeBook.cover?.authorName || coverDraft.authorName || 'Independent Author'}
              </p>
              <p className="pt-2">
                {printConfig.publisherImprint || 'Qubee & Fidel Press'} · Copyright ©{' '}
                {new Date().getFullYear()}
              </p>
              {printConfig.editionNotice && <p>{printConfig.editionNotice}</p>}
              {printConfig.isbnOrCatalog && <p>{printConfig.isbnOrCatalog}</p>}
              <p className="pt-2 text-slate-500">
                Formatted for A4 Book Printing · Inside Gutter {printConfig.bindingGutterMm}mm · Outer Margin {printConfig.outerMarginMm}mm
              </p>
            </div>
          )}

          {pages.map((p, pageIdx) => (
            <div key={`${p.pageNumber}-${pageIdx}`} className="print-page-break py-4">
              {printConfig.includeRunningHeaders && p.pageNumber > 1 && (
                <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-1.5 text-[9pt] text-slate-500">
                  <span>{activeBook.title}</span>
                  <span>
                    {p.chapterNumber ? `Chapter ${p.chapterNumber}` : activeBook.genre}
                  </span>
                </div>
              )}
              <div className="space-y-4">
                {p.blocks.map((block, idx) => {
                  if (block.type === 'title') {
                    return (
                      <h1 key={idx} className="text-3xl font-bold">
                        {block.text}
                      </h1>
                    );
                  }
                  if (block.type === 'subtitle') {
                    return (
                      <p key={idx} className="text-lg text-slate-600">
                        {block.text}
                      </p>
                    );
                  }
                  if (block.type === 'chapter-heading') {
                    return (
                      <h2 key={idx} className="text-2xl font-bold">
                        {block.text}
                      </h2>
                    );
                  }
                  if (block.type === 'setting-cue') {
                    return (
                      <p key={idx} className="text-xs italic text-teal-800">
                        {block.meta ? `${block.text} · ${block.meta}` : block.text}
                      </p>
                    );
                  }
                  if (block.type === 'epigraph') {
                    return (
                      <blockquote key={idx} className="my-2 px-4 italic text-sm text-slate-700">
                        “{block.text}”{block.meta ? ` — ${block.meta}` : ''}
                      </blockquote>
                    );
                  }
                  if (
                    block.type === 'discipline-insight' ||
                    block.type === 'case-study' ||
                    block.type === 'action-protocol'
                  ) {
                    return (
                      <div
                        key={idx}
                        className="my-2 border-l-2 border-slate-400 pl-3 text-xs leading-relaxed text-slate-800 whitespace-pre-line"
                      >
                        {block.meta ? (
                          <p className="font-semibold text-slate-900">{block.meta}</p>
                        ) : null}
                        <p>{block.text}</p>
                      </div>
                    );
                  }
                  if (block.type === 'cultural-note') {
                    return (
                      <p key={idx} className="text-xs text-slate-700">
                        {block.meta ? <strong>{block.meta}: </strong> : null}
                        {block.text}
                      </p>
                    );
                  }
                  if (block.type === 'evidence-pack') {
                    return (
                      <div
                        key={idx}
                        className="my-2 border-l-2 border-teal-700 pl-3 text-xs leading-relaxed text-slate-800 whitespace-pre-line"
                      >
                        {block.meta ? (
                          <p className="font-semibold text-teal-900">{block.meta}</p>
                        ) : null}
                        <p>{block.text}</p>
                      </div>
                    );
                  }
                  if (block.type === 'bibliography-entry') {
                    return (
                      <p key={idx} className="text-[10pt] leading-relaxed text-slate-800">
                        {block.meta ? <strong>{block.meta} </strong> : null}
                        {block.text}
                      </p>
                    );
                  }
                  if (block.type === 'section-heading') {
                    return (
                      <h3 key={idx} className="text-lg font-semibold text-teal-800">
                        {block.text}
                      </h3>
                    );
                  }
                  return (
                    <p key={idx} className="leading-relaxed">
                      {block.text}
                    </p>
                  );
                })}
              </div>
              <div className="mt-8 text-center text-xs text-slate-500">
                Page {p.pageNumber} of {pages.length}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
