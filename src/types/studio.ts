export type SupportedLanguage = 'om' | 'am' | 'ti' | 'sid' | 'wal' | 'aa' | 'en';
export type LanguageFilter = SupportedLanguage | 'auto';
export type BookLanguageOption = SupportedLanguage | 'trilingual';

export type CharacterGender = 'male' | 'female' | 'neutral';
export type CharacterAgeGroup = 'child' | 'young' | 'adult' | 'elder';

export interface CharacterVoiceProfile {
  id: string;
  name: string;
  gender: CharacterGender;
  ageGroup: CharacterAgeGroup;
  role?: string;
  voiceName: GeminiVoiceName;
  voiceStyle?: string;
}

export interface SegmentItem {
  id: string;
  index: number;
  heading?: string;
  text: string;
  language: SupportedLanguage;
  confidence: number;
  phoneticText: string;
  wordCount: number;
  estimatedDurationSec: number;
  speakerName?: string;
  speakerGender?: CharacterGender;
  speakerAgeGroup?: CharacterAgeGroup;
}

export interface DocumentProject {
  id: string;
  title: string;
  sourceFileName: string;
  sourceFileSize: number;
  sourceFormat: 'docx' | 'doc' | 'pdf' | 'rtf' | 'txt' | 'md' | 'manual' | 'ai-book';
  createdAt: string;
  updatedAt: string;
  primaryLanguage: SupportedLanguage;
  segments: SegmentItem[];
  characterCast?: CharacterVoiceProfile[];
}

export type VideoThemeId =
  | 'studio-light'
  | 'obsidian-slate'
  | 'parchment-editorial'
  | 'broadcast-emerald'
  | 'ethiopian-highlands';

export type VideoResolutionId = '1280x720' | '1920x1080' | '1080x1920' | '3840x2160';

export type AudioEngineMode =
  | 'afaan-oromoo-native'
  | 'gemini-tts'
  | 'offline-formant'
  | 'local-tts-server';

export type DataUsageMode = 'low' | 'standard' | 'unlimited';

export type GeminiVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type OromoTonePresetId =
  | 'native-storyteller'
  | 'native-broadcast'
  | 'native-poetic'
  | 'native-elder';

export type FixedSizePresetId = 'compact' | 'standard' | 'studio' | 'longform' | 'custom';
export type FixedSizeMode = 'exact-lock' | 'max-cap';

export interface ChapterFixedSizeConfig {
  enabled: boolean;
  preset: FixedSizePresetId;
  mode: FixedSizeMode;
  audioTargetMb: number;
  videoTargetMb: number;
}

export interface ExportSettings {
  audioMode: AudioEngineMode;
  geminiVoiceName: GeminiVoiceName;
  geminiNarrationStyle: string;
  oromoTonePreset?: OromoTonePresetId;
  localServerUrl: string;
  speechRate: number;
  speechPitch: number;
  pauseBetweenSegmentsMs: number;
  videoTheme: VideoThemeId;
  videoResolution: VideoResolutionId;
  showPhoneticsOnVideo: boolean;
  showWaveform: boolean;
  includeTitleCard: boolean;
  enableCharacterVoices?: boolean;
  lowDataMode?: boolean;
  dataUsageMode?: DataUsageMode;
  enableAmbientBed?: boolean;
  fastWebCodecs?: boolean;
  chapterFixedSize?: ChapterFixedSizeConfig;
}

export interface GeneratedMediaArtifact {
  id: string;
  kind: 'audio' | 'video';
  fileName: string;
  mimeType: string;
  blobUrl: string;
  sizeBytes: number;
  durationSec: number;
  createdAt: string;
}

export interface VoiceAvailability {
  om: SpeechSynthesisVoice[];
  am: SpeechSynthesisVoice[];
  ti: SpeechSynthesisVoice[];
  sid: SpeechSynthesisVoice[];
  wal: SpeechSynthesisVoice[];
  aa: SpeechSynthesisVoice[];
  en: SpeechSynthesisVoice[];
  all: SpeechSynthesisVoice[];
}

export interface LexiconEntry {
  id: string;
  term: string;
  phonetic: string;
  language: SupportedLanguage;
  notes?: string;
}

export interface PublicShareBlock {
  heading?: string;
  text: string;
}

export interface PublicShareRecord {
  id: string;
  ownerId: string;
  authorName: string;
  kind: 'book' | 'project';
  title: string;
  subtitle: string;
  summary: string;
  language: BookLanguageOption;
  genre: string;
  isPublic: boolean;
  contentBlocks: PublicShareBlock[];
  createdAtIso?: string;
  updatedAtIso?: string;
}

export type AiGeneratorProvider = 'gemini-free' | 'local-ollama';
export type GeminiTextModelId = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
export type GeminiQuotaMode = 'max-daily' | 'balanced';

export interface GeminiQuotaModelStatus {
  model: string;
  requestsToday: number;
  dailyLimit: number;
  limitSource: 'observed' | 'estimated';
  remainingToday: number;
  status: 'ready' | 'cooldown';
  cooldownReason?: 'rate-limit' | 'daily-quota';
  cooldownRemainingSec: number;
  resumeAtIso: string | null;
}

export interface GeminiQuotaStatus {
  hasGeminiKey: boolean;
  dateUtc: string;
  ptDateKey?: string;
  nextDailyResetIso?: string;
  dailyResetRemainingSec?: number;
  failoversToday: number;
  cacheHitsToday: number;
  quotaErrorsToday: number;
  models: GeminiQuotaModelStatus[];
}

export type BookCoverStyleId =
  | 'heritage-emerald'
  | 'modern-minimal'
  | 'cinematic-dusk'
  | 'clothbound-ivory'
  | 'ethiopian-heritage';

export type BookCoverMotifId =
  | 'highlands'
  | 'acoustic-waves'
  | 'sunburst'
  | 'geometric-lattice'
  | 'ethiopian-tibeb'
  | 'clean-typo';

export interface BookCoverConfig {
  style: BookCoverStyleId;
  motif: BookCoverMotifId;
  authorName: string;
  dataUrl?: string;
}

export type FictionFormatStyle =
  | 'novel-acts'
  | 'griot-oral-epic'
  | 'audio-drama-screenplay'
  | 'epistolary-chronicle'
  | 'parallel-bilingual'
  | 'exemplary-treatise';

export type LiteraryRegister =
  | 'classical-literary'
  | 'poetic-symbolic'
  | 'modern-contemporary'
  | 'folklore-proverbial'
  | 'scholarly-synthesis';

export type LiteraryDepth = 'standard' | 'sophisticated';

export type PersonalDevDiscipline =
  | 'psychology'
  | 'critical-thinking'
  | 'sociology'
  | 'philosophy'
  | 'economics';

export interface DisciplineInsightCard {
  discipline: PersonalDevDiscipline | string;
  conceptName: string;
  keyThinkerOrTheory?: string;
  explanation: string;
  practicalApplication: string;
}

export interface ExemplarCaseStudy {
  title: string;
  scenario: string;
  interdisciplinaryAnalysis: string;
}

export interface ActionableProtocol {
  pillarTitle: string;
  steps: string[];
  socraticQuestion: string;
}

export interface ChapterEpigraph {
  quote: string;
  attribution?: string;
}

export interface CulturalGlossaryNote {
  term: string;
  meaning: string;
}

export interface BookOutlineChapter {
  chapterNumber: number;
  chapterTitle: string;
  summary: string;
  narrativeArcBeat?: string;
  settingCue?: string;
  epigraphPrompt?: string;
  targetPagesForChapter: number;
  sections: string[];
}

export interface BookOutline {
  bookTitle: string;
  subtitle: string;
  synopsis: string;
  characterCast?: CharacterVoiceProfile[];
  chapters: BookOutlineChapter[];
}

export interface GeneratedSection {
  heading: string;
  paragraphs: string[];
}

export type CitationFormatStyle = 'apa' | 'mla' | 'chicago' | 'harvard' | 'ieee';

export type EvidenceSourceType =
  | 'peer-reviewed'
  | 'book'
  | 'report'
  | 'web'
  | 'primary-source';

export interface EvidenceSource {
  id: string;
  title: string;
  authors?: string;
  year?: string;
  publisherOrVenue?: string;
  url?: string;
  sourceType: EvidenceSourceType;
  verifiedBySearch: boolean;
  snippet?: string;
  chapterNumber?: number;
  citedInChapters?: number[];
  confidence?: 'high' | 'moderate' | 'needs-review';
}

export interface EvidenceClaimCheck {
  claim: string;
  status: 'supported' | 'contested' | 'conceptual';
  evidenceSummary: string;
  sourceIds?: string[];
}

export interface ChapterEvidencePack {
  claims: EvidenceClaimCheck[];
  counterArguments: string[];
  limitations: string[];
  sources: EvidenceSource[];
  groundedAtIso?: string;
  searchGrounded: boolean;
}

export interface GeneratedChapter {
  chapterNumber: number;
  chapterTitle: string;
  targetPagesForChapter: number;
  narrativeArcBeat?: string;
  settingCue?: string;
  epigraph?: ChapterEpigraph;
  sections: GeneratedSection[];
  disciplineInsights?: DisciplineInsightCard[];
  caseStudy?: ExemplarCaseStudy;
  actionProtocol?: ActionableProtocol;
  culturalNotes?: CulturalGlossaryNote[];
  evidencePack?: ChapterEvidencePack;
  continuitySummary: string;
}

export type DailyBookTrack =
  | 'alternating'
  | 'personal-dev'
  | 'oromo-love'
  | 'oromo-classical'
  | 'multilingual-treatise';

export interface DailyAvoidBookSummary {
  title: string;
  genre?: string;
  formatStyle?: string;
  themesOrMotifs?: string;
  synopsis?: string;
  dateKey?: string;
}

export interface DailyAutoBookHistoryEntry {
  dateKey: string;
  bookId: string;
  title: string;
  track: DailyBookTrack;
  language: BookLanguageOption;
  formatStyle?: string;
  setting?: string;
  synopsis?: string;
  seedId?: string;
  createdAtIso: string;
}

export interface DailyAutoScheduleConfig {
  configVersion?: number;
  enabled: boolean;
  track: DailyBookTrack;
  languagePreference: 'auto' | BookLanguageOption;
  targetPages: number;
  preferredModel: GeminiTextModelId;
  quotaMode: GeminiQuotaMode;
  autoPublishToCloud?: boolean;
  lastRunDateKey?: string;
  lastBookId?: string;
  lastBookTitle?: string;
  lastGeneratedAtIso?: string;
  lastError?: string | null;
  history: DailyAutoBookHistoryEntry[];
}

export interface DailyAutoBookProgress {
  completedChapters: number;
  totalChapters: number;
  estimatedPagesGenerated: number;
  targetPages: number;
}

export interface DailyBookCheckpointSummary {
  dateKey: string;
  blueprintSeedId: string;
  resolvedTrack: DailyBookTrack;
  language: BookLanguageOption;
  targetPages: number;
  title: string;
  completedCount: number;
  plannedCount: number;
  plannedPagesSoFar: number;
  volumeNumber: number;
  updatedAtIso: string;
}

export interface DailyBookCheckpointDraft {
  dateKey: string;
  blueprintSeedId: string;
  resolvedTrack: DailyBookTrack;
  language: BookLanguageOption;
  targetPages: number;
  title: string;
  subtitle: string;
  synopsis: string;
  characterCast?: CharacterVoiceProfile[];
  plannedChapters: BookOutlineChapter[];
  completedChapters: GeneratedChapter[];
  previousSummary: string;
  plannedPagesSoFar: number;
  volumeNumber: number;
  status?: 'in_progress' | 'completed';
  publishedBookId?: string;
  publishedShareId?: string;
  updatedAtIso: string;
}

export interface DailyAutoBookStatus {
  config: DailyAutoScheduleConfig;
  todayDateKey: string;
  nextResetIso: string;
  resetRemainingSec: number;
  isGeneratingToday: boolean;
  activeStatusMessage?: string | null;
  activeProgress?: DailyAutoBookProgress | null;
  activeDraftSummary?: DailyBookCheckpointSummary | null;
  todayBook: GeneratedBook | null;
}

export interface DailyCloudSyncState {
  dateKey: string;
  syncedChapters: number;
  plannedChapters: number;
  restoredFromCloud?: boolean;
  restoredChaptersCount?: number;
  publishedBookId?: string | null;
  publishedShareId?: string | null;
  isSyncing?: boolean;
  lastSyncedAtIso?: string | null;
  error?: string | null;
}

export interface GeneratedBook {
  id: string;
  promptInput: string;
  title: string;
  subtitle: string;
  synopsis: string;
  language: BookLanguageOption;
  genre: string;
  narrativePov?: string;
  tone?: string;
  formatStyle?: FictionFormatStyle;
  literaryRegister?: LiteraryRegister;
  literaryDepth?: LiteraryDepth;
  personalDevTrack?: boolean;
  disciplinesIncluded?: PersonalDevDiscipline[];
  citationStyle?: CitationFormatStyle;
  evidenceGroundingEnabled?: boolean;
  bibliography?: EvidenceSource[];
  themesOrMotifs?: string;
  targetPages: number;
  unlimitedMode?: boolean;
  provider: AiGeneratorProvider;
  chapters: GeneratedChapter[];
  characterCast?: CharacterVoiceProfile[];
  cover?: BookCoverConfig;
  dailyEditionDateKey?: string;
  dailyEditionTrack?: DailyBookTrack;
  createdAt: string;
  updatedAt: string;
}

export type OromoRecommendFocus = 'love-golden' | 'all-classical';

export interface OromoClassicalTitleRecommendation {
  id: string;
  titleOromo: string;
  subtitleEnglish: string;
  premiseOromo: string;
  literaryYieldNote: string;
  proverbAnchor: string;
  themes: string;
  charactersOrSetting: string;
  genre: string;
  formatStyle: FictionFormatStyle;
  literaryRegister: LiteraryRegister;
  narrativePov: string;
  tone: string;
  suggestedPages: number;
  isLoveBased?: boolean;
  source: 'curated-canon' | 'ai-generated';
}

export type BookPrintLayoutMode =
  | 'a4-portrait-book'
  | 'a4-booklet-2up'
  | 'a4-trim-a5'
  | 'a4-trim-6x9';

export type BookPaperStockId =
  | '80gsm-white'
  | '90gsm-cream'
  | '100gsm-matte'
  | '120gsm-heavy';

export interface BookPrintConfig {
  layoutMode: BookPrintLayoutMode;
  paperStock?: BookPaperStockId;
  mirrorMargins: boolean;
  bindingGutterMm: number;
  outerMarginMm: number;
  topBottomMarginMm: number;
  fontSizePt: number;
  lineHeight: number;
  rectoChapterStart: boolean;
  includeRunningHeaders: boolean;
  includeCropMarks: boolean;
  includeCopyrightPage: boolean;
  signaturePages: 0 | 16 | 32;
  publisherImprint: string;
  editionNotice: string;
  isbnOrCatalog: string;
  includeCoverPage: boolean;
}

export interface PaginatedBookPage {
  pageNumber: number;
  kind: 'cover' | 'toc' | 'chapter' | 'bibliography';
  chapterNumber?: number;
  chapterTitle?: string;
  blocks: Array<{
    type:
      | 'title'
      | 'subtitle'
      | 'chapter-heading'
      | 'setting-cue'
      | 'epigraph'
      | 'section-heading'
      | 'paragraph'
      | 'discipline-insight'
      | 'case-study'
      | 'action-protocol'
      | 'evidence-pack'
      | 'bibliography-entry'
      | 'cultural-note'
      | 'toc-item';
    text: string;
    meta?: string;
    url?: string;
    verified?: boolean;
  }>;
}

export interface AutoMediaWordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface AutoMediaSegmentTiming {
  segmentId: string;
  startSec: number;
  endSec: number;
  wordTimings: AutoMediaWordTiming[];
}

export interface AutoMediaEntry {
  status: 'queued' | 'audio' | 'video' | 'ready' | 'error';
  progressPct: number;
  statusLabel: string;
  languageLabel: string;
  chapterCount?: number;
  audioBlob?: Blob;
  audioUrl?: string;
  audioFileName?: string;
  audioDurationSec?: number;
  mp3Blob?: Blob;
  mp3Url?: string;
  mp3FileName?: string;
  mp3BitrateKbps?: number;
  segmentTimings?: AutoMediaSegmentTiming[];
  videoBlob?: Blob;
  videoUrl?: string;
  videoMimeType?: string;
  videoFileName?: string;
  videoDurationSec?: number;
  mp4Blob?: Blob;
  mp4Url?: string;
  mp4FileName?: string;
  mp4VideoBitrateKbps?: number;
  srtText?: string;
  fixedSizeSignature?: string;
  error?: string;
}

export type NarratorPersonaId = 'male-odaa' | 'female-birraa';

export interface NarratorVideoMeta {
  id: string;
  ownerId?: string;
  title: string;
  scriptPreview: string;
  narratorPersona: NarratorPersonaId;
  voiceName: string;
  language: SupportedLanguage;
  aspectRatio: '16:9' | '9:16';
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  durationSec: number;
  sourceBookId?: string;
  sourceBookTitle?: string;
  chapterNumber?: number;
  posterDataUrl?: string;
  srtText?: string;
  vttText?: string;
  hasLocalBlob: boolean;
  cloudSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DramaLightingMood =
  | 'golden-highlands'
  | 'amber-interior'
  | 'twilight-rain'
  | 'crimson-dusk'
  | 'midnight-mystery'
  | 'verdant-day';

export interface DramaCharacterProfile {
  name: string;
  role: string;
  gender: 'male' | 'female';
  ageGroup: 'child' | 'young' | 'adult' | 'elder';
  arcSummary: string;
  secretOrFlaw?: string;
  voiceName: GeminiVoiceName;
  currentState?: string;
  relationshipShift?: string;
}

export interface DramaEpisodePlan {
  episodeNumber: number;
  title: string;
  premise: string;
  arcTurn: string;
}

export interface SeriesBible {
  seriesTitle: string;
  tagline: string;
  logline: string;
  worldSetting: string;
  visualStyle: string;
  seasonArc: string;
  themeMotifs: string[];
  openingThreads: string[];
  characters: DramaCharacterProfile[];
  episodeRoadmap: DramaEpisodePlan[];
}

export interface DramaBeat {
  type: 'action' | 'dialogue' | 'voiceover' | 'cue';
  speaker?: string;
  parenthetical?: string;
  emotion?: string;
  text: string;
}

export interface DramaScene {
  sceneNumber: number;
  slugline: string;
  location: string;
  timeOfDay: string;
  lightingMood: DramaLightingMood;
  backdropHint: 'highlands' | 'evening';
  cameraDirection: string;
  soundAndMusicCue: string;
  actionSummary: string;
  beats: DramaBeat[];
}

export interface DramaEpisode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  logline: string;
  previouslyOn?: string;
  coldOpenHook: string;
  estimatedMinutes: number;
  scenes: DramaScene[];
  cliffhangerEnding: string;
  nextEpisodeBridge: string;
  episodeSummary: string;
  resolvedThreads: string[];
  newThreads: string[];
  updatedCharacterArcs: Array<{
    name: string;
    currentState: string;
    relationshipShift?: string;
  }>;
  videoFileName?: string;
  videoMimeType?: string;
  videoSizeBytes?: number;
  videoDurationSec?: number;
  videoPosterDataUrl?: string;
  hasLocalVideo?: boolean;
  audioFileName?: string;
  audioMimeType?: string;
  audioSizeBytes?: number;
  audioDurationSec?: number;
  hasLocalAudio?: boolean;
  createdAt: string;
}

export interface DramaSeries {
  id: string;
  ownerId?: string;
  title: string;
  premise: string;
  genre: string;
  tone: string;
  eraSetting: string;
  language: SupportedLanguage;
  currentSeason: number;
  targetEpisodesPerSeason: number;
  bible: SeriesBible;
  episodes: DramaEpisode[];
  unresolvedThreads: string[];
  resolvedThreads: string[];
  autoContinueEnabled: boolean;
  cloudSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}



