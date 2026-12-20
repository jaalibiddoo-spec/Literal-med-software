import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileText,
  FileUp,
  Film,
  Headphones,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  Maximize2,
  Music,
  Pause,
  Pin,
  Play,
  Repeat,
  Search,
  Sliders,
  Sparkles,
  Square,
  Subtitles,
  Unlock,
  Video,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AutoMediaEntry,
  ChapterFixedSizeConfig,
  CharacterAgeGroup,
  CharacterGender,
  CharacterVoiceProfile,
  DataUsageMode,
  DocumentProject,
  ExportSettings,
  FixedSizeMode,
  FixedSizePresetId,
  GeminiVoiceName,
  GeneratedBook,
  GeneratedMediaArtifact,
  OromoTonePresetId,
  SegmentItem,
  SupportedLanguage,
  VoiceAvailability,
} from '../types/studio';
import {
  activatePhoneSpeakerSession,
  combineChapterAudioEntriesToWholeBook,
  computeChapterAudioBitrateKbps,
  encodeAudioBufferToFixedSizeMp3,
  encodeAudioBufferToFixedSizeWav,
  formatAudioClock,
  getVoiceKey,
  MAX_LONG_FORM_DURATION_SEC,
  OROMO_OS_BUILTIN_FORMANT,
  OROMO_OS_BUILTIN_NEURAL,
  playMediaElementOnSpeaker,
  renderGeminiTtsAudio,
  renderOfflineFormantAudio,
  setMediaSessionHandlers,
  speakSegmentsWithBrowserTts,
  synthesizeContinuousChapterAudio,
  synthesizeGeminiTtsClip,
  wavBlobToRenderedResult,
  type ContinuousChapterAudioResult,
  type RenderedAudioResult,
  type SegmentTiming,
} from '../utils/audioEngine';
import {
  assignVoiceForPersona,
  extractCharacterCastFromTexts,
  formatCharacterBadge,
} from '../utils/characterVoiceEngine';
import {
  computeChapterVideoBitratePlan,
  generateSrtSubtitles,
  generateVttSubtitles,
  renderProjectToMp4Blob,
  renderProjectToVideoBlob,
} from '../utils/videoEngine';
import { parseLocalFileToProject } from '../utils/docxParser';
import {
  QUBEE_PRONUNCIATION_GUIDE,
  analyzeReaderWord,
  buildPhoneticText,
  countWords,
  estimateDurationSeconds,
  syllabifyReaderWord,
} from '../utils/languageEngine';
import {
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';
import {
  DEFAULT_OROMO_TONE_PRESET,
  OROMO_READER_VOICES,
  OROMO_TONE_PRESETS,
  READER_LANGUAGE_BY_ID,
  buildReaderSpeechStyle,
  type ReaderLanguageChoice,
} from '../utils/oromoReaderProfile';

interface BuiltInPassage {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  paragraphs: string[];
}

const BUILTIN_OROMO_PASSAGES: BuiltInPassage[] = [
  {
    id: 'om-folklore',
    category: 'Mammaaksa fi Oduu Durii',
    title: 'Mammaaksa fi Oduu Durii Oromoo',
    subtitle: 'Ogummaa afaanii fi mammaaksa durii Qubee Afaan Oromootiin',
    paragraphs: [
      "Harka tokkoon hin rukunnan; walta'iinsi humna guddaa uuma. Namni garaa qulqulluun hojjetu yoomiyyuu ni milkaa'a.",
      "Obsi muka jabaa caala; har'a rakkoon jiraatus boru ifni barii ni dhufa. Dubbiin dhugaa yoo turtes hin baddu.",
      "Barnootni ifa jireenyaati; namni dubbisuu fi barreessuu jaallatu aduu beekumsaa argata. Afaan keenya qabeenya dhaloota hundaa ti.",
      "Bishaan yaa'u hin xuraa'u; hojiin itti fufiinsaan hojjetamu bu'aa gaarii fida. Walgargaarsi aadaa keenya ganamaati.",
    ],
  },
  {
    id: 'om-history',
    category: 'Seenaa fi Aadaa',
    title: 'Sirna Gadaa fi Duudhaa Oromoo',
    subtitle: 'Seenaa bulchiinsa dimokiraatawaa, nagaa fi kabaja uumamaa',
    paragraphs: [
      "Sirni Gadaa bulchiinsa dimokiraatawaa uummata Oromoo jaarraa hedduuf tajaajile dha. Waggaa saddeet saddeetiin aangoon nagaan walitti darba.",
      "Seerri Gadaa mirga namaa, kabaja uumamaa fi nagaa hawaasaa ni eega. Caffee irratti dubbiin marii bilisaa fi qajeelummaan murtaa'a.",
      "Irreechi ayyaana galataa fi nageenyaa ti; uumamni yeroo birraa lalisu hawaasni walitti dhufee Waaqa galateeffata.",
      "Qubeen Afaan Oromoo sagalee dhugaa afaanichaa sirriitti barreessuuf bu'uura jabaa ta'ee tajaajila.",
    ],
  },
  {
    id: 'om-daily',
    category: 'Haasaa Guyyaa Guyyaa',
    title: 'Haasaa Guyyaa Guyyaa fi Kabaja Keessummaa',
    subtitle: 'Nagaa gaafachuu, keessummaa simachuu fi jechoota guyyaa guyyaa',
    paragraphs: [
      "Akkam bultan? Nagaa keessanii? Har'a haalli qilleensaa baay'ee gaarii fi qabbanaa'aa dha.",
      "Baga nagaan dhuftan! Buna dhugaa waliin haasofna. Nyaata aadaa kan akka caccabsaa fi marqaa qopheessinee jirra.",
      "Ani barataa teeknolojii fi afaanii ti. Guyyaa hundumaa kitaaba Afaan Oromoo dubbisuu fi jechoota haaraa barachuu nan jaalladha.",
      "Galatoomaa, nagaan oolaa! Boru ganama sa'aatii sadiitti wal argina.",
    ],
  },
  {
    id: 'om-tech',
    category: 'Barnoota fi Teeknolojii',
    title: 'Barnoota, Saayinsii fi Teeknolojii',
    subtitle: 'Ogummaa dijitaalaa fi dubbisa sagalee Qubee Afaan Oromoo',
    paragraphs: [
      "Addunyaa dijitaalaa har'aa keessatti afaan ofiitiin barreessuu fi dubbisuun baay'ee barbaachisaa dha. Teeknoloojiin sagalee barattootaaf deeggarsa guddaa kenna.",
      "Kompiitara fi bilbila harkaa irratti kitaabota Afaan Oromoo dhaggeeffachuun hubannoo fi sirrummaa sagalee ni cimsa.",
      "Qorannoo fi kalaqni dargaggootaa yoo afaan dhalootaan deeggarame jijjiirama saffisaa fida.",
      "Meeshaan kun barreeffama dheeraa fi kitaabota guutuu gara sagalee qulqulluutti jijjiiruuf qophaa'e.",
    ],
  },
  {
    id: 'om-family-dialogue',
    category: 'Marii Maatii fi Dhalootaa',
    title: 'Marii Maatii fi Dhalootaa',
    subtitle: 'Sagalee akaakayyuu, mucaa, shamarree fi haadhaa walqixa dhageessisu',
    paragraphs: [
      "Akaakayyuu Tolaan: \"Baga nagaan dhuftan ijoollee koo! Har'a waa'ee seenaa fi obsa abbootii keenyaa isiniif hima,\" jedhe jaarsi maanguddoon Tolaan.",
      "Mucaa Boonaan: \"Akaakayyuu, dur yeroo ati mucaa xiqoo turte maaltu ta'e?\" gaafate mucaan xiqnoon Boonaan gammachuudhaan.",
      "Shamarree Leensaan: \"Barnootni fi seenaan aadaa yeroo walitti makaman dargaggootaaf humna haaraa kennu,\" jette shamarreen Leensaan.",
      "Haadha Caaltuun: \"Dhugaa keessan! Wal kabajuu fi afaan ofii guddisuun bu'uura maatii cimaa ti,\" jette haati Caaltuun.",
    ],
  },
  {
    id: 'om-ethiopia-land',
    category: 'Teessuma Lafaa fi Seenaa',
    title: 'Bakkeewwan Seenaa fi Uumamaa',
    subtitle: 'Gaarreen Baalee, Holqa Soof Umar, haroowwan sululaa fi seenaa durii',
    paragraphs: [
      "Itoophiyaan biyya uumamaa fi seenaa durii qabdu kan Baha Afrikaatti argamtu dha. Gaarreen Baalee fi Simiyen bineensota addunyaa irratti hin argamne kan akka jeedala diimaa fi waaliyaa hammatu.",
      "Sululli Guddichi haroowwan bareedoo akka Bishooftuu, Ziwaay, Langaanwoo fi Abbayyaa of keessaa qaba. Holqi Soof Umaris dinqii uumamaa Oromiyaa keessatti argamu isa guddaa dha.",
      "Kaabaa hanga kibbaatti, baha Harar hanga dhiha Kafaa fi Jimmaatti, aadaan uummataa walitti makamee miidhagina biyyaa uuma. Lagni Abbayyaas tulluuwwan irraa ka'ee gara naannoo hedduutti yaa'a.",
      "Laalibalaan, Aksumii fi Jimaa Abbaa Jifaar mallattoolee ogummaa ijaarsaa fi seenaa dhaloota durii ragaa ba'an dha.",
    ],
  },
  {
    id: 'om-ethiopia-buna',
    category: 'Aadaa fi Buna',
    title: 'Aadaa Bunaa fi Kabaja Keessummaa',
    subtitle: 'Burqaa bunaa Kafaa hanga sirna Aboolii, Toonaa fi Barakaa',
    paragraphs: [
      "Biyyi Itoophiyaa burqaa bunaa addunyaa ta'uun beekamti. Bosonni Kafaa, Jimmaa, Wallaggaa fi Harargee sanyii bunaa qulqulluu fi urgaa addaa qabu biqilchu.",
      "Sirni buna danfisuu keessummaa simachuuf, maatii walitti fiduufii fi marii nagaa gaggeessuuf iddoo guddaa qaba. Jalqaba coqorsa jiidhaa afanii, ixaanii fi qumbii aarsuun naannoo urgaa'aa uuma.",
      "Bunni yeroo sadii danfa: inni jalqabaa Aboolii jedhama, inni lammaffaan Toonaa, inni sadaffaan ammoo Barakaa jedhamee eebbaan xumurama.",
      "Yeroo buna dhugan jaarsoliin biyyaa eebba kadhatu; ijoolleenis seenaa fi mammaaksa maanguddootaa irraa baratu.",
    ],
  },
];

const BUILTIN_ENGLISH_PASSAGES: BuiltInPassage[] = [
  {
    id: 'en-highland-lanterns',
    category: 'Literary Fiction',
    title: 'The Lanterns of the Highland Dawn',
    subtitle: 'Atmosphere, proverb wisdom, and multi-voice dialogue in expressive English',
    paragraphs: [
      'Before the valley mist lifted off the eucalyptus ridge, Bekele carried the brass lantern down the stone steps to where the morning rain had washed the courtyard clean.',
      'Hanna (adult female): "If we wait for calm weather before beginning the journey, the harvest will belong to the wind," said Hanna as she tied the parchment bundle.',
      'Dawit (elder male): "Patience is not waiting with folded hands, my daughter; patience is knowing which road holds steady after the storm," replied Dawit quietly.',
      'As sunlight broke across the plateau, every rooftop gleamed with copper warmth, and the long chronicle of their village finally found its spoken voice.',
    ],
  },
  {
    id: 'en-coffee-ceremony',
    category: 'Ethiopia · Heritage',
    title: 'The Origin of Highland Coffee & Three Rounds',
    subtitle: 'Storytelling from Kaffa forests to the Abol, Tona, and Barakaa ceremony',
    paragraphs: [
      'High in the mist-draped forests of Kaffa and Jimma, wild Arabica coffee trees first offered their crimson cherries to the world.',
      'In Ethiopian homes, roasting green coffee beans over glowing embers turns an ordinary afternoon into a circle of hospitality, frankincense, and thoughtful conversation.',
      'The brew is served in three traditional rounds: Abol for warmth and welcome, Tona for deeper friendship, and Barakaa for gratitude and peace.',
    ],
  },
  {
    id: 'en-daily-studio',
    category: 'Daily & Studio',
    title: 'Clear Narration Across Cultures & Languages',
    subtitle: 'Balanced broadcast cadence for audiobooks, essays, and study tracks',
    paragraphs: [
      'Welcome to the trilingual reader. Switch seamlessly between Afaan Oromoo, English, and Amharic at any time using the numbered selector above.',
      'Tap any word to open its syllable breakdown and hear natural pronunciation on your speaker, or export full fixed-size MP3 and MP4 editions for every chapter.',
    ],
  },
  {
    id: 'en-dialogue-voices',
    category: 'Multi-Voice Dialogue',
    title: 'Morning at the Spice Market',
    subtitle: 'Distinct character turns for male, female, youth, and elder voices',
    paragraphs: [
      'Chaltu (young female): "Good morning! Did the fresh cardamom and korarima arrive from the southern highlands today?" asked Chaltu warmly.',
      'Tola (adult male): "Just at sunrise! Even the rain could not slow down the caravan from Harar," answered Tola with a smile.',
      'Grandfather Lemma (elder male): "Bring enough for every household on the hill, and share a cup before you leave," said Grandfather Lemma.',
    ],
  },
];

const BUILTIN_AMHARIC_PASSAGES: BuiltInPassage[] = [
  {
    id: 'am-highland-wisdom',
    category: 'ምሳሌያዊ አነጋገር · Folklore',
    title: 'የደጋው ንጋት እና የአባቶች ምሳሌ (Amharic Wisdom)',
    subtitle: 'Literary Amharic prose & traditional proverbs in Ethiopic Fidel',
    paragraphs: [
      'በንጋት ብርሃን ላይ የተራራው ጉም ሲገለጥ የመንደሩ ሰዎች በሰላም ተሰባስበው የዕለቱን ሥራ በፍቅር ይጀምራሉ። ድር ቢያብር አንበሳ ያስር እንደሚባለው ህብረት የጥንካሬ መሠረት ነው።',
      'ትዕግሥት ከብርቱ ዛፍ ይበልጣል፤ ዛሬ ፈተና ቢኖርም ነገ የንጋት ብርሃን መምጣቱ አይቀርም። እውነተኛ ቃል ቢዘገይም መቼም አይጠፋም።',
      'ዕውቀት የሕይወት መብራት ነው፤ ማንበብና መጻፍን የሚወድ ሰው ሁሉ የጥበብን ፍሬ ያገኛል።',
    ],
  },
  {
    id: 'am-coffee-ceremony',
    category: 'ኢትዮጵያ · ባህል',
    title: 'የኢትዮጵያ ቡና ሥነ ሥርዓት — አቦል፣ ቶና እና በረካ',
    subtitle: 'Coffee heritage from Kaffa and hospitality at home',
    paragraphs: [
      'ኢትዮጵያ የዓለም የቡና መገኛ መሆኗ በታሪክ የታወቀ ነው። ከፋ፣ ጅማ፣ ወለጋ እና ሐረርጌ በመዓዛውና በጣዕሙ ልዩ የሆነ የቡና ዝርያ ያበቅላሉ።',
      'የቡና ሥነ ሥርዓት እንግዳን ለመቀበል፣ ቤተሰብን አንድ ላይ ለማሰባሰብ እና በሰላም ለመወያየት ትልቅ ቦታ አለው። በመጀመሪያ ቀጠማ ተጎዝጉዞ እጣን ይጨሳል።',
      'ቡናው በሦስት ደረጃ ይቀዳል፦ የመጀመሪያው አቦል፣ ሁለተኛው ቶና፣ ሦስተኛው ደግሞ በረካ ተብሎ በምርቃት ይጠናቀቃል።',
    ],
  },
  {
    id: 'am-dialogue-market',
    category: 'ጭውውት · Multi-Voice',
    title: 'በማለዳ ገበያ — የብዙ ድምፅ ጭውውት (Dialogue Voices)',
    subtitle: 'Natural male, female, and elder spoken dialogue in Fidel',
    paragraphs: [
      'ሃና (adult female)፦ «እንደምን አደራችሁ! ዛሬ ትኩስ ኮረሪማ እና ቀረፋ ከደቡብ ተራሮች ደርሷል?» አለች ሃና በፈገግታ።',
      'ዳዊት (adult male)፦ «አዎን፣ ንጋት ላይ ደርሷል፤ መዓዛው መላውን ገበያ ሞልቶታል።» አለ ዳዊት በደስታ።',
      'አያት ተስፋዬ (elder male)፦ «ልጆቼ፣ መልካም ንግግር እና ቅንነት የገበያም የኑሮም ውበት ናቸው።» አሉ አያት ተስፋዬ በረጋ ድምፅ።',
    ],
  },
  {
    id: 'am-daily-conversation',
    category: 'የዕለት ንግግር · Daily Amharic',
    title: 'የዕለት ተዕለት የአማርኛ ሰላምታ እና ንግግር',
    subtitle: 'Everyday Amharic expressions, hospitality, and clear study cadence',
    paragraphs: [
      'ሰላም! እንደምን አደርክ? እንደምን አደርሽ? ዛሬ የአየሩ ሁኔታ በጣም ደስ የሚል እና ብሩህ ነው።',
      'እንኳን በደህና መጣህ! ቁጭ በልና ትኩስ ቡና እየጠጣን እንጫወት። የኢትዮጵያን ታሪክና ባህል በጋራ ማጥናት ያስደስታል።',
      'ማንኛውንም ቃል በመንካት የፊደል አሰዳደሩንና ትክክለኛ አነባበቡን በድምፅ መስማት ትችላለህ። እናመሰግናለን፣ በሰላም ዋሉ!',
    ],
  },
];

const BUILTIN_PASSAGES_BY_LANGUAGE: Record<ReaderLanguageChoice, BuiltInPassage[]> = {
  om: BUILTIN_OROMO_PASSAGES,
  en: BUILTIN_ENGLISH_PASSAGES,
  am: BUILTIN_AMHARIC_PASSAGES,
};

const READER_LANGUAGE_DESCRIPTIONS: Record<ReaderLanguageChoice, string> = {
  om: 'Dubbisaa Qubee Afaan Oromoo addaa — hiika tokko malee kallattiin dubbisaa, birsaga fi dheerina sagalee xiinxalaa, MP3 fi MP4 boqonnaadhaan buufadhaa.',
  en: 'Read expressive English prose aloud, inspect syllable patterns, and download uniform fixed-size MP3, WAV, MP4 & WebM editions for every chapter.',
  am: 'Read Amharic (አማርኛ) Fidel prose with native Ethiopian cadence, inspect Fidel phonetics, and download fixed-size MP3, WAV, MP4 & WebM chapter editions.',
};

const READER_CUSTOM_DEFAULTS: Record<
  ReaderLanguageChoice,
  { title: string; text: string; placeholder: string }
> = {
  om: {
    title: 'Barreeffama Koo',
    text: "Baga nagaan dhuftan! Asitti barreeffama Afaan Oromoo barbaaddan barreessuu ykn maxxansuu dandeessu.\n\nJechoota irratti tuquun birsaga, dheerina sagalee fi hundee isaa ilaalaa.",
    placeholder: 'Barreeffama Afaan Oromoo asitti maxxansaa...',
  },
  en: {
    title: 'My English Reading Passage',
    text: 'Welcome! Write or paste any English story, essay, or script here.\n\nTap any word to hear crisp spoken pronunciation and inspect its syllable structure.',
    placeholder: 'Paste or type any English story, script, or reading text here...',
  },
  am: {
    title: 'የእኔ የአማርኛ ጽሑፍ (My Amharic Text)',
    text: 'እንኳን በደህና መጡ! ማንኛውንም የአማርኛ ጽሑፍ እዚህ መጻፍ ወይም መለጠፍ ይችላሉ።\n\nማንኛውንም ቃል በመንካት ትክክለኛ የአማርኛ አነባበብ እና የፊደል መረጃ ይመልከቱ።',
    placeholder: 'የአማርኛ ጽሑፍዎን እዚህ ይጻፉ ወይም ይለጥፉ (Paste or type Amharic Fidel text here)...',
  },
};

type ReaderSourceKind = 'builtin' | 'project' | 'book' | 'custom';
type ReaderEngine = 'gemini' | 'browser';
type TextSizeOption = 'sm' | 'md' | 'lg' | 'xl';

const TEXT_SIZE_CLASSES: Record<TextSizeOption, string> = {
  sm: 'text-sm leading-6',
  md: 'text-base leading-7',
  lg: 'text-lg leading-8',
  xl: 'text-xl leading-9',
};

const GEMINI_VOICES: Array<{ id: GeminiVoiceName; label: string }> =
  OROMO_READER_VOICES.map((v) => ({ id: v.id, label: v.shortLabel }));

interface AfaanOromooReaderViewProps {
  projects: DocumentProject[];
  books: GeneratedBook[];
  activeProject: DocumentProject;
  activeBook: GeneratedBook | null;
  settings: ExportSettings;
  voices: VoiceAvailability;
  preferredVoices: Record<SupportedLanguage, string>;
  readerTarget?: {
    kind: 'project' | 'book';
    id: string;
    chapterIdx?: number;
    autoPlay?: boolean;
    nonce: number;
  } | null;
  autoMediaMap?: Record<string, AutoMediaEntry>;
  onChangeAutoMediaMap?: React.Dispatch<React.SetStateAction<Record<string, AutoMediaEntry>>>;
  onClearReaderTarget?: () => void;
  onChangeSettings: (next: ExportSettings) => void;
  onChangePreferredVoice?: (lang: SupportedLanguage, voiceUri: string) => void;
  onImportDocumentToStudio: (project: DocumentProject) => void;
  onArtifactCreated?: (artifact: GeneratedMediaArtifact) => void;
  onSavedToLocalStore: () => void;
}

interface ReaderDocument {
  key: string;
  title: string;
  subtitle: string;
  narrativeArcBeat?: string;
  settingCue?: string;
  epigraph?: { quote: string; attribution?: string };
  culturalNotes?: Array<{ term: string; meaning: string }>;
  literaryRegister?: string;
  formatStyle?: string;
  paragraphs: Array<{ heading?: string; text: string }>;
}

interface OromoAutoUnit {
  key: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  fileSlug: string;
  paragraphs: Array<{ heading?: string; text: string }>;
  chapterIdx?: number;
  builtinId?: string;
  projectId?: string;
  startParaIdx?: number;
  estDurationSec: number;
}

type ChapterDownloadFormat = 'wav' | 'mp3' | 'webm' | 'mp4';

const FIXED_SIZE_PRESETS: Record<
  Exclude<FixedSizePresetId, 'custom'>,
  { label: string; shortLabel: string; audioMb: number; videoMb: number; desc: string }
> = {
  compact: {
    label: 'Compact Mobile',
    shortLabel: '1.5 MB Audio · 4 MB Video',
    audioMb: 1.5,
    videoMb: 4,
    desc: 'Fast WhatsApp & mobile messenger sharing per chapter',
  },
  standard: {
    label: 'Standard Uniform',
    shortLabel: '2 MB Audio · 6 MB Video',
    audioMb: 2,
    videoMb: 6,
    desc: 'Crisp narration & 720p H.264 MP4 locked per chapter',
  },
  studio: {
    label: 'Studio Broadcast',
    shortLabel: '5 MB Audio · 15 MB Video',
    audioMb: 5,
    videoMb: 15,
    desc: 'High-bitrate archive edition per chapter',
  },
  longform: {
    label: 'Long-Form (6h 59m)',
    shortLabel: '120 MB Audio · 360 MB Video',
    audioMb: 120,
    videoMb: 360,
    desc: 'Multi-hour audiobook MP3 & MP4 up to 06:59:00',
  },
};

const DEFAULT_FIXED_SIZE_CONFIG: ChapterFixedSizeConfig = {
  enabled: true,
  preset: 'standard',
  mode: 'exact-lock',
  audioTargetMb: 2,
  videoTargetMb: 6,
};

function mbToBytes(mb: number): number {
  const safeMb = Math.max(0.25, Math.min(4096, mb));
  // Always keep even byte count so RIFF WAV JUNK alignment and container math stay exact
  return Math.floor((safeMb * 1024 * 1024) / 2) * 2;
}

function buildFallbackSegmentTimings(
  segments: SegmentItem[],
  speechRate: number,
  pauseMs: number,
  includeTitleCard: boolean
): SegmentTiming[] {
  const pauseSec = Math.max(0.2, pauseMs / 1000);
  let cursor = includeTitleCard ? 2.2 : 0.3;
  return segments.map((seg) => {
    const segDur = Math.max(1.5, seg.estimatedDurationSec / Math.max(0.5, speechRate));
    const words = seg.text.split(/\s+/).filter(Boolean);
    const totalChars = Math.max(1, words.reduce((a, w) => a + Math.max(2, w.length), 0));
    let wCursor = cursor;
    const wordTimings = words.map((w) => {
      const wDur = segDur * (Math.max(2, w.length) / totalChars);
      const entry = { word: w, startSec: wCursor, endSec: wCursor + wDur };
      wCursor += wDur;
      return entry;
    });
    const timing: SegmentTiming = {
      segmentId: seg.id,
      startSec: cursor,
      endSec: cursor + segDur,
      wordTimings,
    };
    cursor += segDur + pauseSec;
    return timing;
  });
}

function hashTextStable(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function slugifyFileName(raw: string, fallback = 'afaan-oromoo'): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || fallback
  );
}

function formatReaderBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatReaderDuration(sec: number): string {
  return formatAudioClock(Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(0, sec)));
}

function splitWordToken(rawToken: string): {
  leading: string;
  core: string;
  trailing: string;
} {
  const match = rawToken.match(
    /^([^a-zA-Z\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF'’]*)([a-zA-Z\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF'’]+)([^a-zA-Z\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF'’]*)$/
  );
  if (!match) {
    return { leading: '', core: '', trailing: rawToken };
  }
  return {
    leading: match[1] ?? '',
    core: match[2] ?? '',
    trailing: match[3] ?? '',
  };
}

const ETHIOPIC_FIDEL_RE = /[\u1200-\u137F]/;

function isPureOromoProject(proj: DocumentProject): boolean {
  if (proj.primaryLanguage !== 'om') return false;
  if (/trilingual|multilingual|amharic/i.test(proj.title)) return false;
  return proj.segments.every(
    (seg) => seg.language === 'om' || !ETHIOPIC_FIDEL_RE.test(seg.text)
  );
}

const OM_READER_BOOKMARK_KEY = 'om_reader_bookmark_v1';
const OM_READER_PINNED_WORDS_KEY = 'om_reader_pinned_words_v1';

function loadPinnedOromoWords(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OM_READER_PINNED_WORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 40)
      : [];
  } catch {
    return [];
  }
}

function renderQubeeHighlightedToken(word: string, enabled: boolean) {
  if (!enabled || (!/(aa|ee|ii|oo|uu)/i.test(word) && !/['’]/.test(word))) {
    return word;
  }
  const parts = word.split(/(aa|ee|ii|oo|uu|['’])/gi);
  return parts.map((part, i) => {
    if (!part) return null;
    if (/^(aa|ee|ii|oo|uu)$/i.test(part)) {
      return (
        <span
          key={i}
          className="underline decoration-teal-600/70 decoration-2 underline-offset-2 dark:decoration-teal-400/70"
        >
          {part}
        </span>
      );
    }
    if (part === "'" || part === '’') {
      return (
        <span key={i} className="font-bold text-amber-700 dark:text-amber-300">
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

interface ReaderBookmark {
  readerLanguage?: ReaderLanguageChoice;
  sourceKind: ReaderSourceKind;
  selectedBuiltinId: string;
  selectedProjectId: string;
  selectedBookId: string;
  selectedChapterIdx: number;
  currentParaIdx: number;
}

function isValidReaderLanguage(val: unknown): val is ReaderLanguageChoice {
  return val === 'om' || val === 'en' || val === 'am';
}

function normalizeBookLanguageToReader(lang: string | undefined): ReaderLanguageChoice | null {
  if (lang === 'om' || lang === 'en' || lang === 'am') return lang;
  return null;
}

function loadReaderBookmark(): ReaderBookmark | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OM_READER_BOOKMARK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReaderBookmark>;
    if (
      parsed.sourceKind !== 'builtin' &&
      parsed.sourceKind !== 'project' &&
      parsed.sourceKind !== 'book' &&
      parsed.sourceKind !== 'custom'
    ) {
      return null;
    }
    const lang: ReaderLanguageChoice = isValidReaderLanguage(parsed.readerLanguage)
      ? parsed.readerLanguage
      : 'om';
    const passagesForLang = BUILTIN_PASSAGES_BY_LANGUAGE[lang];
    return {
      readerLanguage: lang,
      sourceKind: parsed.sourceKind,
      selectedBuiltinId:
        typeof parsed.selectedBuiltinId === 'string' &&
        passagesForLang.some((p) => p.id === parsed.selectedBuiltinId)
          ? parsed.selectedBuiltinId
          : passagesForLang[0].id,
      selectedProjectId: typeof parsed.selectedProjectId === 'string' ? parsed.selectedProjectId : '',
      selectedBookId: typeof parsed.selectedBookId === 'string' ? parsed.selectedBookId : '',
      selectedChapterIdx:
        typeof parsed.selectedChapterIdx === 'number' && parsed.selectedChapterIdx >= 0
          ? parsed.selectedChapterIdx
          : 0,
      currentParaIdx:
        typeof parsed.currentParaIdx === 'number' && parsed.currentParaIdx >= 0
          ? parsed.currentParaIdx
          : 0,
    };
  } catch {
    return null;
  }
}

export function AfaanOromooReaderView({
  projects,
  books,
  activeProject,
  activeBook,
  settings,
  voices,
  preferredVoices,
  readerTarget,
  autoMediaMap,
  onChangeAutoMediaMap,
  onClearReaderTarget,
  onChangeSettings,
  onChangePreferredVoice,
  onImportDocumentToStudio,
  onArtifactCreated,
  onSavedToLocalStore,
}: AfaanOromooReaderViewProps) {
  const [initialBookmark] = useState<ReaderBookmark | null>(() => {
    if (readerTarget) return null;
    const saved = loadReaderBookmark();
    if (!saved) return null;
    // Dedicated Afaan Oromoo Reader always restores inside Afaan Oromoo without mixing other languages.
    const lang: ReaderLanguageChoice = 'om';
    const passagesForLang = BUILTIN_PASSAGES_BY_LANGUAGE[lang];
    if (
      saved.sourceKind === 'builtin' &&
      !passagesForLang.some((p) => p.id === saved.selectedBuiltinId)
    ) {
      return null;
    }
    if (
      saved.sourceKind === 'project' &&
      !projects.some((p) => p.id === saved.selectedProjectId && isPureOromoProject(p))
    ) {
      return null;
    }
    if (
      saved.sourceKind === 'book' &&
      !books.some((b) => b.id === saved.selectedBookId && b.language === 'om')
    ) {
      return null;
    }
    return { ...saved, readerLanguage: 'om' };
  });

  const [readerLanguage, setReaderLanguage] = useState<ReaderLanguageChoice>('om');
  const [sourceKind, setSourceKind] = useState<ReaderSourceKind>(
    initialBookmark?.sourceKind ?? 'builtin'
  );
  const [selectedBuiltinId, setSelectedBuiltinId] = useState<string>(() => {
    const list = BUILTIN_PASSAGES_BY_LANGUAGE.om;
    if (initialBookmark && list.some((p) => p.id === initialBookmark.selectedBuiltinId)) {
      return initialBookmark.selectedBuiltinId;
    }
    return list[0].id;
  });
  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => {
    const omProjs = projects.filter(isPureOromoProject);
    if (
      initialBookmark?.selectedProjectId &&
      omProjs.some((p) => p.id === initialBookmark.selectedProjectId)
    ) {
      return initialBookmark.selectedProjectId;
    }
    return isPureOromoProject(activeProject) ? activeProject.id : omProjs[0]?.id ?? '';
  });
  const [selectedBookId, setSelectedBookId] = useState<string>(() => {
    const omBooks = books.filter((b) => b.language === 'om');
    if (
      initialBookmark?.selectedBookId &&
      omBooks.some((b) => b.id === initialBookmark.selectedBookId)
    ) {
      return initialBookmark.selectedBookId;
    }
    if (activeBook?.language === 'om') return activeBook.id;
    return omBooks[0]?.id ?? '';
  });
  const [selectedChapterIdx, setSelectedChapterIdx] = useState<number>(
    initialBookmark?.selectedChapterIdx ?? 0
  );
  const [customTitle, setCustomTitle] = useState<string>(
    READER_CUSTOM_DEFAULTS.om.title
  );
  const [customText, setCustomText] = useState<string>(
    READER_CUSTOM_DEFAULTS.om.text
  );
  const [debouncedCustom, setDebouncedCustom] = useState<{
    title: string;
    text: string;
  }>({
    title: READER_CUSTOM_DEFAULTS.om.title,
    text: READER_CUSTOM_DEFAULTS.om.text,
  });

  const [engine, setEngine] = useState<ReaderEngine>('gemini');
  const [speed, setSpeed] = useState<number>(
    [0.5, 0.75, 0.9, 1.0, 1.15, 1.3, 1.5, 2.0].includes(settings.speechRate)
      ? settings.speechRate
      : 1.0
  );
  const [textSize, setTextSize] = useState<TextSizeOption>('lg');
  const [showSyllables, setShowSyllables] = useState<boolean>(false);
  const [highlightLongVowels, setHighlightLongVowels] = useState<boolean>(true);
  const [autoScrollFollow, setAutoScrollFollow] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMatchCursor, setSearchMatchCursor] = useState<number>(0);
  const [pinnedWords, setPinnedWords] = useState<string[]>(loadPinnedOromoWords);
  const [showQubeeGuide, setShowQubeeGuide] = useState<boolean>(false);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [autoAdvanceChapter, setAutoAdvanceChapter] = useState<boolean>(true);
  const [loopContinuous, setLoopContinuous] = useState<boolean>(false);
  const [autoGenerateMedia, setAutoGenerateMedia] = useState<boolean>(true);
  const [queuedPlayRequest, setQueuedPlayRequest] = useState<{
    targetKey: string;
    startIdx: number;
    nonce: number;
  } | null>(null);

  const [currentParaIdx, setCurrentParaIdx] = useState<number>(
    initialBookmark?.currentParaIdx ?? 0
  );
  const [interactiveParaIdx, setInteractiveParaIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingClip, setIsLoadingClip] = useState<boolean>(false);
  const [selectedWord, setSelectedWord] = useState<string>(
    READER_LANGUAGE_BY_ID[initialBookmark?.readerLanguage ?? 'om'].defaultWord
  );
  const [speakingWordKey, setSpeakingWordKey] = useState<string | null>(null);
  const [activeSpeakerLabel, setActiveSpeakerLabel] = useState<string | null>(null);
  const [castEdits, setCastEdits] = useState<Record<string, CharacterVoiceProfile>>({});

  const [localMediaMap, setLocalMediaMap] = useState<Record<string, AutoMediaEntry>>({});
  const mediaMap = autoMediaMap ?? localMediaMap;
  const setMediaMap = onChangeAutoMediaMap ?? setLocalMediaMap;
  const [workerTick, setWorkerTick] = useState<number>(0);
  const [expandedPreviewKey, setExpandedPreviewKey] = useState<string | null>(null);
  const [pendingAutoDownload, setPendingAutoDownload] = useState<{
    key: string;
    kind: ChapterDownloadFormat;
  } | null>(null);
  const [activeWordSyncIdx, setActiveWordSyncIdx] = useState<number | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState<{
    elapsedSec: number;
    durationSec: number;
  }>({ elapsedSec: 0, durationSec: 0 });
  const [previewAudioFormat, setPreviewAudioFormat] = useState<Record<string, 'mp3' | 'wav'>>({});
  const [previewVideoFormat, setPreviewVideoFormat] = useState<Record<string, 'mp4' | 'webm'>>({});
  const [batchExportState, setBatchExportState] = useState<{
    active: boolean;
    pct: number;
    label: string;
  }>({ active: false, pct: 0, label: '' });

  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [exportRenderState, setExportRenderState] = useState<{
    active: boolean;
    kind: 'audio' | 'video' | null;
    pct: number;
    label: string;
  }>({ active: false, kind: null, pct: 0, label: '' });
  const [exportStatus, setExportStatus] = useState<string>('');
  const [readerError, setReaderError] = useState<string | null>(null);
  const [readerArtifacts, setReaderArtifacts] = useState<GeneratedMediaArtifact[]>([]);
  const [playingArtifactId, setPlayingArtifactId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const workerAbortRef = useRef<AbortController | null>(null);
  const isWorkerRunningRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const sharedAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaMapRef = useRef<Record<string, AutoMediaEntry>>({});
  const hasExternalMediaStoreRef = useRef<boolean>(Boolean(onChangeAutoMediaMap));
  const priorityKeyRef = useRef<string | null>(null);
  const pendingDownloadRef = useRef<{ key: string; kind: ChapterDownloadFormat } | null>(null);
  const stopBrowserTtsRef = useRef<(() => void) | null>(null);
  const clipUrlCacheRef = useRef<Map<string, string>>(new Map());
  const chapterTrackCacheRef = useRef<
    Map<
      string,
      {
        url: string;
        durationSec: number;
        segmentTimings: SegmentTiming[];
      }
    >
  >(new Map());
  const inFlightChapterClipsRef = useRef<Map<string, Promise<ContinuousChapterAudioResult>>>(
    new Map()
  );
  const activeChapterPlaybackRef = useRef<{
    docKey: string;
    cacheKey: string;
    url: string;
    durationSec: number;
    segmentTimings: SegmentTiming[];
    startParaIdx?: number;
  } | null>(null);
  const bufferPlaybackStateRef = useRef<{
    ctxStartSec: number;
    offsetSec: number;
    durationSec: number;
  } | null>(null);
  const pausedOffsetRef = useRef<number>(0);
  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const paraRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const prevDocKeyRef = useRef<string | null>(null);
  const artifactMediaRefs = useRef<Record<string, HTMLMediaElement | null>>({});
  const readerArtifactsRef = useRef<GeneratedMediaArtifact[]>([]);
  const playbackSessionRef = useRef<number>(0);
  const karaokeRafRef = useRef<number | null>(null);
  const autoAdvanceRef = useRef<boolean>(autoAdvance);
  const autoAdvanceChapterRef = useRef<boolean>(autoAdvanceChapter);
  const loopContinuousRef = useRef<boolean>(loopContinuous);
  const resolvedDataMode: DataUsageMode =
    settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard');
  const resolvedFixedSize: ChapterFixedSizeConfig = useMemo(
    () => ({
      ...DEFAULT_FIXED_SIZE_CONFIG,
      ...(settings.chapterFixedSize ?? {}),
    }),
    [settings.chapterFixedSize]
  );
  const fixedSizeSignature = `${resolvedFixedSize.enabled ? '1' : '0'}:${resolvedFixedSize.mode}:${resolvedFixedSize.audioTargetMb}:${resolvedFixedSize.videoTargetMb}`;
  const dataModeRef = useRef<DataUsageMode>(resolvedDataMode);
  const lowDataRef = useRef<boolean>(resolvedDataMode === 'low');
  const speedRef = useRef<number>(speed);
  const sourceKindRef = useRef<ReaderSourceKind>(sourceKind);
  const readerLanguageRef = useRef<ReaderLanguageChoice>(readerLanguage);
  const selectedBuiltinIdRef = useRef<string>(selectedBuiltinId);
  const selectedProjectIdRef = useRef<string>(selectedProjectId);
  const visibleProjectsRef = useRef<DocumentProject[]>([]);
  const selectedChapterIdxRef = useRef<number>(selectedChapterIdx);
  const selectedBookRef = useRef<GeneratedBook | null>(null);

  useEffect(() => {
    hasExternalMediaStoreRef.current = Boolean(onChangeAutoMediaMap);
  }, [onChangeAutoMediaMap]);

  useEffect(() => {
    mediaMapRef.current = mediaMap;
  }, [mediaMap]);

  useEffect(() => {
    pendingDownloadRef.current = pendingAutoDownload;
  }, [pendingAutoDownload]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCustom({ title: customTitle, text: customText });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [customTitle, customText]);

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
      // ignore until next user gesture
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onFirstGesture = () => {
      ensureAudioCtxUnlocked();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      workerAbortRef.current?.abort();
      if (sharedAudioCtxRef.current && sharedAudioCtxRef.current.state !== 'closed') {
        void sharedAudioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [ensureAudioCtxUnlocked]);

  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);

  useEffect(() => {
    autoAdvanceChapterRef.current = autoAdvanceChapter;
  }, [autoAdvanceChapter]);

  useEffect(() => {
    loopContinuousRef.current = loopContinuous;
  }, [loopContinuous]);

  useEffect(() => {
    const mode: DataUsageMode =
      settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard');
    dataModeRef.current = mode;
    lowDataRef.current = mode === 'low';
  }, [settings.dataUsageMode, settings.lowDataMode]);

  useEffect(() => {
    sourceKindRef.current = sourceKind;
  }, [sourceKind]);

  useEffect(() => {
    readerLanguageRef.current = readerLanguage;
  }, [readerLanguage]);

  useEffect(() => {
    selectedBuiltinIdRef.current = selectedBuiltinId;
  }, [selectedBuiltinId]);

  useEffect(() => {
    selectedProjectIdRef.current = selectedProjectId;
  }, [selectedProjectId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(OM_READER_PINNED_WORDS_KEY, JSON.stringify(pinnedWords));
    } catch {
      // ignore storage quota errors
    }
  }, [pinnedWords]);

  useEffect(() => {
    selectedChapterIdxRef.current = selectedChapterIdx;
  }, [selectedChapterIdx]);

  useEffect(() => {
    speedRef.current = speed;
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.playbackRate.value = speed;
      } catch {
        // ignore if already stopped
      }
    }
  }, [speed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const bookmark: ReaderBookmark = {
        readerLanguage,
        sourceKind,
        selectedBuiltinId,
        selectedProjectId,
        selectedBookId,
        selectedChapterIdx,
        currentParaIdx,
      };
      window.localStorage.setItem(OM_READER_BOOKMARK_KEY, JSON.stringify(bookmark));
    } catch {
      // ignore storage quota errors
    }
  }, [
    readerLanguage,
    sourceKind,
    selectedBuiltinId,
    selectedProjectId,
    selectedBookId,
    selectedChapterIdx,
    currentParaIdx,
  ]);

  useEffect(() => {
    if (!selectedProjectId && activeProject.id) {
      setSelectedProjectId(activeProject.id);
    }
  }, [activeProject.id, selectedProjectId]);

  useEffect(() => {
    if (!selectedBookId && books.length > 0) {
      setSelectedBookId(activeBook?.id ?? books[0].id);
    }
  }, [books, activeBook, selectedBookId]);

  useEffect(() => {
    if (!readerTarget) return;
    if (readerTarget.kind === 'project') {
      setSelectedProjectId(readerTarget.id);
      setSourceKind('project');
      const targetProj = projects.find((p) => p.id === readerTarget.id);
      const nextLang = normalizeBookLanguageToReader(targetProj?.primaryLanguage);
      if (nextLang) {
        setReaderLanguage(nextLang);
        setSelectedBuiltinId(BUILTIN_PASSAGES_BY_LANGUAGE[nextLang][0].id);
        setSelectedWord(READER_LANGUAGE_BY_ID[nextLang].defaultWord);
      }
    } else if (readerTarget.kind === 'book') {
      setSelectedBookId(readerTarget.id);
      setSelectedChapterIdx(Math.max(0, readerTarget.chapterIdx ?? 0));
      setSourceKind('book');
      const targetBook = books.find((b) => b.id === readerTarget.id);
      const nextLang = normalizeBookLanguageToReader(targetBook?.language);
      if (nextLang) {
        setReaderLanguage(nextLang);
        setSelectedBuiltinId(BUILTIN_PASSAGES_BY_LANGUAGE[nextLang][0].id);
        setSelectedWord(READER_LANGUAGE_BY_ID[nextLang].defaultWord);
      }
    }
    setCurrentParaIdx(0);
    if (readerTarget.autoPlay) {
      setQueuedPlayRequest({
        targetKey: '__any__',
        startIdx: 0,
        nonce: Date.now(),
      });
    }
    onClearReaderTarget?.();
  }, [readerTarget, onClearReaderTarget, projects, books]);

  const stopAllPlayback = useCallback((preservePrefetch = false) => {
    playbackSessionRef.current += 1;
    if (karaokeRafRef.current !== null) {
      window.cancelAnimationFrame(karaokeRafRef.current);
      karaokeRafRef.current = null;
    }
    setActiveWordSyncIdx(null);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (!preservePrefetch && prefetchAbortRef.current) {
      prefetchAbortRef.current.abort();
      prefetchAbortRef.current = null;
    }
    if (stopBrowserTtsRef.current) {
      stopBrowserTtsRef.current();
      stopBrowserTtsRef.current = null;
    }
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.onended = null;
        activeBufferSourceRef.current.stop();
        activeBufferSourceRef.current.disconnect();
      } catch {
        // ignore if already stopped
      }
      activeBufferSourceRef.current = null;
    }
    bufferPlaybackStateRef.current = null;
    activeChapterPlaybackRef.current = null;
    pausedOffsetRef.current = 0;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
    }
    setIsPlaying(false);
    setIsLoadingClip(false);
    setSpeakingWordKey(null);
    setActiveSpeakerLabel(null);
    setPlaybackProgress({ elapsedSec: 0, durationSec: 0 });
    setMediaSessionHandlers('Qubee & Fidel Studio', '', 'none');
  }, []);

  const pauseContinuousPlayback = useCallback(() => {
    playbackSessionRef.current += 1;
    if (karaokeRafRef.current !== null) {
      window.cancelAnimationFrame(karaokeRafRef.current);
      karaokeRafRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (stopBrowserTtsRef.current) {
      stopBrowserTtsRef.current();
      stopBrowserTtsRef.current = null;
      activeChapterPlaybackRef.current = null;
      pausedOffsetRef.current = 0;
    }
    const audioEl = audioRef.current;
    if (audioEl && !audioEl.paused && activeChapterPlaybackRef.current) {
      pausedOffsetRef.current = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0;
      audioEl.pause();
      audioEl.onended = null;
      audioEl.onerror = null;
    }
    if (activeBufferSourceRef.current) {
      const st = bufferPlaybackStateRef.current;
      const ctx = sharedAudioCtxRef.current;
      if (st && ctx) {
        pausedOffsetRef.current = Math.max(
          0,
          Math.min(st.durationSec, st.offsetSec + (ctx.currentTime - st.ctxStartSec) * speedRef.current)
        );
      }
      try {
        activeBufferSourceRef.current.onended = null;
        activeBufferSourceRef.current.stop();
        activeBufferSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      activeBufferSourceRef.current = null;
      bufferPlaybackStateRef.current = null;
    }
    setIsPlaying(false);
    setIsLoadingClip(false);
    setActiveWordSyncIdx(null);
  }, []);

  useEffect(() => {
    readerArtifactsRef.current = readerArtifacts;
  }, [readerArtifacts]);

  useEffect(() => {
    const cache = clipUrlCacheRef.current;
    const chapterCache = chapterTrackCacheRef.current;
    return () => {
      stopAllPlayback();
      exportAbortRef.current?.abort();
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
      for (const entry of chapterCache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      chapterCache.clear();
      for (const art of readerArtifactsRef.current) {
        URL.revokeObjectURL(art.blobUrl);
      }
      if (!hasExternalMediaStoreRef.current) {
        for (const entry of Object.values(mediaMapRef.current)) {
          if (entry.audioUrl) URL.revokeObjectURL(entry.audioUrl);
          if (entry.mp3Url) URL.revokeObjectURL(entry.mp3Url);
          if (entry.videoUrl) URL.revokeObjectURL(entry.videoUrl);
          if (entry.mp4Url) URL.revokeObjectURL(entry.mp4Url);
        }
      }
    };
  }, [stopAllPlayback]);

  const visibleProjects = useMemo(
    () =>
      readerLanguage === 'om'
        ? projects.filter(isPureOromoProject)
        : projects.filter((p) => p.primaryLanguage === readerLanguage),
    [projects, readerLanguage]
  );

  const visibleBooks = useMemo(
    () => books.filter((b) => b.language === readerLanguage),
    [books, readerLanguage]
  );

  useEffect(() => {
    visibleProjectsRef.current = visibleProjects;
  }, [visibleProjects]);

  const selectedProjectObj = useMemo(() => {
    if (visibleProjects.length === 0) return null;
    return (
      visibleProjects.find((p) => p.id === selectedProjectId) ??
      (visibleProjects.find((p) => p.id === activeProject.id) ?? visibleProjects[0])
    );
  }, [visibleProjects, selectedProjectId, activeProject.id]);

  const selectedBookObj = useMemo(() => {
    if (visibleBooks.length === 0) return null;
    return (
      visibleBooks.find((b) => b.id === selectedBookId) ??
      (activeBook && activeBook.language === readerLanguage ? activeBook : null) ??
      visibleBooks[0] ??
      null
    );
  }, [visibleBooks, selectedBookId, activeBook, readerLanguage]);

  useEffect(() => {
    if (visibleProjects.length > 0 && !visibleProjects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(visibleProjects[0].id);
    }
  }, [visibleProjects, selectedProjectId]);

  useEffect(() => {
    if (visibleBooks.length > 0 && !visibleBooks.some((b) => b.id === selectedBookId)) {
      setSelectedBookId(visibleBooks[0].id);
    }
  }, [visibleBooks, selectedBookId]);

  useEffect(() => {
    selectedBookRef.current = selectedBookObj;
  }, [selectedBookObj]);

  const activePassages = BUILTIN_PASSAGES_BY_LANGUAGE[readerLanguage];
  const readerLangInfo = READER_LANGUAGE_BY_ID[readerLanguage];

  const handleSelectReaderLanguage = useCallback(
    (nextLang: ReaderLanguageChoice) => {
      if (nextLang === readerLanguage) return;
      stopAllPlayback(true);
      setReaderError(null);
      setExportStatus('');
      setReaderLanguage(nextLang);
      const nextList = BUILTIN_PASSAGES_BY_LANGUAGE[nextLang];
      setSelectedBuiltinId(nextList[0].id);
      setSelectedWord(READER_LANGUAGE_BY_ID[nextLang].defaultWord);
      setCurrentParaIdx(0);
      if (nextLang !== 'om') {
        setShowQubeeGuide(false);
      }
      const prevDefaults = READER_CUSTOM_DEFAULTS[readerLanguage];
      const nextDefaults = READER_CUSTOM_DEFAULTS[nextLang];
      if (customTitle.trim() === prevDefaults.title.trim()) {
        setCustomTitle(nextDefaults.title);
      }
      if (customText.trim() === prevDefaults.text.trim()) {
        setCustomText(nextDefaults.text);
      }
    },
    [readerLanguage, customTitle, customText, stopAllPlayback]
  );

  const readerDoc: ReaderDocument = useMemo(() => {
    if (sourceKind === 'builtin') {
      const passages = BUILTIN_PASSAGES_BY_LANGUAGE[readerLanguage];
      const passage =
        passages.find((p) => p.id === selectedBuiltinId) ?? passages[0];
      return {
        key: `builtin-${readerLanguage}-${passage.id}`,
        title: passage.title,
        subtitle: `${passage.category} · ${passage.subtitle}`,
        paragraphs: passage.paragraphs.map((text) => ({ text })),
      };
    }

    if (sourceKind === 'project') {
      const proj = selectedProjectObj;
      if (!proj) {
        return {
          key: `project-${readerLanguage}-empty`,
          title:
            readerLanguage === 'om'
              ? 'Barreeffamni Afaan Oromoo hin filatamne'
              : `No ${READER_LANGUAGE_BY_ID[readerLanguage].label} Document Selected`,
          subtitle:
            readerLanguage === 'om'
              ? "Faayila Word (.docx), PDF ykn TXT ol-fe'aa — osoo hin hiikamin Qubeedhaan dubbisa"
              : 'Upload a local document to read verbatim without translation',
          paragraphs: [
            {
              text:
                readerLanguage === 'om'
                  ? "Barreeffama Afaan Oromoo ol-fe'ame argachuuf qabduu Word / PDF / TXT cuqaasaa. Barreeffamni keessan osoo hin hiikamin kallattiin Qubeedhaan dubbifama."
                  : 'Upload a document above to read it directly without translation.',
            },
          ],
        };
      }
      return {
        key: `project-${readerLanguage}-${proj.id}`,
        title: proj.title,
        subtitle:
          readerLanguage === 'om'
            ? `Faayila (${proj.sourceFormat.toUpperCase()}) · Keeyyata ${proj.segments.length} · ${READER_LANGUAGE_BY_ID[readerLanguage].label}`
            : `Document (${proj.sourceFormat.toUpperCase()}) · ${proj.segments.length} segments · ${READER_LANGUAGE_BY_ID[readerLanguage].label}`,
        paragraphs: proj.segments.map((s) => ({
          heading: s.heading,
          text: s.text,
        })),
      };
    }

    if (sourceKind === 'book' && selectedBookObj) {
      const safeChapterIdx = Math.min(
        selectedChapterIdx,
        Math.max(0, selectedBookObj.chapters.length - 1)
      );
      const chapter = selectedBookObj.chapters[safeChapterIdx];
      if (!chapter) {
        return {
          key: `book-${readerLanguage}-${selectedBookObj.id}-synopsis`,
          title: selectedBookObj.title,
          subtitle: selectedBookObj.subtitle || 'AI-Generated Book Synopsis',
          paragraphs: [
            {
              heading: 'Synopsis',
              text: selectedBookObj.synopsis || selectedBookObj.promptInput,
            },
          ],
        };
      }
      const paras: Array<{ heading?: string; text: string }> = [];
      for (const sec of chapter.sections) {
        sec.paragraphs.forEach((pText, idx) => {
          const trimmed = pText.trim();
          if (trimmed) {
            paras.push({
              heading: idx === 0 && sec.heading ? sec.heading : undefined,
              text: trimmed,
            });
          }
        });
      }
      return {
        key: `book-${readerLanguage}-${selectedBookObj.id}-ch-${chapter.chapterNumber}`,
        title: `${selectedBookObj.title} — Ch. ${chapter.chapterNumber}: ${chapter.chapterTitle}`,
        subtitle: `Chapter ${chapter.chapterNumber} of ${selectedBookObj.chapters.length} · ${READER_LANGUAGE_BY_ID[readerLanguage].label}`,
        narrativeArcBeat: chapter.narrativeArcBeat,
        settingCue: chapter.settingCue,
        epigraph: chapter.epigraph,
        culturalNotes: chapter.culturalNotes,
        literaryRegister: selectedBookObj.literaryRegister,
        formatStyle: selectedBookObj.formatStyle,
        paragraphs:
          paras.length > 0
            ? paras
            : [{ text: selectedBookObj.synopsis || selectedBookObj.promptInput }],
      };
    }

    const rawParas = customText
      .split(/\n{2,}|\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const customFallback = READER_CUSTOM_DEFAULTS[readerLanguage];
    return {
      key: `custom-text-${readerLanguage}`,
      title: customTitle.trim() || customFallback.title,
      subtitle: `Custom ${READER_LANGUAGE_BY_ID[readerLanguage].label} Input`,
      paragraphs:
        rawParas.length > 0
          ? rawParas.map((text) => ({ text }))
          : [{ text: customFallback.text.split('\n')[0] }],
    };
  }, [
    readerLanguage,
    sourceKind,
    selectedBuiltinId,
    selectedProjectObj,
    selectedBookObj,
    selectedChapterIdx,
    customTitle,
    customText,
  ]);

  useEffect(() => {
    if (prevDocKeyRef.current === null) {
      prevDocKeyRef.current = readerDoc.key;
      return;
    }
    if (prevDocKeyRef.current !== readerDoc.key) {
      prevDocKeyRef.current = readerDoc.key;
      stopAllPlayback(true);
      setCurrentParaIdx(0);
      setInteractiveParaIdx(null);
      setSearchQuery('');
      setSearchMatchCursor(0);
      setReaderError(null);
    }
  }, [readerDoc.key, stopAllPlayback]);

  useEffect(() => {
    if (!isPlaying || !autoScrollFollow) return;
    const el = paraRefs.current[currentParaIdx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isPlaying, autoScrollFollow, currentParaIdx, readerDoc.key]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const searchMatchIndices = useMemo(() => {
    if (!normalizedSearch) return [];
    const matches: number[] = [];
    readerDoc.paragraphs.forEach((p, idx) => {
      if (
        p.text.toLowerCase().includes(normalizedSearch) ||
        (p.heading && p.heading.toLowerCase().includes(normalizedSearch))
      ) {
        matches.push(idx);
      }
    });
    return matches;
  }, [readerDoc.paragraphs, normalizedSearch]);

  const jumpToSearchMatch = useCallback(
    (nextCursor: number) => {
      if (searchMatchIndices.length === 0) return;
      const safeCursor =
        ((nextCursor % searchMatchIndices.length) + searchMatchIndices.length) %
        searchMatchIndices.length;
      const targetParaIdx = searchMatchIndices[safeCursor];
      setSearchMatchCursor(safeCursor);
      setCurrentParaIdx(targetParaIdx);
      setInteractiveParaIdx(targetParaIdx);
      const el = paraRefs.current[targetParaIdx];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [searchMatchIndices]
  );

  const totalWords = useMemo(
    () => readerDoc.paragraphs.reduce((sum, p) => sum + countWords(p.text), 0),
    [readerDoc.paragraphs]
  );

  const resolvedCast = useMemo<CharacterVoiceProfile[]>(() => {
    const allTexts =
      sourceKind === 'book' && selectedBookObj
        ? selectedBookObj.chapters.flatMap((ch) =>
            ch.sections.flatMap((sec) => sec.paragraphs)
          )
        : readerDoc.paragraphs.map((p) => p.text);
    const seedCast =
      sourceKind === 'book'
        ? selectedBookObj?.characterCast ?? []
        : sourceKind === 'project'
          ? selectedProjectObj?.characterCast ?? []
          : [];
    const autoCast = extractCharacterCastFromTexts(
      allTexts,
      seedCast,
      settings.geminiVoiceName
    );
    return autoCast.map((ch) => castEdits[ch.id] ?? ch);
  }, [
    sourceKind,
    selectedBookObj,
    selectedProjectObj,
    readerDoc.paragraphs,
    settings.geminiVoiceName,
    castEdits,
  ]);

  const castSignature = useMemo(
    () =>
      `${settings.enableCharacterVoices !== false ? '1' : '0'}::${resolvedCast
        .map((c) => `${c.id}:${c.gender}:${c.ageGroup}:${c.voiceName}`)
        .join('|')}`,
    [settings.enableCharacterVoices, resolvedCast]
  );

  // Build per-chapter/per-part units + whole target for automatic Afaan Oromoo Audio & Video generation
  const autoMediaScope = useMemo<{
    units: OromoAutoUnit[];
    whole: {
      key: string;
      title: string;
      subtitle: string;
      fileSlug: string;
      unitCount: number;
      paragraphs: Array<{ heading?: string; text: string }>;
    } | null;
  }>(() => {
    const langLabel = READER_LANGUAGE_BY_ID[readerLanguage].label;
    if (sourceKind === 'book' && selectedBookObj && selectedBookObj.chapters.length > 0) {
      const prefix =
        readerLanguage === 'om' && selectedBookObj.language === 'om'
          ? selectedBookObj.id
          : `${selectedBookObj.id}::${readerLanguage}`;
      const bookSlug = slugifyFileName(selectedBookObj.title, `${readerLanguage}-book`);
      const units: OromoAutoUnit[] = selectedBookObj.chapters.map((ch, idx) => {
        const paras: Array<{ heading?: string; text: string }> = [];
        for (const sec of ch.sections) {
          sec.paragraphs.forEach((pText, pIdx) => {
            const trimmed = pText.trim();
            if (trimmed) {
              paras.push({
                heading: pIdx === 0 && sec.heading ? sec.heading : undefined,
                text: trimmed,
              });
            }
          });
        }
        const unitEstDurationSec = Math.max(
          2,
          paras.reduce(
            (sum, p) => sum + estimateDurationSeconds(p.text, readerLanguage, speed),
            0
          ) +
            (Math.max(0, paras.length - 1) * settings.pauseBetweenSegmentsMs) / 1000
        );
        return {
          key: `${prefix}::${ch.chapterNumber}`,
          shortLabel: `Ch. ${ch.chapterNumber}`,
          title: `${ch.chapterNumber}. ${ch.chapterTitle}`,
          subtitle: `${paras.length} paragraphs · ${langLabel}`,
          fileSlug: `${bookSlug}-ch${ch.chapterNumber}-${readerLanguage}`,
          paragraphs:
            paras.length > 0
              ? paras
              : [{ text: selectedBookObj.synopsis || selectedBookObj.promptInput }],
          chapterIdx: idx,
          estDurationSec: unitEstDurationSec,
        };
      });

      const allParas = units.flatMap((u) => u.paragraphs);
      const totalEstSec = units.reduce((sum, u) => sum + u.estDurationSec, 0);
      return {
        units,
        whole: {
          key: `${prefix}::__whole__`,
          title: `${selectedBookObj.title} — Whole Book (${units.length} Chapters)`,
          subtitle: `Complete ${langLabel} book audio & video (${allParas.length} passages · ${formatReaderDuration(totalEstSec)})`,
          fileSlug: `${bookSlug}-whole-book-${readerLanguage}`,
          unitCount: units.length,
          paragraphs: allParas,
        },
      };
    }

    if (sourceKind === 'builtin') {
      const passages = BUILTIN_PASSAGES_BY_LANGUAGE[readerLanguage];
      const prefix = `reader::${readerLanguage}::builtin-chapters`;
      const units: OromoAutoUnit[] = passages.map((passage, idx) => {
        const paras = passage.paragraphs.map((text) => ({ text }));
        const unitEstDurationSec = Math.max(
          2,
          paras.reduce(
            (sum, p) => sum + estimateDurationSeconds(p.text, readerLanguage, speed),
            0
          )
        );
        return {
          key: `reader::${readerLanguage}::builtin::${passage.id}::chapter`,
          shortLabel: `Ch. ${idx + 1}`,
          title: `${idx + 1}. ${passage.title}`,
          subtitle: `${passage.category} · ${paras.length} paragraphs · ${langLabel}`,
          fileSlug: slugifyFileName(passage.title, `${readerLanguage}-ch${idx + 1}`),
          paragraphs: paras,
          builtinId: passage.id,
          estDurationSec: unitEstDurationSec,
        };
      });
      const allParas = units.flatMap((u) => u.paragraphs);
      const totalEstSec = units.reduce((sum, u) => sum + u.estDurationSec, 0);
      return {
        units,
        whole: {
          key: `${prefix}::__whole__`,
          title: `${langLabel} Curated Chapters — Complete Collection (${units.length} Chapters)`,
          subtitle: `Complete ${langLabel} chapter-by-chapter audio & video (${formatReaderDuration(totalEstSec)})`,
          fileSlug: `${readerLanguage}-curated-collection`,
          unitCount: units.length,
          paragraphs: allParas,
        },
      };
    }

    // Uploaded docs or debounced custom text: keep whole chapter unbroken unless real chapter/section headings exist
    let collectionKey = '';
    let collectionTitle = '';
    let paragraphs: Array<{ heading?: string; text: string }> = [];

    if (sourceKind === 'project') {
      const proj = selectedProjectObj;
      if (!proj) {
        return { units: [], whole: null };
      }
      collectionKey = `reader::${readerLanguage}::project::${proj.id}`;
      collectionTitle = proj.title;
      paragraphs = proj.segments
        .map((s) => ({ heading: s.heading, text: s.text.trim() }))
        .filter((s) => s.text.length > 0);
    } else {
      const rawParas = debouncedCustom.text
        .split(/\n{2,}|\r?\n/)
        .map((p) => p.trim())
        .filter(Boolean);
      const cleanTitle =
        debouncedCustom.title.trim() || READER_CUSTOM_DEFAULTS[readerLanguage].title;
      collectionKey = `reader::${readerLanguage}::custom::${hashTextStable(`${cleanTitle}::${debouncedCustom.text}`)}`;
      collectionTitle = cleanTitle;
      paragraphs = rawParas.map((text) => ({ text }));
    }

    if (paragraphs.length === 0) {
      return { units: [], whole: null };
    }

    const headingGroups: Array<{
      title: string;
      startParaIdx: number;
      paragraphs: Array<{ heading?: string; text: string }>;
    }> = [];
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const explicitChapterMatch =
        !p.heading && /^(chapter|boqonnaa|kutaa|ምዕራፍ)\s+\d+/i.test(p.text)
          ? p.text.split('\n')[0].trim()
          : undefined;
      const groupTitle = p.heading || explicitChapterMatch;
      if (
        headingGroups.length === 0 ||
        (groupTitle && headingGroups[headingGroups.length - 1].title !== groupTitle)
      ) {
        headingGroups.push({
          title: groupTitle || collectionTitle,
          startParaIdx: i,
          paragraphs: [p],
        });
      } else {
        headingGroups[headingGroups.length - 1].paragraphs.push(p);
      }
    }

    const chapterGroups =
      headingGroups.length >= 2
        ? headingGroups
        : [{ title: collectionTitle, startParaIdx: 0, paragraphs }];

    const docSlug = slugifyFileName(collectionTitle, `${readerLanguage}-reader`);
    const units: OromoAutoUnit[] = chapterGroups.map((grp, idx) => {
      const chNum = idx + 1;
      const unitEstDurationSec = Math.max(
        2,
        grp.paragraphs.reduce(
          (sum, p) => sum + estimateDurationSeconds(p.text, readerLanguage, speed),
          0
        )
      );
      return {
        key: `${collectionKey}::chapter::${chNum}`,
        shortLabel: chapterGroups.length > 1 ? `Ch. ${chNum}` : 'Full Ch.',
        title: chapterGroups.length > 1 ? `${chNum}. ${grp.title}` : grp.title,
        subtitle: `${grp.paragraphs.length} paragraph${grp.paragraphs.length > 1 ? 's' : ''} · ${langLabel}`,
        fileSlug:
          chapterGroups.length > 1
            ? `${docSlug}-ch${chNum}-${readerLanguage}`
            : `${docSlug}-${readerLanguage}`,
        paragraphs: grp.paragraphs,
        projectId: sourceKind === 'project' ? selectedProjectId : undefined,
        startParaIdx: grp.startParaIdx,
        estDurationSec: unitEstDurationSec,
      };
    });

    return {
      units,
      whole: {
        key: `${collectionKey}::__whole__`,
        title: `${collectionTitle} — Complete ${sourceKind === 'project' ? 'Document' : 'Reading'}`,
        subtitle: `Complete unbroken ${langLabel} audio & video (${units.length} chapter${units.length > 1 ? 's' : ''})`,
        fileSlug: `${docSlug}-complete-${readerLanguage}`,
        unitCount: units.length,
        paragraphs,
      },
    };
  }, [
    readerLanguage,
    sourceKind,
    selectedBookObj,
    selectedProjectObj,
    selectedProjectId,
    debouncedCustom,
    speed,
    settings.pauseBetweenSegmentsMs,
  ]);

  const handleUpdateReaderCharacter = (
    charId: string,
    patch: Partial<Pick<CharacterVoiceProfile, 'gender' | 'ageGroup' | 'voiceName'>>
  ) => {
    const idx = resolvedCast.findIndex((c) => c.id === charId);
    if (idx < 0) return;
    const current = resolvedCast[idx];
    const nextGender = patch.gender ?? current.gender;
    const nextAge = patch.ageGroup ?? current.ageGroup;
    const personaChanged =
      (patch.gender !== undefined && patch.gender !== current.gender) ||
      (patch.ageGroup !== undefined && patch.ageGroup !== current.ageGroup);
    const spec = assignVoiceForPersona(
      nextGender,
      nextAge,
      idx,
      settings.geminiVoiceName
    );
    const updated: CharacterVoiceProfile = {
      ...current,
      gender: nextGender,
      ageGroup: nextAge,
      voiceName: patch.voiceName ?? (personaChanged ? spec.voiceName : current.voiceName),
      voiceStyle: personaChanged ? spec.voiceStyle : current.voiceStyle,
    };
    setCastEdits((prev) => ({ ...prev, [charId]: updated }));
  };

  const handleUpdateFixedSize = (patch: Partial<ChapterFixedSizeConfig>) => {
    onChangeSettings({
      ...settings,
      chapterFixedSize: {
        ...resolvedFixedSize,
        ...patch,
      },
    });
  };

  const handleClearScopeAutoMedia = useCallback(() => {
    if (!autoMediaScope.whole && autoMediaScope.units.length === 0) return;
    const targetKeys = new Set<string>(autoMediaScope.units.map((u) => u.key));
    if (autoMediaScope.whole) targetKeys.add(autoMediaScope.whole.key);

    workerAbortRef.current?.abort();
    setMediaMap((prev) => {
      const next: Record<string, AutoMediaEntry> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (targetKeys.has(k)) {
          if (v.audioUrl) URL.revokeObjectURL(v.audioUrl);
          if (v.mp3Url) URL.revokeObjectURL(v.mp3Url);
          if (v.videoUrl) URL.revokeObjectURL(v.videoUrl);
          if (v.mp4Url) URL.revokeObjectURL(v.mp4Url);
        } else {
          next[k] = v;
        }
      }
      return next;
    });
    setWorkerTick((t) => t + 1);
  }, [autoMediaScope, setMediaMap]);

  useEffect(() => {
    const isLow =
      (settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard')) === 'low';
    if (isLow && !pendingDownloadRef.current) {
      workerAbortRef.current?.abort();
    }
  }, [settings.dataUsageMode, settings.lowDataMode]);

  // Background auto-generator: automatically produces Afaan Oromoo Audio (.wav & .mp3) + Video (.webm & .mp4) + Subtitles (.srt)
  // for each individual chapter/part AND for the whole book/document with uniform fixed chapter sizing (paused in Low Data Mode).
  useEffect(() => {
    if (!autoGenerateMedia) return;
    if (!autoMediaScope.whole || autoMediaScope.units.length === 0) return;
    if (isWorkerRunningRef.current) return;

    const isLowData =
      (settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard')) === 'low';
    const wholeTarget = autoMediaScope.whole;
    const wholeKey = wholeTarget.key;

    const entryNeedsRender = (entry: AutoMediaEntry | undefined): boolean => {
      if (!entry) return true;
      if (entry.status === 'error') return false;
      if (entry.status !== 'ready') return true;
      if (!entry.mp3Blob || !entry.mp4Blob) return true;
      if (entry.fixedSizeSignature && entry.fixedSizeSignature !== fixedSizeSignature) {
        return true;
      }
      return false;
    };

    const findNextJob = ():
      | { kind: 'unit'; unit: OromoAutoUnit }
      | { kind: 'whole' }
      | null => {
      const priorityKey = priorityKeyRef.current;
      if (priorityKey && priorityKey !== wholeKey) {
        const prioUnit = autoMediaScope.units.find((u) => u.key === priorityKey);
        const prioEntry = mediaMapRef.current[priorityKey];
        if (prioUnit && entryNeedsRender(prioEntry)) {
          return { kind: 'unit', unit: prioUnit };
        }
      }

      if (priorityKey === wholeKey) {
        const wholeEntry = mediaMapRef.current[wholeKey];
        if (entryNeedsRender(wholeEntry)) {
          return { kind: 'whole' };
        }
      }

      if (isLowData || isPlaying || isLoadingClip) {
        return null;
      }

      const nextUnit = autoMediaScope.units.find((u) =>
        entryNeedsRender(mediaMapRef.current[u.key])
      );
      if (nextUnit) {
        return { kind: 'unit', unit: nextUnit };
      }

      const wholeEntry = mediaMapRef.current[wholeKey];
      const staleCount =
        wholeEntry &&
        wholeEntry.chapterCount !== undefined &&
        wholeEntry.chapterCount !== wholeTarget.unitCount;
      if (staleCount || entryNeedsRender(wholeEntry)) {
        return { kind: 'whole' };
      }
      return null;
    };

    const nextJob = findNextJob();
    if (!nextJob) return;

    const isWholeJob = nextJob.kind === 'whole';
    const jobKey = isWholeJob ? wholeKey : nextJob.unit.key;
    if (priorityKeyRef.current === jobKey) {
      priorityKeyRef.current = null;
    }

    const jobLang = readerLanguage;
    const jobLangLabel = READER_LANGUAGE_BY_ID[jobLang].label;
    const toSegments = (
      paras: Array<{ heading?: string; text: string }>,
      idPrefix: string
    ): SegmentItem[] =>
      paras
        .filter((p) => p.text.trim().length > 0)
        .map((p, idx) => ({
          id: `${idPrefix}_${idx}`,
          index: idx + 1,
          heading: p.heading,
          text: p.text,
          language: jobLang,
          confidence: 1,
          phoneticText: buildPhoneticText(p.text, jobLang),
          wordCount: countWords(p.text),
          estimatedDurationSec: estimateDurationSeconds(p.text, jobLang, speed),
        }));

    const targetParagraphs = isWholeJob
      ? wholeTarget.paragraphs
      : nextJob.unit.paragraphs;
    const segments = toSegments(targetParagraphs, isWholeJob ? `${jobLang}_whole` : `${jobLang}_unit`);
    const targetTitle = isWholeJob ? wholeTarget.title : nextJob.unit.title;
    const fileSlug = isWholeJob ? wholeTarget.fileSlug : nextJob.unit.fileSlug;

    if (segments.length === 0) {
      setMediaMap((prev) => ({
        ...prev,
        [jobKey]: {
          status: 'error',
          progressPct: 0,
          statusLabel: 'No readable text',
          languageLabel: jobLangLabel,
          chapterCount: wholeTarget.unitCount,
          error: `Section contains no ${jobLangLabel} text.`,
        },
      }));
      return;
    }

    const now = new Date().toISOString();
    const jobProject: DocumentProject = {
      id: `reader_auto_${Date.now().toString(36)}`,
      title: targetTitle,
      sourceFileName: `${fileSlug}.txt`,
      sourceFileSize: segments.reduce((sum, s) => sum + s.text.length, 0),
      sourceFormat: 'manual',
      createdAt: now,
      updatedAt: now,
      primaryLanguage: jobLang,
      segments,
      characterCast: resolvedCast,
    };

    const resolvedTone = settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET;
    const jobSettings: ExportSettings = {
      ...settings,
      oromoTonePreset: resolvedTone,
      speechRate: speed,
      geminiNarrationStyle: buildReaderSpeechStyle(jobLang, resolvedTone),
    };

    const exactByteLock = resolvedFixedSize.enabled && resolvedFixedSize.mode === 'exact-lock';
    const multiplier = isWholeJob ? Math.max(1, wholeTarget.unitCount) : 1;
    const targetAudioBytes = resolvedFixedSize.enabled
      ? mbToBytes(resolvedFixedSize.audioTargetMb * multiplier)
      : undefined;
    const targetVideoBytes = resolvedFixedSize.enabled
      ? mbToBytes(resolvedFixedSize.videoTargetMb * multiplier)
      : undefined;

    const controller = new AbortController();
    workerAbortRef.current = controller;
    isWorkerRunningRef.current = true;

    const updateEntry = (patch: Partial<AutoMediaEntry>) => {
      setMediaMap((prev) => {
        const current = prev[jobKey] ?? {
          status: 'queued',
          progressPct: 0,
          statusLabel: 'Preparing...',
          languageLabel: jobLangLabel,
        };
        if (patch.audioUrl && current.audioUrl && current.audioUrl !== patch.audioUrl) {
          URL.revokeObjectURL(current.audioUrl);
        }
        if (patch.mp3Url && current.mp3Url && current.mp3Url !== patch.mp3Url) {
          URL.revokeObjectURL(current.mp3Url);
        }
        if (patch.videoUrl && current.videoUrl && current.videoUrl !== patch.videoUrl) {
          URL.revokeObjectURL(current.videoUrl);
        }
        if (patch.mp4Url && current.mp4Url && current.mp4Url !== patch.mp4Url) {
          URL.revokeObjectURL(current.mp4Url);
        }
        return {
          ...prev,
          [jobKey]: { ...current, ...patch },
        };
      });
    };

    void (async () => {
      try {
        const existingEntry = mediaMapRef.current[jobKey];
        let renderedAudio: RenderedAudioResult | null = null;

        if (existingEntry?.audioBlob && existingEntry.segmentTimings && existingEntry.audioDurationSec) {
          try {
            renderedAudio = await wavBlobToRenderedResult(
              existingEntry.audioBlob,
              existingEntry.segmentTimings,
              existingEntry.audioDurationSec
            );
          } catch {
            renderedAudio = null;
          }
        }

        if (!renderedAudio) {
          updateEntry({
            status: 'audio',
            progressPct: 8,
            statusLabel: isWholeJob
              ? `Combining whole ${jobLangLabel} audio...`
              : `Generating ${jobLangLabel} audio...`,
            chapterCount: wholeTarget.unitCount,
          });

          if (isWholeJob) {
            const unitInputs = autoMediaScope.units.map((u, uIdx) => {
              const uEntry = mediaMapRef.current[u.key];
              return {
                wavBlob: uEntry?.audioBlob,
                segments: toSegments(u.paragraphs, `${jobLang}_u${uIdx}`),
                segmentTimings: uEntry?.segmentTimings,
              };
            });

            if (unitInputs.every((u) => Boolean(u.wavBlob))) {
              renderedAudio = await combineChapterAudioEntriesToWholeBook(
                unitInputs.map((u) => ({
                  wavBlob: u.wavBlob as Blob,
                  segments: u.segments,
                  segmentTimings: u.segmentTimings,
                })),
                jobProject.segments,
                jobSettings,
                (pct, label) => {
                  updateEntry({
                    status: 'audio',
                    progressPct: Math.max(8, Math.round(pct * 0.35)),
                    statusLabel: label,
                  });
                }
              );
            }
          }

          if (!renderedAudio) {
            const useGemini = engine === 'gemini';
            if (useGemini) {
              try {
                renderedAudio = await renderGeminiTtsAudio(
                  jobProject.segments,
                  jobSettings,
                  (pct, label) => {
                    updateEntry({
                      status: 'audio',
                      progressPct: Math.max(8, Math.round(pct * 0.35)),
                      statusLabel: label,
                    });
                  },
                  controller.signal,
                  resolvedCast
                );
              } catch (gemErr) {
                if (controller.signal.aborted) throw gemErr;
                renderedAudio = await renderOfflineFormantAudio(
                  jobProject.segments,
                  jobSettings,
                  (pct, label) => {
                    updateEntry({
                      status: 'audio',
                      progressPct: Math.max(8, Math.round(pct * 0.35)),
                      statusLabel: label,
                    });
                  },
                  resolvedCast
                );
              }
            } else {
              renderedAudio = await renderOfflineFormantAudio(
                jobProject.segments,
                jobSettings,
                (pct, label) => {
                  updateEntry({
                    status: 'audio',
                    progressPct: Math.max(8, Math.round(pct * 0.35)),
                    statusLabel: label,
                  });
                },
                resolvedCast
              );
            }
          }
        }

        if (controller.signal.aborted) return;

        // 1. Fixed-Size WAV & MP3 Encoding
        updateEntry({
          status: 'audio',
          progressPct: 38,
          statusLabel: 'Encoding fixed-size MP3 & WAV...',
        });

        const fixedWav = resolvedFixedSize.enabled
          ? await encodeAudioBufferToFixedSizeWav(renderedAudio, {
              targetSizeBytes: targetAudioBytes,
              exactByteLock,
            })
          : {
              wavBlob: renderedAudio.wavBlob,
              sampleRate: renderedAudio.sampleRate ?? renderedAudio.audioBuffer.sampleRate,
              actualBytes: renderedAudio.wavBlob.size,
              exactLocked: false,
            };

        const mp3Res = await encodeAudioBufferToFixedSizeMp3(renderedAudio, {
          targetSizeBytes: targetAudioBytes,
          exactByteLock,
        });

        if (controller.signal.aborted) return;

        const audioFileName = `${fileSlug}.wav`;
        const mp3FileName = `${fileSlug}.mp3`;
        const srtText = generateSrtSubtitles(jobProject, renderedAudio.segmentTimings);

        await Promise.all([
          saveExportedFileToLocalStore({
            title: `${targetTitle} (WAV Audio)`,
            fileName: audioFileName,
            kind: 'audio',
            mimeType: 'audio/wav',
            blob: fixedWav.wavBlob,
            durationSec: renderedAudio.durationSec,
          }),
          saveExportedFileToLocalStore({
            title: `${targetTitle} (MP3 Audio)`,
            fileName: mp3FileName,
            kind: 'audio',
            mimeType: 'audio/mpeg',
            blob: mp3Res.mp3Blob,
            durationSec: renderedAudio.durationSec,
          }),
        ]);
        onSavedToLocalStore();

        const audioUrl = URL.createObjectURL(fixedWav.wavBlob);
        const mp3Url = URL.createObjectURL(mp3Res.mp3Blob);
        if (onArtifactCreated) {
          onArtifactCreated({
            id: `om_auto_mp3_${Date.now().toString(36)}`,
            kind: 'audio',
            fileName: mp3FileName,
            mimeType: 'audio/mpeg',
            blobUrl: URL.createObjectURL(mp3Res.mp3Blob),
            sizeBytes: mp3Res.mp3Blob.size,
            durationSec: renderedAudio.durationSec,
            createdAt: new Date().toISOString(),
          });
        }

        updateEntry({
          status: 'video',
          progressPct: 48,
          statusLabel: 'Encoding WebM & MP4 video...',
          chapterCount: wholeTarget.unitCount,
          audioBlob: fixedWav.wavBlob,
          audioUrl,
          audioFileName,
          audioDurationSec: renderedAudio.durationSec,
          mp3Blob: mp3Res.mp3Blob,
          mp3Url,
          mp3FileName,
          mp3BitrateKbps: mp3Res.bitrateKbps,
          segmentTimings: renderedAudio.segmentTimings,
          srtText,
        });

        if (pendingDownloadRef.current?.key === jobKey) {
          if (pendingDownloadRef.current.kind === 'wav') {
            triggerLocalFileDownload(fixedWav.wavBlob, audioFileName);
            if (mountedRef.current) setPendingAutoDownload(null);
          } else if (pendingDownloadRef.current.kind === 'mp3') {
            triggerLocalFileDownload(mp3Res.mp3Blob, mp3FileName);
            if (mountedRef.current) setPendingAutoDownload(null);
          }
        }

        // 2. Render WebM & MP4 Video
        const videoResult = await renderProjectToVideoBlob(
          jobProject,
          jobSettings,
          renderedAudio,
          (pct, label) => {
            updateEntry({
              status: 'video',
              progressPct: 48 + Math.round(pct * 0.28),
              statusLabel: label,
            });
          },
          controller.signal,
          sharedAudioCtxRef.current ?? undefined,
          { targetSizeBytes: targetVideoBytes, exactByteLock }
        );

        if (controller.signal.aborted) return;

        const videoExt = videoResult.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const videoFileName = `${fileSlug}.${videoExt}`;
        const videoUrl = URL.createObjectURL(videoResult.videoBlob);

        if (
          pendingDownloadRef.current?.key === jobKey &&
          pendingDownloadRef.current.kind === 'webm'
        ) {
          triggerLocalFileDownload(videoResult.videoBlob, videoFileName);
          if (mountedRef.current) setPendingAutoDownload(null);
        }

        const mp4Result = await renderProjectToMp4Blob(
          jobProject,
          jobSettings,
          renderedAudio,
          (pct, label) => {
            updateEntry({
              status: 'video',
              progressPct: 76 + Math.round(pct * 0.24),
              statusLabel: label,
            });
          },
          controller.signal,
          sharedAudioCtxRef.current ?? undefined,
          { targetSizeBytes: targetVideoBytes, exactByteLock },
          videoResult.mimeType.includes('webm') ? videoResult.videoBlob : undefined
        );

        if (controller.signal.aborted) return;

        const mp4FileName = `${fileSlug}.mp4`;
        const mp4Url = URL.createObjectURL(mp4Result.videoBlob);

        await Promise.all([
          saveExportedFileToLocalStore({
            title: `${targetTitle} (WebM Video)`,
            fileName: videoFileName,
            kind: 'video',
            mimeType: videoResult.mimeType,
            blob: videoResult.videoBlob,
            durationSec: videoResult.durationSec,
          }),
          saveExportedFileToLocalStore({
            title: `${targetTitle} (MP4 Video)`,
            fileName: mp4FileName,
            kind: 'video',
            mimeType: 'video/mp4',
            blob: mp4Result.videoBlob,
            durationSec: mp4Result.durationSec,
          }),
        ]);
        onSavedToLocalStore();

        if (onArtifactCreated) {
          onArtifactCreated({
            id: `om_auto_mp4_${Date.now().toString(36)}`,
            kind: 'video',
            fileName: mp4FileName,
            mimeType: 'video/mp4',
            blobUrl: URL.createObjectURL(mp4Result.videoBlob),
            sizeBytes: mp4Result.videoBlob.size,
            durationSec: mp4Result.durationSec,
            createdAt: new Date().toISOString(),
          });
        }

        updateEntry({
          status: 'ready',
          progressPct: 100,
          statusLabel: 'MP3, WAV, MP4 & WebM ready',
          chapterCount: wholeTarget.unitCount,
          videoBlob: videoResult.videoBlob,
          videoUrl,
          videoMimeType: videoResult.mimeType,
          videoFileName,
          videoDurationSec: videoResult.durationSec,
          mp4Blob: mp4Result.videoBlob,
          mp4Url,
          mp4FileName,
          mp4VideoBitrateKbps: mp4Result.videoBitrateKbps,
          fixedSizeSignature,
        });

        if (
          pendingDownloadRef.current?.key === jobKey &&
          pendingDownloadRef.current.kind === 'mp4'
        ) {
          triggerLocalFileDownload(mp4Result.videoBlob, mp4FileName);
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
            error: err instanceof Error ? err.message : 'Auto media failed',
          });
          if (pendingDownloadRef.current?.key === jobKey) {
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
    autoGenerateMedia,
    autoMediaScope,
    readerLanguage,
    workerTick,
    settings,
    speed,
    engine,
    resolvedCast,
    resolvedFixedSize,
    fixedSizeSignature,
    onArtifactCreated,
    onSavedToLocalStore,
    setMediaMap,
    isPlaying,
    isLoadingClip,
  ]);

  const handleRequestAutoMediaDownload = (
    targetKey: string,
    kind: ChapterDownloadFormat
  ) => {
    ensureAudioCtxUnlocked();
    const existing = mediaMap[targetKey];
    const sigMatches =
      !existing?.fixedSizeSignature || existing.fixedSizeSignature === fixedSizeSignature;

    if (kind === 'wav' && existing?.audioBlob && existing.audioFileName && sigMatches) {
      triggerLocalFileDownload(existing.audioBlob, existing.audioFileName);
      return;
    }
    if (kind === 'mp3' && existing?.mp3Blob && existing.mp3FileName && sigMatches) {
      triggerLocalFileDownload(existing.mp3Blob, existing.mp3FileName);
      return;
    }
    if (kind === 'webm' && existing?.videoBlob && existing.videoFileName && sigMatches) {
      triggerLocalFileDownload(existing.videoBlob, existing.videoFileName);
      return;
    }
    if (kind === 'mp4' && existing?.mp4Blob && existing.mp4FileName && sigMatches) {
      triggerLocalFileDownload(existing.mp4Blob, existing.mp4FileName);
      return;
    }

    priorityKeyRef.current = targetKey;
    setPendingAutoDownload({ key: targetKey, kind });
    if (!autoGenerateMedia) {
      setAutoGenerateMedia(true);
    }
    if (existing?.status === 'error' || !sigMatches) {
      setMediaMap((prev) => {
        const copy = { ...prev };
        delete copy[targetKey];
        return copy;
      });
    }
    setWorkerTick((t) => t + 1);
  };

  const handleDownloadUnitSrt = (
    title: string,
    fileSlug: string,
    paragraphs: Array<{ heading?: string; text: string }>,
    key: string,
    format: 'srt' | 'vtt' = 'srt'
  ) => {
    const segs: SegmentItem[] = paragraphs
      .filter((p) => p.text.trim().length > 0)
      .map((p, idx) => ({
        id: `sub_${idx}`,
        index: idx + 1,
        heading: p.heading,
        text: p.text,
        language: readerLanguage,
        confidence: 1,
        phoneticText: buildPhoneticText(p.text, readerLanguage),
        wordCount: countWords(p.text),
        estimatedDurationSec: estimateDurationSeconds(p.text, readerLanguage, speed),
      }));
    const existing = mediaMap[key];
    const timings =
      existing?.segmentTimings && existing.segmentTimings.length === segs.length
        ? existing.segmentTimings
        : buildFallbackSegmentTimings(
            segs,
            speed,
            settings.pauseBetweenSegmentsMs,
            settings.includeTitleCard
          );
    const fakeProj: DocumentProject = {
      id: `sub_${key}`,
      title,
      sourceFileName: `${fileSlug}.txt`,
      sourceFileSize: 0,
      sourceFormat: 'manual',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      primaryLanguage: readerLanguage,
      segments: segs,
    };
    const subContent =
      format === 'vtt'
        ? generateVttSubtitles(fakeProj, timings)
        : generateSrtSubtitles(fakeProj, timings);
    const mime = format === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8';
    triggerLocalFileDownload(new Blob([subContent], { type: mime }), `${fileSlug}.${format}`);
  };

  const handleDownloadAllChaptersZip = async (bundleFormat: 'mp3' | 'mp4' | 'both') => {
    if (batchExportState.active || autoMediaScope.units.length === 0) return;
    setReaderError(null);
    setBatchExportState({
      active: true,
      pct: 2,
      label: `Preparing ${autoMediaScope.units.length} chapters for ZIP package...`,
    });

    const controller = new AbortController();
    exportAbortRef.current = controller;
    const exactByteLock = resolvedFixedSize.enabled && resolvedFixedSize.mode === 'exact-lock';
    const targetAudioBytes = resolvedFixedSize.enabled
      ? mbToBytes(resolvedFixedSize.audioTargetMb)
      : undefined;
    const targetVideoBytes = resolvedFixedSize.enabled
      ? mbToBytes(resolvedFixedSize.videoTargetMb)
      : undefined;
    const zipLang = readerLanguage;
    const zipLangLabel = READER_LANGUAGE_BY_ID[zipLang].label;

    try {
      const zip = new JSZip();
      const totalUnits = autoMediaScope.units.length;
      const manifestLines: string[] = [
        `Qubee & Fidel Studio — ${zipLangLabel} Chapter Media Archive`,
        `Fixed Chapter Size Mode: ${resolvedFixedSize.enabled ? `${resolvedFixedSize.mode} (Audio ${resolvedFixedSize.audioTargetMb} MB, Video ${resolvedFixedSize.videoTargetMb} MB)` : 'Auto / Uncapped'}`,
        '',
      ];

      for (let idx = 0; idx < totalUnits; idx++) {
        if (controller.signal.aborted) throw new Error('Batch ZIP export cancelled.');
        const unit = autoMediaScope.units[idx];
        const existing = mediaMapRef.current[unit.key];
        const sigMatches =
          !existing?.fixedSizeSignature || existing.fixedSizeSignature === fixedSizeSignature;

        let mp3Blob = sigMatches ? existing?.mp3Blob : undefined;
        let wavBlob = sigMatches ? existing?.audioBlob : undefined;
        let mp4Blob = sigMatches ? existing?.mp4Blob : undefined;
        let segmentTimings = existing?.segmentTimings;

        const segs: SegmentItem[] = unit.paragraphs
          .filter((p) => p.text.trim().length > 0)
          .map((p, sIdx) => ({
            id: `zip_${idx}_${sIdx}`,
            index: sIdx + 1,
            heading: p.heading,
            text: p.text,
            language: zipLang,
            confidence: 1,
            phoneticText: buildPhoneticText(p.text, zipLang),
            wordCount: countWords(p.text),
            estimatedDurationSec: estimateDurationSeconds(p.text, zipLang, speed),
          }));

        const unitProj: DocumentProject = {
          id: `zip_proj_${idx}`,
          title: unit.title,
          sourceFileName: `${unit.fileSlug}.txt`,
          sourceFileSize: 0,
          sourceFormat: 'manual',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          primaryLanguage: zipLang,
          segments: segs,
          characterCast: resolvedCast,
        };
        const resolvedTone = settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET;
        const unitSettings: ExportSettings = {
          ...settings,
          oromoTonePreset: resolvedTone,
          speechRate: speed,
          geminiNarrationStyle: buildReaderSpeechStyle(zipLang, resolvedTone),
        };

        let renderedAudio: RenderedAudioResult | null = null;
        const needAudio = !wavBlob || ((bundleFormat === 'mp3' || bundleFormat === 'both') && !mp3Blob);
        const needVideo = (bundleFormat === 'mp4' || bundleFormat === 'both') && !mp4Blob;

        if (wavBlob && segmentTimings && (needAudio || needVideo)) {
          try {
            renderedAudio = await wavBlobToRenderedResult(wavBlob, segmentTimings);
          } catch {
            renderedAudio = null;
          }
        }

        if (!renderedAudio && (needAudio || needVideo)) {
          setBatchExportState({
            active: true,
            pct: Math.round((idx / totalUnits) * 100),
            label: `Chapter ${idx + 1}/${totalUnits}: Synthesizing ${zipLangLabel} voice...`,
          });
          renderedAudio =
            engine === 'gemini'
              ? await renderGeminiTtsAudio(
                  segs,
                  unitSettings,
                  undefined,
                  controller.signal,
                  resolvedCast
                ).catch(() =>
                  renderOfflineFormantAudio(segs, unitSettings, undefined, resolvedCast)
                )
              : await renderOfflineFormantAudio(segs, unitSettings, undefined, resolvedCast);
          segmentTimings = renderedAudio.segmentTimings;
        }

        if (renderedAudio && (!wavBlob || !sigMatches)) {
          const fw = resolvedFixedSize.enabled
            ? await encodeAudioBufferToFixedSizeWav(renderedAudio, {
                targetSizeBytes: targetAudioBytes,
                exactByteLock,
              })
            : { wavBlob: renderedAudio.wavBlob };
          wavBlob = fw.wavBlob;
        }

        if (renderedAudio && (!mp3Blob || !sigMatches)) {
          setBatchExportState({
            active: true,
            pct: Math.round(((idx + 0.35) / totalUnits) * 100),
            label: `Chapter ${idx + 1}/${totalUnits}: Encoding fixed-size MP3...`,
          });
          const mp3Res = await encodeAudioBufferToFixedSizeMp3(renderedAudio, {
            targetSizeBytes: targetAudioBytes,
            exactByteLock,
          });
          mp3Blob = mp3Res.mp3Blob;
        }

        if (needVideo && renderedAudio) {
          setBatchExportState({
            active: true,
            pct: Math.round(((idx + 0.65) / totalUnits) * 100),
            label: `Chapter ${idx + 1}/${totalUnits}: Encoding fixed-size MP4...`,
          });
          const mp4Res = await renderProjectToMp4Blob(
            unitProj,
            unitSettings,
            renderedAudio,
            undefined,
            controller.signal,
            sharedAudioCtxRef.current ?? undefined,
            { targetSizeBytes: targetVideoBytes, exactByteLock }
          );
          mp4Blob = mp4Res.videoBlob;
        }

        if ((bundleFormat === 'mp3' || bundleFormat === 'both') && mp3Blob) {
          zip.file(`mp3/${unit.fileSlug}.mp3`, mp3Blob);
        }
        if ((bundleFormat === 'mp4' || bundleFormat === 'both') && mp4Blob) {
          zip.file(`mp4/${unit.fileSlug}.mp4`, mp4Blob);
        }
        if (wavBlob && bundleFormat === 'both') {
          zip.file(`wav/${unit.fileSlug}.wav`, wavBlob);
        }
        const srtStr = generateSrtSubtitles(
          unitProj,
          segmentTimings ??
            buildFallbackSegmentTimings(
              segs,
              speed,
              settings.pauseBetweenSegmentsMs,
              settings.includeTitleCard
            )
        );
        zip.file(`subtitles/${unit.fileSlug}.srt`, srtStr);

        manifestLines.push(
          `${unit.shortLabel}: ${unit.title} | MP3=${mp3Blob ? formatReaderBytes(mp3Blob.size) : 'n/a'} | MP4=${mp4Blob ? formatReaderBytes(mp4Blob.size) : 'n/a'}`
        );
      }

      zip.file('CHAPTER_SIZES.txt', manifestLines.join('\n'));
      setBatchExportState({ active: true, pct: 95, label: 'Packaging chapter ZIP archive...' });
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = `${autoMediaScope.whole?.fileSlug || `${zipLang}-chapters`}-${bundleFormat}.zip`;
      triggerLocalFileDownload(zipBlob, zipName);
      setExportStatus(`Downloaded ${zipName} (${formatReaderBytes(zipBlob.size)})`);
    } catch (err) {
      setReaderError(err instanceof Error ? err.message : 'Chapter ZIP export failed.');
    } finally {
      exportAbortRef.current = null;
      setBatchExportState({ active: false, pct: 0, label: '' });
    }
  };

  const advanceNextChapterOrStop = useCallback(() => {
    if (!autoAdvanceRef.current) {
      setIsPlaying(false);
      setActiveSpeakerLabel(null);
      setMediaSessionHandlers(readerDoc.title, readerDoc.subtitle, 'none');
      return;
    }

    const lang = readerLanguageRef.current;
    const activeBk = selectedBookRef.current;
    if (sourceKindRef.current === 'book' && activeBk && activeBk.chapters.length > 0) {
      if (autoAdvanceChapterRef.current && selectedChapterIdxRef.current + 1 < activeBk.chapters.length) {
        const nextChIdx = selectedChapterIdxRef.current + 1;
        const nextChNum = activeBk.chapters[nextChIdx].chapterNumber;
        setSelectedChapterIdx(nextChIdx);
        setQueuedPlayRequest({
          targetKey: `book-${lang}-${activeBk.id}-ch-${nextChNum}`,
          startIdx: 0,
          nonce: Date.now(),
        });
        return;
      }
      if (loopContinuousRef.current) {
        const targetIdx = autoAdvanceChapterRef.current ? 0 : selectedChapterIdxRef.current;
        const ch = activeBk.chapters[targetIdx];
        if (ch) {
          setSelectedChapterIdx(targetIdx);
          setQueuedPlayRequest({
            targetKey: `book-${lang}-${activeBk.id}-ch-${ch.chapterNumber}`,
            startIdx: 0,
            nonce: Date.now(),
          });
          return;
        }
      }
    } else if (sourceKindRef.current === 'builtin') {
      const passages = BUILTIN_PASSAGES_BY_LANGUAGE[lang];
      const idx = passages.findIndex((p) => p.id === selectedBuiltinIdRef.current);
      if (autoAdvanceChapterRef.current && idx >= 0 && idx + 1 < passages.length) {
        const nextPassage = passages[idx + 1];
        setSelectedBuiltinId(nextPassage.id);
        setQueuedPlayRequest({
          targetKey: `builtin-${lang}-${nextPassage.id}`,
          startIdx: 0,
          nonce: Date.now(),
        });
        return;
      }
      if (loopContinuousRef.current) {
        const targetPassage = autoAdvanceChapterRef.current
          ? passages[0]
          : passages[Math.max(0, idx)];
        setSelectedBuiltinId(targetPassage.id);
        setQueuedPlayRequest({
          targetKey: `builtin-${lang}-${targetPassage.id}`,
          startIdx: 0,
          nonce: Date.now(),
        });
        return;
      }
    } else if (sourceKindRef.current === 'project' && visibleProjectsRef.current.length > 1) {
      const projList = visibleProjectsRef.current;
      const idx = projList.findIndex((p) => p.id === selectedProjectIdRef.current);
      if (autoAdvanceChapterRef.current && idx >= 0 && idx + 1 < projList.length) {
        const nextProj = projList[idx + 1];
        setSelectedProjectId(nextProj.id);
        setQueuedPlayRequest({
          targetKey: `project-${lang}-${nextProj.id}`,
          startIdx: 0,
          nonce: Date.now(),
        });
        return;
      }
      if (loopContinuousRef.current) {
        const targetProj = autoAdvanceChapterRef.current
          ? projList[0]
          : projList[Math.max(0, idx)];
        setSelectedProjectId(targetProj.id);
        setQueuedPlayRequest({
          targetKey: `project-${lang}-${targetProj.id}`,
          startIdx: 0,
          nonce: Date.now(),
        });
        return;
      }
    } else if (loopContinuousRef.current) {
      setQueuedPlayRequest({
        targetKey: '__any__',
        startIdx: 0,
        nonce: Date.now(),
      });
      return;
    }

    setIsPlaying(false);
    setActiveSpeakerLabel(null);
    setPlaybackProgress({ elapsedSec: 0, durationSec: 0 });
    setMediaSessionHandlers(readerDoc.title, readerDoc.subtitle, 'none');
  }, [readerDoc.title, readerDoc.subtitle]);

  const navigateChapter = useCallback(
    (delta: -1 | 1, autoStart = isPlaying) => {
      const lang = readerLanguageRef.current;
      if (sourceKindRef.current === 'book' && selectedBookRef.current) {
        const bk = selectedBookRef.current;
        const nextIdx = selectedChapterIdxRef.current + delta;
        if (nextIdx < 0 || nextIdx >= bk.chapters.length) return;
        const ch = bk.chapters[nextIdx];
        if (!ch) return;
        stopAllPlayback(true);
        setSelectedChapterIdx(nextIdx);
        setCurrentParaIdx(0);
        if (autoStart) {
          ensureAudioCtxUnlocked();
          activatePhoneSpeakerSession(`${bk.title} — Ch. ${ch.chapterNumber}`);
          setQueuedPlayRequest({
            targetKey: `book-${lang}-${bk.id}-ch-${ch.chapterNumber}`,
            startIdx: 0,
            nonce: Date.now(),
          });
        }
        return;
      }

      if (sourceKindRef.current === 'builtin') {
        const passages = BUILTIN_PASSAGES_BY_LANGUAGE[lang];
        const idx = passages.findIndex((p) => p.id === selectedBuiltinIdRef.current);
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= passages.length) return;
        const nextPassage = passages[nextIdx];
        stopAllPlayback(true);
        setSelectedBuiltinId(nextPassage.id);
        setCurrentParaIdx(0);
        if (autoStart) {
          ensureAudioCtxUnlocked();
          activatePhoneSpeakerSession(nextPassage.title);
          setQueuedPlayRequest({
            targetKey: `builtin-${lang}-${nextPassage.id}`,
            startIdx: 0,
            nonce: Date.now(),
          });
        }
        return;
      }

      if (sourceKindRef.current === 'project' && visibleProjectsRef.current.length > 1) {
        const projList = visibleProjectsRef.current;
        const idx = projList.findIndex((p) => p.id === selectedProjectIdRef.current);
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= projList.length) return;
        const nextProj = projList[nextIdx];
        stopAllPlayback(true);
        setSelectedProjectId(nextProj.id);
        setCurrentParaIdx(0);
        if (autoStart) {
          ensureAudioCtxUnlocked();
          activatePhoneSpeakerSession(nextProj.title);
          setQueuedPlayRequest({
            targetKey: `project-${lang}-${nextProj.id}`,
            startIdx: 0,
            nonce: Date.now(),
          });
        }
      }
    },
    [isPlaying, stopAllPlayback, ensureAudioCtxUnlocked]
  );

  const playContinuousChapter = useCallback(
    async (startParaIdx = 0, seekOffsetOverrideSec?: number) => {
      const paragraphs = readerDoc.paragraphs.filter((p) => p.text.trim().length > 0);
      if (paragraphs.length === 0) return;
      const safeStartIdx = Math.max(0, Math.min(startParaIdx, paragraphs.length - 1));
      const lang = readerLanguageRef.current;
      const isLowData =
        (settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard')) === 'low';
      const resolvedTone = settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET;
      const chapterCacheKey = `${readerDoc.key}::${lang}::${settings.geminiVoiceName}::${resolvedTone}::${castSignature}::${isLowData ? 'ld1' : 'ld0'}`;

      // Fast resume in place if paused inside the same unbroken chapter or progressive batch stream
      const canResumePaused =
        engine === 'gemini' &&
        seekOffsetOverrideSec === undefined &&
        activeChapterPlaybackRef.current?.docKey === readerDoc.key &&
        activeChapterPlaybackRef.current?.cacheKey.startsWith(chapterCacheKey) &&
        pausedOffsetRef.current > 0.2;

      const effectiveSeekOffset = canResumePaused ? pausedOffsetRef.current : seekOffsetOverrideSec;
      const resumeBatchStartIdx =
        canResumePaused && activeChapterPlaybackRef.current?.startParaIdx !== undefined
          ? activeChapterPlaybackRef.current.startParaIdx
          : safeStartIdx;

      if (!canResumePaused) {
        stopAllPlayback(true);
      } else {
        playbackSessionRef.current += 1;
        if (karaokeRafRef.current !== null) {
          window.cancelAnimationFrame(karaokeRafRef.current);
          karaokeRafRef.current = null;
        }
      }

      const session = playbackSessionRef.current;
      setReaderError(null);
      if (!canResumePaused) {
        setCurrentParaIdx(safeStartIdx);
      }
      setIsPlaying(true);

      if (engine === 'browser') {
        const sliceSegs: SegmentItem[] = paragraphs
          .slice(safeStartIdx)
          .map((p, offset) => ({
            id: `${lang}_reader_${safeStartIdx + offset}`,
            index: safeStartIdx + offset + 1,
            heading: p.heading,
            text: p.text,
            language: lang,
            confidence: 1,
            phoneticText: buildPhoneticText(p.text, lang),
            wordCount: countWords(p.text),
            estimatedDurationSec: estimateDurationSeconds(p.text, lang, speedRef.current),
          }));

        const localSettings: ExportSettings = {
          ...settings,
          speechRate: speedRef.current,
          pauseBetweenSegmentsMs: Math.min(180, settings.pauseBetweenSegmentsMs),
        };

        stopBrowserTtsRef.current = speakSegmentsWithBrowserTts(
          sliceSegs,
          localSettings,
          preferredVoices,
          {
            onSegmentStart: (offset) => {
              if (playbackSessionRef.current !== session) return;
              setCurrentParaIdx(safeStartIdx + offset);
            },
            onTurnStart: (_segIdx, turn) => {
              if (playbackSessionRef.current !== session) return;
              setActiveSpeakerLabel(
                turn.isNarrator
                  ? 'Narrator'
                  : `${turn.speakerName} (${formatCharacterBadge(turn.gender, turn.ageGroup)})`
              );
            },
            onComplete: () => {
              if (playbackSessionRef.current !== session) return;
              advanceNextChapterOrStop();
            },
            onError: (msg) => {
              if (playbackSessionRef.current !== session) return;
              setIsPlaying(false);
              setActiveSpeakerLabel(null);
              setReaderError(msg);
            },
          },
          resolvedCast
        );
        return;
      }

      activatePhoneSpeakerSession(readerDoc.title);
      const chapterSettings: ExportSettings = {
        ...settings,
        oromoTonePreset: resolvedTone,
        speechRate: speedRef.current,
        geminiNarrationStyle: buildReaderSpeechStyle(lang, resolvedTone),
      };

      const toChapterSegments = (
        srcParas: Array<{ heading?: string; text: string }>,
        segLang: ReaderLanguageChoice,
        prefix: string
      ): SegmentItem[] =>
        srcParas
          .filter((p) => p.text.trim().length > 0)
          .map((p, idx) => ({
            id: `${segLang}_${prefix}_${idx}`,
            index: idx + 1,
            heading: p.heading,
            text: p.text.trim(),
            language: segLang,
            confidence: 1,
            phoneticText: buildPhoneticText(p.text, segLang),
            wordCount: countWords(p.text),
            estimatedDurationSec: estimateDurationSeconds(p.text, segLang, speedRef.current),
          }));

      const fetchOrJoinChapterTrack = async (
        key: string,
        segs: SegmentItem[],
        segLang: ReaderLanguageChoice,
        signal: AbortSignal,
        trackUi: boolean
      ): Promise<{ url: string; durationSec: number; segmentTimings: SegmentTiming[] }> => {
        const cached = chapterTrackCacheRef.current.get(key);
        if (cached) return cached;

        const existingInFlight = inFlightChapterClipsRef.current.get(key);
        if (existingInFlight) {
          const res = await existingInFlight;
          const nowCached = chapterTrackCacheRef.current.get(key);
          if (nowCached) return nowCached;
          const url = URL.createObjectURL(res.wavBlob);
          const entry = { url, durationSec: res.durationSec, segmentTimings: res.segmentTimings };
          chapterTrackCacheRef.current.set(key, entry);
          return entry;
        }

        const promise = synthesizeContinuousChapterAudio(
          segs,
          segLang,
          resolvedCast,
          chapterSettings,
          signal,
          undefined,
          trackUi
            ? (turn) => {
                if (playbackSessionRef.current === session) {
                  setActiveSpeakerLabel(
                    turn.isNarrator
                      ? 'Narrator'
                      : `${turn.speakerName} (${formatCharacterBadge(turn.gender, turn.ageGroup)})`
                  );
                }
              }
            : undefined
        ).finally(() => {
          inFlightChapterClipsRef.current.delete(key);
        });

        inFlightChapterClipsRef.current.set(key, promise);
        const res = await promise;
        const already = chapterTrackCacheRef.current.get(key);
        if (already) return already;
        const url = URL.createObjectURL(res.wavBlob);
        const entry = { url, durationSec: res.durationSec, segmentTimings: res.segmentTimings };
        chapterTrackCacheRef.current.set(key, entry);
        return entry;
      };

      const chapterSegments = toChapterSegments(paragraphs, lang, readerDoc.key);
      const totalChapterChars = paragraphs.reduce((acc, p) => acc + p.text.trim().length, 0);
      const hasWholeCachedTrack = chapterTrackCacheRef.current.has(chapterCacheKey);
      const useProgressiveBatches = !hasWholeCachedTrack && totalChapterChars > 4500;

      interface PlaybackBatch {
        startParaIdx: number;
        segs: SegmentItem[];
        cacheKey: string;
        intraChapterSeekIdx: number;
      }

      const batches: PlaybackBatch[] = [];
      if (!useProgressiveBatches) {
        batches.push({
          startParaIdx: 0,
          segs: chapterSegments,
          cacheKey: chapterCacheKey,
          intraChapterSeekIdx: safeStartIdx,
        });
      } else {
        const batchStartAnchor = Math.max(0, Math.min(paragraphs.length - 1, resumeBatchStartIdx));
        let cursorIdx = batchStartAnchor;
        while (cursorIdx < chapterSegments.length) {
          const batchStart = cursorIdx;
          let charAcc = 0;
          while (cursorIdx < chapterSegments.length) {
            const len = chapterSegments[cursorIdx].text.length;
            if (cursorIdx > batchStart && charAcc + len > 3600) break;
            charAcc += len;
            cursorIdx += 1;
          }
          batches.push({
            startParaIdx: batchStart,
            segs: chapterSegments.slice(batchStart, cursorIdx),
            cacheKey: `${chapterCacheKey}::batch_${batchStart}_${cursorIdx}`,
            intraChapterSeekIdx: 0,
          });
        }
      }

      const prefetchFollowingUnit = (currentBatchIdx: number) => {
        if (playbackSessionRef.current !== session || lowDataRef.current) return;
        const nextBatch = batches[currentBatchIdx + 1];
        if (nextBatch) {
          if (
            !chapterTrackCacheRef.current.has(nextBatch.cacheKey) &&
            !inFlightChapterClipsRef.current.has(nextBatch.cacheKey)
          ) {
            prefetchAbortRef.current?.abort();
            const pfCtrl = new AbortController();
            prefetchAbortRef.current = pfCtrl;
            void fetchOrJoinChapterTrack(
              nextBatch.cacheKey,
              nextBatch.segs,
              lang,
              pfCtrl.signal,
              false
            ).catch(() => undefined);
          }
          return;
        }

        if (!autoAdvanceRef.current || !autoAdvanceChapterRef.current) return;
        let nextTarget: {
          docKey: string;
          paras: Array<{ heading?: string; text: string }>;
        } | null = null;

        if (sourceKindRef.current === 'book' && selectedBookRef.current) {
          const bk = selectedBookRef.current;
          const nextChIdx =
            selectedChapterIdxRef.current + 1 < bk.chapters.length
              ? selectedChapterIdxRef.current + 1
              : loopContinuousRef.current && bk.chapters.length > 1
                ? 0
                : -1;
          if (nextChIdx >= 0) {
            const nextCh = bk.chapters[nextChIdx];
            const paras: Array<{ heading?: string; text: string }> = [];
            for (const sec of nextCh.sections) {
              for (const pText of sec.paragraphs) {
                const t = pText.trim();
                if (t) paras.push({ text: t });
              }
            }
            if (paras.length > 0) {
              nextTarget = {
                docKey: `book-${lang}-${bk.id}-ch-${nextCh.chapterNumber}`,
                paras,
              };
            }
          }
        } else if (sourceKindRef.current === 'builtin') {
          const passages = BUILTIN_PASSAGES_BY_LANGUAGE[lang];
          const bIdx = passages.findIndex((p) => p.id === selectedBuiltinIdRef.current);
          const nextBIdx =
            bIdx >= 0 && bIdx + 1 < passages.length
              ? bIdx + 1
              : loopContinuousRef.current && passages.length > 1
                ? 0
                : -1;
          if (nextBIdx >= 0) {
            nextTarget = {
              docKey: `builtin-${lang}-${passages[nextBIdx].id}`,
              paras: passages[nextBIdx].paragraphs.map((text) => ({ text })),
            };
          }
        } else if (sourceKindRef.current === 'project' && visibleProjectsRef.current.length > 1) {
          const projList = visibleProjectsRef.current;
          const pIdx = projList.findIndex((p) => p.id === selectedProjectIdRef.current);
          const nextPIdx =
            pIdx >= 0 && pIdx + 1 < projList.length
              ? pIdx + 1
              : loopContinuousRef.current
                ? 0
                : -1;
          if (nextPIdx >= 0) {
            const nextProj = projList[nextPIdx];
            nextTarget = {
              docKey: `project-${lang}-${nextProj.id}`,
              paras: nextProj.segments.map((s) => ({ heading: s.heading, text: s.text })),
            };
          }
        }

        if (nextTarget && nextTarget.paras.length > 0) {
          const nextBaseKey = `${nextTarget.docKey}::${lang}::${settings.geminiVoiceName}::${resolvedTone}::${castSignature}::${isLowData ? 'ld1' : 'ld0'}`;
          const nextChars = nextTarget.paras.reduce((acc, p) => acc + p.text.trim().length, 0);
          const nextSegsAll = toChapterSegments(nextTarget.paras, lang, nextTarget.docKey);
          let pfKey = nextBaseKey;
          let pfSegs = nextSegsAll;
          if (nextChars > 4500 && !chapterTrackCacheRef.current.has(nextBaseKey)) {
            let acc = 0;
            let endIdx = 0;
            while (endIdx < nextSegsAll.length) {
              const l = nextSegsAll[endIdx].text.length;
              if (endIdx > 0 && acc + l > 3600) break;
              acc += l;
              endIdx += 1;
            }
            pfKey = `${nextBaseKey}::batch_0_${endIdx}`;
            pfSegs = nextSegsAll.slice(0, endIdx);
          }
          if (
            !chapterTrackCacheRef.current.has(pfKey) &&
            !inFlightChapterClipsRef.current.has(pfKey)
          ) {
            prefetchAbortRef.current?.abort();
            const pfCtrl = new AbortController();
            prefetchAbortRef.current = pfCtrl;
            void fetchOrJoinChapterTrack(pfKey, pfSegs, lang, pfCtrl.signal, false).catch(
              () => undefined
            );
          }
        }
      };

      const playBatch = async (batchIdx: number, batchSeekOverride?: number): Promise<void> => {
        if (playbackSessionRef.current !== session) return;
        const batch = batches[batchIdx];
        if (!batch) {
          advanceNextChapterOrStop();
          return;
        }

        let track = chapterTrackCacheRef.current.get(batch.cacheKey);
        if (!track) {
          const controller = new AbortController();
          abortControllerRef.current = controller;
          setIsLoadingClip(true);
          try {
            track = await fetchOrJoinChapterTrack(
              batch.cacheKey,
              batch.segs,
              lang,
              controller.signal,
              true
            );
            if (playbackSessionRef.current !== session) return;
          } catch (err) {
            if (playbackSessionRef.current !== session) return;
            const msg = err instanceof Error ? err.message : 'Unable to synthesize chapter audio.';
            if (/cancelled|aborted/i.test(msg)) {
              setIsLoadingClip(false);
              setIsPlaying(false);
              setActiveSpeakerLabel(null);
              return;
            }
            // Unbroken resilience: if Gemini capacity drops mid-session, continue seamlessly via OS voice
            if (autoAdvanceRef.current) {
              setIsLoadingClip(false);
              const fallbackStart = batch.startParaIdx + batch.intraChapterSeekIdx;
              stopBrowserTtsRef.current = speakSegmentsWithBrowserTts(
                chapterSegments.slice(fallbackStart),
                {
                  ...settings,
                  speechRate: speedRef.current,
                  pauseBetweenSegmentsMs: Math.min(180, settings.pauseBetweenSegmentsMs),
                },
                preferredVoices,
                {
                  onSegmentStart: (offset) => {
                    if (playbackSessionRef.current !== session) return;
                    setCurrentParaIdx(fallbackStart + offset);
                  },
                  onComplete: () => {
                    if (playbackSessionRef.current !== session) return;
                    advanceNextChapterOrStop();
                  },
                  onError: () => {
                    if (playbackSessionRef.current !== session) return;
                    setIsPlaying(false);
                    setActiveSpeakerLabel(null);
                    setReaderError(msg);
                  },
                },
                resolvedCast
              );
              return;
            }
            setReaderError(msg);
            setIsLoadingClip(false);
            setIsPlaying(false);
            setActiveSpeakerLabel(null);
            return;
          } finally {
            if (playbackSessionRef.current === session) {
              setIsLoadingClip(false);
            }
          }
        }

        if (playbackSessionRef.current !== session || !track) return;

        activeChapterPlaybackRef.current = {
          docKey: readerDoc.key,
          cacheKey: batch.cacheKey,
          url: track.url,
          durationSec: track.durationSec,
          segmentTimings: track.segmentTimings,
          startParaIdx: batch.startParaIdx,
        };

        const startOffsetSec =
          batchSeekOverride !== undefined
            ? Math.max(0, Math.min(track.durationSec - 0.1, batchSeekOverride))
            : batch.intraChapterSeekIdx > 0 && track.segmentTimings[batch.intraChapterSeekIdx]
              ? Math.max(0, track.segmentTimings[batch.intraChapterSeekIdx].startSec)
              : 0;
        pausedOffsetRef.current = startOffsetSec;
        setPlaybackProgress({ elapsedSec: startOffsetSec, durationSec: track.durationSec });

        let lastReportedSec = -1;
        const startContinuousSyncLoop = (getElapsedSec: () => number, totalDurSec: number) => {
          if (karaokeRafRef.current !== null) {
            window.cancelAnimationFrame(karaokeRafRef.current);
            karaokeRafRef.current = null;
          }
          const timings = track!.segmentTimings;
          const tick = () => {
            if (playbackSessionRef.current !== session) {
              karaokeRafRef.current = null;
              return;
            }
            const elapsed = Math.max(0, Math.min(totalDurSec, getElapsedSec()));
            const roundedSec = Math.floor(elapsed);
            if (roundedSec !== lastReportedSec) {
              lastReportedSec = roundedSec;
              setPlaybackProgress({ elapsedSec: elapsed, durationSec: totalDurSec });
            }

            if (timings.length > 0) {
              let activeSegIdx = timings.length - 1;
              for (let i = 0; i < timings.length; i++) {
                if (elapsed <= timings[i].endSec || i === timings.length - 1) {
                  activeSegIdx = i;
                  break;
                }
              }
              const globalParaIdx = batch.startParaIdx + activeSegIdx;
              setCurrentParaIdx((prev) => (prev === globalParaIdx ? prev : globalParaIdx));

              const activeTiming = timings[activeSegIdx];
              const wordList = activeTiming?.wordTimings ?? [];
              if (wordList.length > 0) {
                let nextWord = wordList.length - 1;
                for (let w = 0; w < wordList.length; w++) {
                  if (elapsed <= wordList[w].endSec || w === wordList.length - 1) {
                    nextWord = w;
                    break;
                  }
                }
                setActiveWordSyncIdx((prev) => (prev === nextWord ? prev : nextWord));
              }
            }
            karaokeRafRef.current = window.requestAnimationFrame(tick);
          };
          karaokeRafRef.current = window.requestAnimationFrame(tick);
        };

        const handleTrackFinished = () => {
          if (playbackSessionRef.current !== session) return;
          if (karaokeRafRef.current !== null) {
            window.cancelAnimationFrame(karaokeRafRef.current);
            karaokeRafRef.current = null;
          }
          setActiveWordSyncIdx(null);
          if (batchIdx + 1 < batches.length) {
            void playBatch(batchIdx + 1, 0);
            return;
          }
          activeChapterPlaybackRef.current = null;
          pausedOffsetRef.current = 0;
          advanceNextChapterOrStop();
        };

        const audioEl = audioRef.current;
        let startedPlayback = false;

        if (audioEl) {
          if (audioEl.src !== track.url) {
            audioEl.src = track.url;
          }
          audioEl.playbackRate = speedRef.current;
          try {
            if (Math.abs(audioEl.currentTime - startOffsetSec) > 0.25) {
              audioEl.currentTime = startOffsetSec;
            }
          } catch {
            // ignore if metadata not loaded yet; reapply right after play resolves
          }

          audioEl.onended = handleTrackFinished;
          audioEl.onerror = () => {
            if (playbackSessionRef.current !== session) return;
            if (karaokeRafRef.current !== null) {
              window.cancelAnimationFrame(karaokeRafRef.current);
              karaokeRafRef.current = null;
            }
            setActiveWordSyncIdx(null);
            setIsPlaying(false);
            setActiveSpeakerLabel(null);
            setReaderError('Phone speaker playback interrupted. Tap Play Chapter to retry.');
          };

          try {
            await playMediaElementOnSpeaker(audioEl, readerDoc.title);
            if (startOffsetSec > 0.25 && Math.abs(audioEl.currentTime - startOffsetSec) > 0.4) {
              try {
                audioEl.currentTime = startOffsetSec;
              } catch {
                // ignore seek timing edge cases
              }
            }
            startedPlayback = true;
            const effectiveDur =
              Number.isFinite(audioEl.duration) && audioEl.duration > 0
                ? audioEl.duration
                : track.durationSec;
            startContinuousSyncLoop(() => audioEl.currentTime, effectiveDur);
          } catch {
            audioEl.onended = null;
            audioEl.onerror = null;
          }
        }

        // Unbroken mobile fallback via AudioBufferSourceNode if HTMLAudio play() gesture token expired
        if (!startedPlayback && playbackSessionRef.current === session) {
          try {
            const ctx = sharedAudioCtxRef.current;
            if (!ctx) throw new Error('AudioContext unavailable');
            if (ctx.state === 'suspended') {
              await ctx.resume();
            }
            const resp = await fetch(track.url);
            const arrBuf = await resp.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arrBuf);
            if (playbackSessionRef.current !== session) return;
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            src.playbackRate.value = speedRef.current;
            src.connect(ctx.destination);
            const ctxStartedAt = ctx.currentTime;
            bufferPlaybackStateRef.current = {
              ctxStartSec: ctxStartedAt,
              offsetSec: startOffsetSec,
              durationSec: decoded.duration,
            };
            src.onended = () => {
              if (activeBufferSourceRef.current === src) {
                activeBufferSourceRef.current = null;
              }
              bufferPlaybackStateRef.current = null;
              handleTrackFinished();
            };
            activeBufferSourceRef.current = src;
            src.start(0, startOffsetSec);
            startedPlayback = true;
            startContinuousSyncLoop(
              () => startOffsetSec + (ctx.currentTime - ctxStartedAt) * speedRef.current,
              decoded.duration
            );
          } catch (err) {
            if (playbackSessionRef.current !== session) return;
            if (karaokeRafRef.current !== null) {
              window.cancelAnimationFrame(karaokeRafRef.current);
              karaokeRafRef.current = null;
            }
            setActiveWordSyncIdx(null);
            setIsPlaying(false);
            setActiveSpeakerLabel(null);
            setReaderError(
              err instanceof Error
                ? `Speaker playback blocked: ${err.message}. Tap Play Chapter again.`
                : 'Tap Play Chapter again to enable phone speaker playback.'
            );
            return;
          }
        }

        if (startedPlayback && playbackSessionRef.current === session) {
          setMediaSessionHandlers(readerDoc.title, readerDoc.subtitle, 'playing', {
            onPlay: () => {
              void playContinuousChapter(0);
            },
            onPause: () => {
              pauseContinuousPlayback();
            },
            onPreviousTrack: () => {
              navigateChapter(-1, true);
            },
            onNextTrack: () => {
              navigateChapter(1, true);
            },
          });
          prefetchFollowingUnit(batchIdx);
        }
      };

      await playBatch(0, effectiveSeekOffset);
    },
    [
      readerDoc,
      stopAllPlayback,
      pauseContinuousPlayback,
      navigateChapter,
      advanceNextChapterOrStop,
      engine,
      settings,
      preferredVoices,
      resolvedCast,
      castSignature,
    ]
  );

  const seekChapterToTime = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, targetSec);
      const activeTrack = activeChapterPlaybackRef.current;
      if (!activeTrack || activeTrack.docKey !== readerDoc.key) {
        void playContinuousChapter(0, clamped);
        return;
      }
      const bounded = Math.max(0, Math.min(activeTrack.durationSec - 0.1, clamped));
      pausedOffsetRef.current = bounded;
      setPlaybackProgress({ elapsedSec: bounded, durationSec: activeTrack.durationSec });

      const batchStart = activeTrack.startParaIdx ?? 0;
      if (activeTrack.segmentTimings.length > 0) {
        let targetSeg = activeTrack.segmentTimings.length - 1;
        for (let i = 0; i < activeTrack.segmentTimings.length; i++) {
          if (bounded <= activeTrack.segmentTimings[i].endSec || i === activeTrack.segmentTimings.length - 1) {
            targetSeg = i;
            break;
          }
        }
        setCurrentParaIdx(batchStart + targetSeg);
      }

      const audioEl = audioRef.current;
      if (isPlaying && audioEl && audioEl.src === activeTrack.url && !activeBufferSourceRef.current) {
        try {
          audioEl.currentTime = bounded;
          return;
        } catch {
          // fall through to clean restart at target timestamp
        }
      }
      if (isPlaying) {
        void playContinuousChapter(batchStart, bounded);
      }
    },
    [readerDoc.key, isPlaying, playContinuousChapter]
  );

  const seekChapterToPara = useCallback(
    (paraIdx: number) => {
      const activeTrack = activeChapterPlaybackRef.current;
      const batchStart = activeTrack?.startParaIdx ?? 0;
      const localIdx = paraIdx - batchStart;
      if (
        engine === 'gemini' &&
        activeTrack &&
        activeTrack.docKey === readerDoc.key &&
        localIdx >= 0 &&
        activeTrack.segmentTimings[localIdx]
      ) {
        seekChapterToTime(activeTrack.segmentTimings[localIdx].startSec);
        return;
      }
      void playContinuousChapter(paraIdx);
    },
    [engine, readerDoc.key, seekChapterToTime, playContinuousChapter]
  );

  useEffect(() => {
    if (!queuedPlayRequest) return;
    if (
      queuedPlayRequest.targetKey !== '__any__' &&
      queuedPlayRequest.targetKey !== readerDoc.key
    ) {
      return;
    }
    const startIdx = queuedPlayRequest.startIdx;
    setQueuedPlayRequest(null);
    void playContinuousChapter(startIdx);
  }, [queuedPlayRequest, readerDoc.key, playContinuousChapter]);

  const handleListenOnlineChapterIdx = (chapterIdx: number) => {
    if (!selectedBookObj) return;
    const safeIdx = Math.max(0, Math.min(chapterIdx, selectedBookObj.chapters.length - 1));
    const ch = selectedBookObj.chapters[safeIdx];
    if (!ch) return;

    ensureAudioCtxUnlocked();
    activatePhoneSpeakerSession(`${selectedBookObj.title} — Ch. ${ch.chapterNumber}`);

    if (sourceKind === 'book' && safeIdx === selectedChapterIdx && isPlaying) {
      pauseContinuousPlayback();
      return;
    }

    setSourceKind('book');
    setSelectedChapterIdx(safeIdx);
    setCurrentParaIdx(0);
    setQueuedPlayRequest({
      targetKey: `book-${readerLanguage}-${selectedBookObj.id}-ch-${ch.chapterNumber}`,
      startIdx: 0,
      nonce: Date.now(),
    });
  };

  const handleListenOnlineUnit = (unit: OromoAutoUnit) => {
    if (sourceKind === 'book' && unit.chapterIdx !== undefined) {
      handleListenOnlineChapterIdx(unit.chapterIdx);
      return;
    }
    ensureAudioCtxUnlocked();
    activatePhoneSpeakerSession(unit.title);

    if (sourceKind === 'builtin' && unit.builtinId) {
      if (unit.builtinId === selectedBuiltinId && isPlaying) {
        pauseContinuousPlayback();
        return;
      }
      setSelectedBuiltinId(unit.builtinId);
      setCurrentParaIdx(0);
      setQueuedPlayRequest({
        targetKey: `builtin-${readerLanguage}-${unit.builtinId}`,
        startIdx: 0,
        nonce: Date.now(),
      });
      return;
    }

    const startIdx = unit.startParaIdx ?? 0;
    const isAlreadyPlayingUnit =
      isPlaying &&
      currentParaIdx >= startIdx &&
      currentParaIdx < startIdx + unit.paragraphs.length;
    if (isAlreadyPlayingUnit) {
      pauseContinuousPlayback();
      return;
    }
    if (activeChapterPlaybackRef.current?.docKey === readerDoc.key && isPlaying) {
      seekChapterToPara(startIdx);
      return;
    }
    setQueuedPlayRequest({
      targetKey: readerDoc.key,
      startIdx,
      nonce: Date.now(),
    });
  };

  const handleTogglePlayPause = () => {
    if (isPlaying) {
      pauseContinuousPlayback();
    } else {
      ensureAudioCtxUnlocked();
      void playContinuousChapter(currentParaIdx);
    }
  };

  const handlePronounceSinglePhrase = async (phrase: string, wordKey: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    stopAllPlayback();
    const session = playbackSessionRef.current;
    const lang = readerLanguageRef.current;
    setReaderError(null);
    setSpeakingWordKey(wordKey);

    if (engine === 'browser') {
      const seg: SegmentItem = {
        id: `${lang}_word_${Date.now()}`,
        index: 1,
        text: clean,
        language: lang,
        confidence: 1,
        phoneticText: buildPhoneticText(clean, lang),
        wordCount: countWords(clean),
        estimatedDurationSec: 1.5,
      };
      stopBrowserTtsRef.current = speakSegmentsWithBrowserTts(
        [seg],
        { ...settings, speechRate: Math.max(0.75, speedRef.current * 0.9) },
        preferredVoices,
        {
          onComplete: () => {
            if (playbackSessionRef.current === session) setSpeakingWordKey(null);
          },
          onError: (msg) => {
            if (playbackSessionRef.current === session) {
              setSpeakingWordKey(null);
              setReaderError(msg);
            }
          },
        }
      );
      return;
    }

    activatePhoneSpeakerSession(`${READER_LANGUAGE_BY_ID[lang].label}: ${clean}`);
    const isLowData =
      (settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard')) === 'low';
    const cacheKey = `${lang}::${settings.geminiVoiceName}::${isLowData ? 'ld1' : 'ld0'}::word::${clean}`;
    let clipUrl = clipUrlCacheRef.current.get(cacheKey);
    if (!clipUrl) {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      try {
        const blob = await synthesizeGeminiTtsClip(
          clean,
          settings.geminiVoiceName,
          buildReaderSpeechStyle(lang, settings.oromoTonePreset, undefined, true),
          controller.signal,
          undefined,
          lang === 'om' || lang === 'am',
          isLowData,
          1,
          lang
        );
        if (playbackSessionRef.current !== session) return;
        clipUrl = URL.createObjectURL(blob);
        clipUrlCacheRef.current.set(cacheKey, clipUrl);
      } catch (err) {
        if (playbackSessionRef.current !== session) return;
        const msg = err instanceof Error ? err.message : 'Unable to pronounce word.';
        if (!/cancelled/i.test(msg)) setReaderError(msg);
        setSpeakingWordKey(null);
        return;
      }
    }

    const audioEl = audioRef.current;
    if (!audioEl || playbackSessionRef.current !== session) return;
    audioEl.src = clipUrl;
    audioEl.playbackRate = Math.min(1.1, speedRef.current);
    audioEl.onended = () => {
      if (playbackSessionRef.current === session) setSpeakingWordKey(null);
    };
    audioEl.onerror = () => {
      if (playbackSessionRef.current === session) setSpeakingWordKey(null);
    };
    try {
      await playMediaElementOnSpeaker(audioEl, `${READER_LANGUAGE_BY_ID[lang].label}: ${clean}`);
    } catch {
      if (playbackSessionRef.current === session) setSpeakingWordKey(null);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploading(true);
    setReaderError(null);
    try {
      const targetLang: ReaderLanguageChoice =
        readerLanguage === 'om' ? 'om' : readerLanguage;
      // Never auto-translate or flip away from Afaan Oromoo when uploaded into the Afaan Oromoo Reader
      const proj = await parseLocalFileToProject(file, targetLang, speed);
      onImportDocumentToStudio(proj);
      setSelectedProjectId(proj.id);
      setSourceKind('project');
      setCurrentParaIdx(0);
      setExportStatus(
        targetLang === 'om'
          ? `Barreeffamni "${proj.title}" (${proj.segments.length} keeyyata) osoo hin hiikamin Qubee Afaan Oromootiin banameera.`
          : `Loaded "${proj.title}" (${proj.segments.length} segments) verbatim without translation.`
      );
    } catch (err) {
      setReaderError(
        err instanceof Error
          ? err.message
          : readerLanguage === 'om'
            ? "Faayila dubbisuu hin dandeenye. DOCX, PDF, RTF ykn TXT yaalaa."
            : 'Could not read document. Try DOCX, PDF, RTF, or TXT.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const buildReaderExportPayload = useCallback(() => {
    const lang = readerLanguage;
    const segments: SegmentItem[] = readerDoc.paragraphs
      .filter((p) => p.text.trim().length > 0)
      .map((p, idx) => ({
        id: `${lang}_export_${idx}`,
        index: idx + 1,
        heading: p.heading,
        text: p.text,
        language: lang,
        confidence: 1,
        phoneticText: buildPhoneticText(p.text, lang),
        wordCount: countWords(p.text),
        estimatedDurationSec: estimateDurationSeconds(p.text, lang, speed),
      }));

    const now = new Date().toISOString();
    const project: DocumentProject = {
      id: `reader_${Date.now().toString(36)}`,
      title: readerDoc.title,
      sourceFileName: `${readerDoc.key}.txt`,
      sourceFileSize: segments.reduce((sum, s) => sum + s.text.length, 0),
      sourceFormat: 'manual',
      createdAt: now,
      updatedAt: now,
      primaryLanguage: lang,
      segments,
      characterCast: resolvedCast,
    };

    const resolvedTone = settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET;
    const exportSettings: ExportSettings = {
      ...settings,
      oromoTonePreset: resolvedTone,
      speechRate: speed,
      geminiNarrationStyle: buildReaderSpeechStyle(lang, resolvedTone),
    };

    const baseSlug =
      readerDoc.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || `${lang}-reader`;

    return { segments, project, exportSettings, baseSlug };
  }, [readerLanguage, readerDoc, settings, speed, resolvedCast]);

  const handleToggleArtifactSpeaker = async (art: GeneratedMediaArtifact) => {
    setReaderError(null);
    const el = artifactMediaRefs.current[art.id];
    if (!el) return;

    Object.entries(artifactMediaRefs.current).forEach(([id, other]) => {
      if (id !== art.id && other && !other.paused) {
        other.pause();
      }
    });

    if (!el.paused) {
      el.pause();
      setPlayingArtifactId(null);
      return;
    }

    try {
      await playMediaElementOnSpeaker(el, art.fileName);
      setPlayingArtifactId(art.id);
    } catch (err) {
      setReaderError(
        err instanceof Error
          ? `Could not start speaker playback: ${err.message}`
          : 'Tap the media player directly to hear it on your phone speaker.'
      );
    }
  };

  const handleExportPassageAudio = async (
    forceOffline = false,
    audioFormat: 'mp3' | 'wav' = 'mp3'
  ) => {
    if (exportRenderState.active) return;
    const { segments, exportSettings, baseSlug } = buildReaderExportPayload();
    const activeLangLabel = READER_LANGUAGE_BY_ID[readerLanguage].label;
    if (segments.length === 0) {
      setReaderError(`No ${activeLangLabel} text available to export as audio.`);
      return;
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setReaderError(null);
    setExportStatus('');
    setExportRenderState({
      active: true,
      kind: 'audio',
      pct: 5,
      label: `Generating ${activeLangLabel} ${audioFormat.toUpperCase()} audio...`,
    });

    try {
      const useGemini = engine === 'gemini' && !forceOffline;
      const rendered = useGemini
        ? await renderGeminiTtsAudio(
            segments,
            exportSettings,
            (pct, label) =>
              setExportRenderState({ active: true, kind: 'audio', pct: Math.round(pct * 0.78), label }),
            controller.signal,
            resolvedCast
          )
        : await renderOfflineFormantAudio(
            segments,
            exportSettings,
            (pct, label) =>
              setExportRenderState({ active: true, kind: 'audio', pct: Math.round(pct * 0.78), label }),
            resolvedCast
          );

      const exactByteLock = resolvedFixedSize.enabled && resolvedFixedSize.mode === 'exact-lock';
      const targetAudioBytes = resolvedFixedSize.enabled
        ? mbToBytes(resolvedFixedSize.audioTargetMb)
        : undefined;

      setExportRenderState({
        active: true,
        kind: 'audio',
        pct: 86,
        label: `Encoding ${audioFormat.toUpperCase()}${resolvedFixedSize.enabled ? ` (${resolvedFixedSize.audioTargetMb} MB target)` : ''}...`,
      });

      let outBlob: Blob;
      let mimeType: string;
      let fileName: string;
      if (audioFormat === 'mp3') {
        const mp3Res = await encodeAudioBufferToFixedSizeMp3(rendered, {
          targetSizeBytes: targetAudioBytes,
          exactByteLock,
        });
        outBlob = mp3Res.mp3Blob;
        mimeType = 'audio/mpeg';
        fileName = `${baseSlug}-${readerLanguage}.mp3`;
      } else {
        const wavRes = resolvedFixedSize.enabled
          ? await encodeAudioBufferToFixedSizeWav(rendered, {
              targetSizeBytes: targetAudioBytes,
              exactByteLock,
            })
          : { wavBlob: rendered.wavBlob };
        outBlob = wavRes.wavBlob;
        mimeType = 'audio/wav';
        fileName = `${baseSlug}-${readerLanguage}.wav`;
      }

      await saveExportedFileToLocalStore({
        title: `${readerDoc.title} (${activeLangLabel} ${audioFormat.toUpperCase()})`,
        fileName,
        kind: 'audio',
        mimeType,
        blob: outBlob,
        durationSec: rendered.durationSec,
      });

      const localUrl = URL.createObjectURL(outBlob);
      const artifactId = `reader_art_${Date.now().toString(36)}`;
      const localArtifact: GeneratedMediaArtifact = {
        id: artifactId,
        kind: 'audio',
        fileName,
        mimeType,
        blobUrl: localUrl,
        sizeBytes: outBlob.size,
        durationSec: rendered.durationSec,
        createdAt: new Date().toISOString(),
      };
      setReaderArtifacts((prev) => [localArtifact, ...prev]);

      if (onArtifactCreated) {
        onArtifactCreated({
          ...localArtifact,
          blobUrl: URL.createObjectURL(outBlob),
        });
      }

      triggerLocalFileDownload(outBlob, fileName);
      onSavedToLocalStore();
      setExportStatus(
        `Downloaded & saved ${fileName} (${formatReaderBytes(outBlob.size)} · ${formatReaderDuration(rendered.durationSec)})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to export ${activeLangLabel} audio.`;
      setReaderError(msg);
      setExportStatus('');
    } finally {
      exportAbortRef.current = null;
      setExportRenderState({ active: false, kind: null, pct: 0, label: '' });
    }
  };

  const handleExportPassageVideo = async (
    forceOffline = false,
    videoFormat: 'mp4' | 'webm' = 'mp4'
  ) => {
    if (exportRenderState.active) return;
    const { segments, project, exportSettings, baseSlug } = buildReaderExportPayload();
    const activeLangLabel = READER_LANGUAGE_BY_ID[readerLanguage].label;
    if (segments.length === 0) {
      setReaderError(`No ${activeLangLabel} text available to export as video.`);
      return;
    }

    let gestureAudioCtx: AudioContext | undefined;
    try {
      gestureAudioCtx = new AudioContext();
      if (gestureAudioCtx.state === 'suspended') {
        await gestureAudioCtx.resume().catch(() => undefined);
      }
    } catch {
      gestureAudioCtx = undefined;
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setReaderError(null);
    setExportStatus('');
    setExportRenderState({
      active: true,
      kind: 'video',
      pct: 3,
      label: `Generating ${activeLangLabel} narration for ${videoFormat.toUpperCase()}...`,
    });

    try {
      const useGemini = engine === 'gemini' && !forceOffline;
      const renderedAudio = useGemini
        ? await renderGeminiTtsAudio(
            segments,
            exportSettings,
            (pct, label) =>
              setExportRenderState({
                active: true,
                kind: 'video',
                pct: Math.round(pct * 0.35),
                label,
              }),
            controller.signal,
            resolvedCast
          )
        : await renderOfflineFormantAudio(
            segments,
            exportSettings,
            (pct, label) =>
              setExportRenderState({
                active: true,
                kind: 'video',
                pct: Math.round(pct * 0.35),
                label,
              }),
            resolvedCast
          );

      const exactByteLock = resolvedFixedSize.enabled && resolvedFixedSize.mode === 'exact-lock';
      const targetVideoBytes = resolvedFixedSize.enabled
        ? mbToBytes(resolvedFixedSize.videoTargetMb)
        : undefined;

      const videoResult =
        videoFormat === 'mp4'
          ? await renderProjectToMp4Blob(
              project,
              exportSettings,
              renderedAudio,
              (pct, label) =>
                setExportRenderState({
                  active: true,
                  kind: 'video',
                  pct: 35 + Math.round(pct * 0.65),
                  label,
                }),
              controller.signal,
              gestureAudioCtx,
              { targetSizeBytes: targetVideoBytes, exactByteLock }
            )
          : await renderProjectToVideoBlob(
              project,
              exportSettings,
              renderedAudio,
              (pct, label) =>
                setExportRenderState({
                  active: true,
                  kind: 'video',
                  pct: 35 + Math.round(pct * 0.65),
                  label,
                }),
              controller.signal,
              gestureAudioCtx,
              { targetSizeBytes: targetVideoBytes, exactByteLock }
            );

      const videoExt = videoResult.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const fileName = `${baseSlug}-${readerLanguage}.${videoExt}`;

      await saveExportedFileToLocalStore({
        title: `${readerDoc.title} (${READER_LANGUAGE_BY_ID[readerLanguage].label} ${videoExt.toUpperCase()})`,
        fileName,
        kind: 'video',
        mimeType: videoResult.mimeType,
        blob: videoResult.videoBlob,
        durationSec: videoResult.durationSec,
      });

      const localUrl = URL.createObjectURL(videoResult.videoBlob);
      const artifactId = `reader_vid_${Date.now().toString(36)}`;
      const localArtifact: GeneratedMediaArtifact = {
        id: artifactId,
        kind: 'video',
        fileName,
        mimeType: videoResult.mimeType,
        blobUrl: localUrl,
        sizeBytes: videoResult.videoBlob.size,
        durationSec: videoResult.durationSec,
        createdAt: new Date().toISOString(),
      };
      setReaderArtifacts((prev) => [localArtifact, ...prev]);

      if (onArtifactCreated) {
        onArtifactCreated({
          ...localArtifact,
          blobUrl: URL.createObjectURL(videoResult.videoBlob),
        });
      }

      triggerLocalFileDownload(videoResult.videoBlob, fileName);
      onSavedToLocalStore();
      setExportStatus(
        `Downloaded & saved ${fileName} (${formatReaderBytes(videoResult.videoBlob.size)} · ${formatReaderDuration(videoResult.durationSec)})`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Failed to export ${READER_LANGUAGE_BY_ID[readerLanguage].label} video.`;
      setReaderError(msg);
      setExportStatus('');
    } finally {
      exportAbortRef.current = null;
      if (gestureAudioCtx && gestureAudioCtx.state !== 'closed') {
        void gestureAudioCtx.close().catch(() => undefined);
      }
      setExportRenderState({ active: false, kind: null, pct: 0, label: '' });
    }
  };

  const wordAnalysis = useMemo(
    () => analyzeReaderWord(selectedWord, readerLanguage),
    [selectedWord, readerLanguage]
  );

  const browserVoiceCount = voices[readerLanguage]?.length ?? 0;

  const sampleChapterDurSec = autoMediaScope.units[0]?.estDurationSec ?? 45;
  const previewAudioPlan = computeChapterAudioBitrateKbps(
    sampleChapterDurSec,
    resolvedFixedSize.enabled ? mbToBytes(resolvedFixedSize.audioTargetMb) : undefined
  );
  const previewAudioKbps = previewAudioPlan.kbps;
  const previewVideoPlan = computeChapterVideoBitratePlan(
    sampleChapterDurSec,
    settings,
    resolvedFixedSize.enabled ? mbToBytes(resolvedFixedSize.videoTargetMb) : undefined
  );

  return (
    <div className="space-y-6">
      <audio ref={audioRef} playsInline preload="auto" className="hidden" />

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {readerLanguage === 'om'
              ? 'Dubbisaa Afaan Oromoo Addaa'
              : readerLanguage === 'am'
                ? 'Amharic Reader (አማርኛ)'
                : `${readerLangInfo.label} Reader`}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {READER_LANGUAGE_DESCRIPTIONS[readerLanguage]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSyllables((v) => !v)}
            className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              showSyllables
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {readerLanguage === 'om'
              ? showSyllables
                ? 'Tuqaa Birsagaa Dhoksi'
                : 'Tuqaa Birsagaa (·)'
              : showSyllables
                ? 'Hide Syllable Dots'
                : 'Show Syllable Dots (·)'}
          </button>

          {readerLanguage === 'om' && (
            <>
              <button
                type="button"
                onClick={() => setHighlightLongVowels((v) => !v)}
                className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  highlightLongVowels
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Dheerina &amp; Hudhaa (aa·&apos;)
              </button>

              <button
                type="button"
                onClick={() => setShowQubeeGuide((v) => !v)}
                className={`inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  showQubeeGuide
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                <span>Seera Qubee</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={exportRenderState.active}
            onClick={() => {
              const wholeKey = autoMediaScope.whole?.key;
              if (wholeKey) {
                handleRequestAutoMediaDownload(wholeKey, 'mp3');
              } else {
                void handleExportPassageAudio(false, 'mp3');
              }
            }}
            className="inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            {(exportRenderState.active && exportRenderState.kind === 'audio') ||
            (autoMediaScope.whole &&
              pendingAutoDownload?.key === autoMediaScope.whole.key &&
              pendingAutoDownload.kind === 'mp3') ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileAudio className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            )}
            <span>
              {autoMediaScope.whole && mediaMap[autoMediaScope.whole.key]?.mp3Blob
                ? `${readerLanguage === 'om' ? 'MP3 Guutuu' : 'Whole MP3'} (${formatReaderBytes(mediaMap[autoMediaScope.whole.key].mp3Blob!.size)})`
                : readerLanguage === 'om'
                  ? 'MP3 Guutuu'
                  : 'Whole MP3'}
            </span>
          </button>

          <button
            type="button"
            disabled={exportRenderState.active}
            onClick={() => {
              const wholeKey = autoMediaScope.whole?.key;
              if (wholeKey) {
                handleRequestAutoMediaDownload(wholeKey, 'mp4');
              } else {
                void handleExportPassageVideo(false, 'mp4');
              }
            }}
            className="inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {(exportRenderState.active && exportRenderState.kind === 'video') ||
            (autoMediaScope.whole &&
              pendingAutoDownload?.key === autoMediaScope.whole.key &&
              pendingAutoDownload.kind === 'mp4') ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Video className="h-3.5 w-3.5" />
            )}
            <span>
              {autoMediaScope.whole && mediaMap[autoMediaScope.whole.key]?.mp4Blob
                ? `${readerLanguage === 'om' ? 'MP4 Guutuu' : 'Whole MP4'} (${formatReaderBytes(mediaMap[autoMediaScope.whole.key].mp4Blob!.size)})`
                : readerLanguage === 'om'
                  ? 'MP4 Guutuu'
                  : 'Whole MP4'}
            </span>
          </button>
        </div>
      </div>

      {/* Isolated session notice only when viewing a dedicated non-Oromo book/doc from AI Fiction Studio */}
      {readerLanguage !== 'om' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Isolated {readerLangInfo.label} Reader Session · No mixed languages
          </span>
          <button
            type="button"
            onClick={() => handleSelectReaderLanguage('om')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
          >
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>Gara Dubbisaa Afaan Oromoo Addaa Deebi&apos;i</span>
          </button>
        </div>
      )}

      {/* Source Selector Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          {(readerLanguage === 'om'
            ? ([
                { id: 'builtin', label: 'Barreeffamoota Filatamoo', icon: BookOpen },
                { id: 'project', label: `Faayila Fe'ame (${visibleProjects.length})`, icon: FileText },
                { id: 'book', label: `Kitaaba AI (${visibleBooks.length})`, icon: Sparkles },
                { id: 'custom', label: 'Maxxansi / Barreessi', icon: FileUp },
              ] as const)
            : ([
                {
                  id: 'builtin',
                  label: `Curated ${readerLangInfo.shortLabel} Passages`,
                  icon: BookOpen,
                },
                { id: 'project', label: `Uploaded Docs (${visibleProjects.length})`, icon: FileText },
                { id: 'book', label: `AI Books (${visibleBooks.length})`, icon: Sparkles },
                { id: 'custom', label: 'Paste / Type Text', icon: FileUp },
              ] as const)
          ).map((tab) => {
            const Icon = tab.icon;
            const active = sourceKind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceKind(tab.id)}
                className={`inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3">
          {sourceKind === 'builtin' && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {activePassages.map((passage, pIdx) => {
                const selected = passage.id === selectedBuiltinId;
                return (
                  <button
                    key={passage.id}
                    type="button"
                    onClick={() => setSelectedBuiltinId(passage.id)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                      {readerLanguage === 'om' ? `Boq. ${pIdx + 1}` : `Ch. ${pIdx + 1}`} · {passage.category}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {passage.title}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {sourceKind === 'project' && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                {visibleProjects.length === 0 ? (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {readerLanguage === 'om'
                      ? "Barreeffamni Afaan Oromoo ol-fe'ame hin jiru. Faayila Word (.docx), PDF ykn TXT kallattiin fe'adhaa — osoo hin hiikamin Qubeedhaan dubbisa."
                      : `No ${readerLangInfo.label} documents uploaded yet. Open a local Word, PDF, or TXT file to read verbatim without translation.`}
                  </p>
                ) : (
                  <>
                    <label
                      htmlFor="om-reader-project-select"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      {readerLanguage === 'om'
                        ? "Barreeffama Afaan Oromoo filadhaa (Hin hiikamu — kallattiin Qubeedhaan dubbisa)"
                        : `Select a ${readerLangInfo.label} document (Verbatim — never translated)`}
                    </label>
                    <select
                      id="om-reader-project-select"
                      value={selectedProjectObj?.id ?? ''}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {visibleProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.sourceFormat.toUpperCase()} · {p.segments.length}{' '}
                          {readerLanguage === 'om' ? 'keeyyata' : 'segments'})
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 sm:pt-5">
                <input
                  id="om-reader-file-input"
                  type="file"
                  accept=".docx,.doc,.pdf,.rtf,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="om-reader-file-input"
                  className="inline-flex min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {isUploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {readerLanguage === 'om' ? "Word / PDF / TXT Fe'i" : 'Open Word / PDF / TXT'}
                  </span>
                </label>

                <input
                  id="om-reader-anyfile-input"
                  type="file"
                  accept="*/*"
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="om-reader-anyfile-input"
                  className="inline-flex min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {readerLanguage === 'om' ? 'Faayila Bilbilaa Kamiyyuu' : 'Any Phone File'}
                </label>
              </div>
            </div>
          )}

          {sourceKind === 'book' && (
            <div className="space-y-3">
              {visibleBooks.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {readerLanguage === 'om'
                    ? 'Kitaabni AI Afaan Oromoo ammaaf hin uumamne. Jalqaba Kutaa Barreessaa AI keessatti kitaaba Afaan Oromoo uumaa, sana booda boqonnaa hundaa asitti dubbisaa.'
                    : `No ${readerLangInfo.label} AI books generated yet. Create one in AI Fiction & Book first, then read any chapter aloud here.`}
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="om-reader-book-select"
                        className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        {readerLanguage === 'om' ? 'Mata-duree Kitaabaa' : 'Book Title'}
                      </label>
                      <select
                        id="om-reader-book-select"
                        value={selectedBookObj?.id ?? ''}
                        onChange={(e) => {
                          setSelectedBookId(e.target.value);
                          setSelectedChapterIdx(0);
                        }}
                        className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {visibleBooks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title} ({b.chapters.length}{' '}
                            {readerLanguage === 'om' ? 'boqonnaa' : 'chapters'})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="om-reader-chapter-select"
                        className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        {readerLanguage === 'om' ? 'Boqonnaa' : 'Chapter'}
                      </label>
                      <select
                        id="om-reader-chapter-select"
                        value={selectedChapterIdx}
                        onChange={(e) => setSelectedChapterIdx(Number(e.target.value))}
                        className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {(selectedBookObj?.chapters ?? []).map((ch, idx) => (
                          <option
                            key={`${selectedBookObj?.id ?? 'bk'}-ch-${ch.chapterNumber}-${idx}`}
                            value={idx}
                          >
                            {readerLanguage === 'om' ? 'Boq.' : 'Ch.'} {ch.chapterNumber}: {ch.chapterTitle}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {selectedBookObj && selectedBookObj.chapters.length > 0 && (
                    <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {readerLanguage === 'om'
                            ? `Boqonnaa Kamiyyuu Tuquun Dhaggeeffadhaa (${selectedBookObj.chapters.length})`
                            : `Tap Any Chapter to Listen Online (${selectedBookObj.chapters.length})`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedBookObj.chapters.map((ch, idx) => {
                          const isSelectedCh = idx === selectedChapterIdx;
                          const isPlayingThisCh = isSelectedCh && isPlaying;
                          return (
                            <button
                              key={`quick-ch-${selectedBookObj.id}-${ch.chapterNumber}`}
                              type="button"
                              onClick={() => handleListenOnlineChapterIdx(idx)}
                              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                isPlayingThisCh
                                  ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                                  : isSelectedCh
                                    ? 'border-teal-600 bg-teal-50 text-teal-900 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500 hover:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                              }`}
                            >
                              {isPlayingThisCh ? (
                                <Pause className="h-3 w-3 shrink-0" />
                              ) : (
                                <Headphones className="h-3 w-3 shrink-0 text-teal-700 dark:text-teal-400" />
                              )}
                              <span className="max-w-[180px] truncate">
                                {readerLanguage === 'om' ? 'Boq.' : 'Ch.'} {ch.chapterNumber}: {ch.chapterTitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {sourceKind === 'custom' && (
            <div className="space-y-2.5">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={readerLanguage === 'om' ? 'Mata-duree barreeffamaa...' : 'Reading title...'}
                aria-label="Custom reading title"
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <textarea
                rows={4}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder={READER_CUSTOM_DEFAULTS[readerLanguage].placeholder}
                aria-label={`Custom ${readerLangInfo.label} passage`}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}
        </div>
      </section>

      {/* Phone-Speaker Continuous Chapter Playback Controls Bar */}
      {(() => {
        const chapterTotal =
          sourceKind === 'book'
            ? selectedBookObj?.chapters.length ?? 0
            : sourceKind === 'builtin'
              ? activePassages.length
              : sourceKind === 'project'
                ? visibleProjects.length
                : 1;
        const chapterPos =
          sourceKind === 'book'
            ? Math.min(Math.max(1, chapterTotal), selectedChapterIdx + 1)
            : sourceKind === 'builtin'
              ? Math.max(1, activePassages.findIndex((p) => p.id === selectedBuiltinId) + 1)
              : sourceKind === 'project'
                ? Math.max(1, visibleProjects.findIndex((p) => p.id === selectedProjectObj?.id) + 1)
                : 1;
        const hasPrevChapter = chapterPos > 1;
        const hasNextChapter = chapterPos < chapterTotal;
        const hasPausedPosition =
          !isPlaying && playbackProgress.elapsedSec > 0.2 && playbackProgress.durationSec > 0;

        return (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlayPause}
                  className="inline-flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {isLoadingClip ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>
                    {isLoadingClip
                      ? 'Preparing Chapter...'
                      : isPlaying
                        ? 'Pause Chapter'
                        : hasPausedPosition
                          ? 'Resume Chapter'
                          : 'Play Chapter Continuous'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!hasPrevChapter}
                  onClick={() => navigateChapter(-1)}
                  aria-label="Previous chapter"
                  className="inline-flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev Ch</span>
                </button>

                <button
                  type="button"
                  disabled={!hasNextChapter}
                  onClick={() => navigateChapter(1)}
                  aria-label="Next chapter"
                  className="inline-flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>Next Ch</span>
                  <ChevronRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={!isPlaying && !isLoadingClip && !hasPausedPosition}
                  onClick={() => stopAllPlayback(false)}
                  aria-label="Stop narration"
                  className="inline-flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </button>

                <span className="ml-1 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  {chapterTotal > 1 ? `Ch. ${chapterPos}/${chapterTotal}` : 'Full Chapter'} · {totalWords} words
                  {playbackProgress.durationSec > 0
                    ? ` · ${formatReaderDuration(playbackProgress.elapsedSec)} / ${formatReaderDuration(playbackProgress.durationSec)}`
                    : ''}
                </span>
              </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Headphones className="h-3.5 w-3.5 text-slate-500" />
              <select
                aria-label="Reader speech engine"
                value={engine}
                onChange={(e) => {
                  stopAllPlayback(false);
                  setEngine(e.target.value as ReaderEngine);
                }}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="gemini">
                  {readerLangInfo.engineLabel}
                  {resolvedDataMode === 'low'
                    ? ' (Low Data)'
                    : resolvedDataMode === 'unlimited'
                      ? ' (Unlimited HQ)'
                      : ''}
                </option>
                <option value="browser">
                  {readerLanguage === 'om'
                    ? `Afaan Oromoo OS Voice (${
                        preferredVoices.om === OROMO_OS_BUILTIN_NEURAL
                          ? 'Built-in Neural'
                          : preferredVoices.om === OROMO_OS_BUILTIN_FORMANT
                            ? 'Offline Synth · 0 KB'
                            : browserVoiceCount > 0
                              ? `${browserVoiceCount} Native · 0 KB`
                              : 'Qubee Phonetic · 0 KB'
                      })`
                    : `OS / Phone Voice (${
                        browserVoiceCount > 0
                          ? `${browserVoiceCount} ${readerLanguage}`
                          : `${readerLangInfo.shortLabel} Phonetic`
                      } · 0 KB Data)`}
                </option>
              </select>
            </div>

            {engine === 'browser' && readerLanguage === 'om' && onChangePreferredVoice && (
              <select
                aria-label="Afaan Oromoo OS voice"
                value={preferredVoices.om ?? ''}
                onChange={(e) => {
                  stopAllPlayback(false);
                  onChangePreferredVoice('om', e.target.value);
                }}
                className="min-h-[36px] max-w-[260px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="">
                  {voices.om.length > 0
                    ? 'Auto: Native om-ET OS Voice'
                    : 'Auto: Qubee Phonetic OS Voice (0 KB)'}
                </option>
                <option value={OROMO_OS_BUILTIN_NEURAL}>
                  Afaan Oromoo Built-in Neural OS Voice
                </option>
                <option value={OROMO_OS_BUILTIN_FORMANT}>
                  Afaan Oromoo Offline Qubee Synth OS Voice (0 KB)
                </option>
                {voices.all.map((v, idx) => {
                  const key = getVoiceKey(v);
                  return (
                    <option key={`${key}::${idx}`} value={key}>
                      {v.name} ({v.lang})
                    </option>
                  );
                })}
              </select>
            )}

            {engine === 'gemini' && (
              <>
                <select
                  aria-label="Gemini narrator voice"
                  value={settings.geminiVoiceName}
                  onChange={(e) => {
                    stopAllPlayback(false);
                    onChangeSettings({
                      ...settings,
                      geminiVoiceName: e.target.value as GeminiVoiceName,
                    });
                  }}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {GEMINI_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`${readerLangInfo.label} speaker tone`}
                  value={settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET}
                  onChange={(e) => {
                    stopAllPlayback(false);
                    onChangeSettings({
                      ...settings,
                      oromoTonePreset: e.target.value as OromoTonePresetId,
                    });
                  }}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {Object.values(OROMO_TONE_PRESETS).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.shortLabel}
                    </option>
                  ))}
                </select>
              </>
            )}

            <select
              aria-label="Reading speed"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value={0.5}>0.5x Ultra Slow</option>
              <option value={0.75}>0.75x Slow</option>
              <option value={0.9}>0.9x Clear</option>
              <option value={1.0}>1.0x Normal</option>
              <option value={1.15}>1.15x Brisk</option>
              <option value={1.3}>1.3x Fast</option>
              <option value={1.5}>1.5x Rapid</option>
              <option value={2.0}>2.0x Turbo</option>
            </select>

            <div
              role="group"
              aria-label="Text size"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              {(['sm', 'md', 'lg', 'xl'] as TextSizeOption[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setTextSize(sz)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold uppercase ${
                    textSize === sz
                      ? 'bg-white text-teal-800 shadow-2xs dark:bg-slate-700 dark:text-teal-200'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Reader data usage mode"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              {(
                [
                  { id: 'low', label: 'Low Data' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'unlimited', label: 'Unlimited' },
                ] as const
              ).map((opt) => {
                const active = resolvedDataMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChangeSettings({
                        ...settings,
                        dataUsageMode: opt.id,
                        lowDataMode: opt.id === 'low',
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                      active
                        ? opt.id === 'low'
                          ? 'bg-amber-100 text-amber-950 dark:bg-amber-900/70 dark:text-amber-100'
                          : opt.id === 'unlimited'
                            ? 'bg-teal-700 text-white dark:bg-teal-600'
                            : 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {opt.id === 'low' && <Zap className="h-3 w-3" />}
                    {opt.id === 'unlimited' && <InfinityIcon className="h-3 w-3" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {((sourceKind === 'book' && (selectedBookObj?.chapters.length ?? 0) > 1) ||
              sourceKind === 'builtin' ||
              (sourceKind === 'project' && visibleProjects.length > 1)) && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoAdvanceChapter}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAutoAdvanceChapter(next);
                    setAutoAdvance(true);
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                />
                {readerLanguage === 'om' ? 'Boqonnaa Itti Aanu' : 'Auto-Next Chapter'}
              </label>
            )}

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoScrollFollow}
                onChange={(e) => setAutoScrollFollow(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
              />
              {readerLanguage === 'om' ? 'Hordoffii Ofumaan' : 'Auto-Scroll'}
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={loopContinuous}
                onChange={(e) => setLoopContinuous(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
              />
              <Repeat className="h-3 w-3" />
              {readerLanguage === 'om' ? 'Irra Deebi\'i' : 'Loop'}
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoGenerateMedia}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoGenerateMedia(next);
                  if (!next) {
                    workerAbortRef.current?.abort();
                  } else {
                    setWorkerTick((t) => t + 1);
                  }
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
              />
              Auto MP3, MP4, WAV &amp; WebM
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={settings.enableCharacterVoices !== false}
                onChange={(e) => {
                  stopAllPlayback(false);
                  onChangeSettings({
                    ...settings,
                    enableCharacterVoices: e.target.checked,
                  });
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
              />
              {readerLanguage === 'om' ? 'Sagalee Dhiiraa / Dhalaa' : 'Character Voices (Gender & Age)'}
            </label>
          </div>
        </div>

        {playbackProgress.durationSec > 0 && (
          <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {formatReaderDuration(playbackProgress.elapsedSec)}
            </span>
            <input
              type="range"
              aria-label="Continuous chapter playback position"
              min={0}
              max={playbackProgress.durationSec}
              step={0.25}
              value={Math.min(playbackProgress.elapsedSec, playbackProgress.durationSec)}
              onChange={(e) => seekChapterToTime(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-teal-700 dark:accent-teal-400"
            />
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {formatReaderDuration(playbackProgress.durationSec)}
            </span>
          </div>
        )}

        {activeSpeakerLabel && (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>Active Voice: {activeSpeakerLabel}</span>
          </div>
        )}

        {settings.enableCharacterVoices !== false && resolvedCast.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Character Voice Cast ({resolvedCast.length})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Male / Female (Dhiira / Dhalaa) · Child / Young / Adult / Elder
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {resolvedCast.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {ch.name}
                    </span>
                    <span className="shrink-0 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                      {formatCharacterBadge(ch.gender, ch.ageGroup)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <select
                      aria-label={`Gender for ${ch.name}`}
                      value={ch.gender}
                      onChange={(e) =>
                        handleUpdateReaderCharacter(ch.id, {
                          gender: e.target.value as CharacterGender,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="neutral">Narrator</option>
                    </select>
                    <select
                      aria-label={`Age for ${ch.name}`}
                      value={ch.ageGroup}
                      onChange={(e) =>
                        handleUpdateReaderCharacter(ch.id, {
                          ageGroup: e.target.value as CharacterAgeGroup,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="child">Child</option>
                      <option value="young">Young</option>
                      <option value="adult">Adult</option>
                      <option value="elder">Elder</option>
                    </select>
                    <select
                      aria-label={`Voice for ${ch.name}`}
                      value={ch.voiceName}
                      onChange={(e) =>
                        handleUpdateReaderCharacter(ch.id, {
                          voiceName: e.target.value as GeminiVoiceName,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {GEMINI_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {exportRenderState.active && (
          <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-900 dark:bg-teal-950/30">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-teal-950 dark:text-teal-100">
                {exportRenderState.label}
              </span>
              <div className="flex items-center gap-2.5">
                <span className="font-mono font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
                  {exportRenderState.pct}%
                </span>
                <button
                  type="button"
                  onClick={() => exportAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-teal-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <X className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
            <progress
              value={exportRenderState.pct}
              max={100}
              aria-label="Reader audio or video export progress"
              className="mt-2 h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-teal-200/70 [&::-webkit-progress-value]:bg-teal-700 dark:[&::-webkit-progress-bar]:bg-teal-900 dark:[&::-webkit-progress-value]:bg-teal-400"
            />
          </div>
        )}

        {(readerError || exportStatus) && (
          <div className="mt-3 space-y-1.5">
            {readerError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                <span>{readerError}</span>
                {engine === 'gemini' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEngine('browser');
                        setReaderError(null);
                      }}
                      className="rounded-md bg-amber-200/80 px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-300 dark:bg-amber-800 dark:text-amber-100"
                    >
                      Switch to OS Phone Voice
                    </button>
                    <button
                      type="button"
                      disabled={exportRenderState.active}
                      onClick={() => void handleExportPassageVideo(true, 'mp4')}
                      className="rounded-md border border-amber-400 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                    >
                      Export Offline MP4
                    </button>
                  </div>
                )}
              </div>
            )}
            {exportStatus && !readerError && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
                {exportStatus}
              </div>
            )}
          </div>
        )}
          </section>
        );
      })()}

      {/* Collapsible Qubee Pronunciation Guide */}
      {showQubeeGuide && (
        <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-900 dark:bg-teal-950/20">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Seera Dubbisa Qubee Afaan Oromoo
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Kaardii Qubee kamiyyuu tuquun sagalee fakkeenyaa bilbila keessan irratti dhaggeeffadhaa.
              </p>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {QUBEE_PRONUNCIATION_GUIDE.map((item) => {
              const wordOnly = item.example.split(' ')[0];
              const isHearing = speakingWordKey === `guide-${item.symbol}`;
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() =>
                    void handlePronounceSinglePhrase(wordOnly, `guide-${item.symbol}`)
                  }
                  className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-teal-500 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-base font-bold text-teal-700 dark:text-teal-400">
                        {item.symbol}
                      </span>
                      <Volume2
                        className={`h-3.5 w-3.5 ${
                          isHearing
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-400'
                        }`}
                      />
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.name}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                      {item.soundHint}
                    </p>
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-1.5 text-[11px] font-medium text-teal-800 dark:border-slate-800 dark:text-teal-300">
                    {item.example}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Fixed Chapter Size Studio + Complete Chapter MP3 / MP4 / WAV / WebM / SRT Downloads */}
      {autoMediaScope.whole && autoMediaScope.units.length > 0 && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Chapter MP3, MP4, WAV &amp; WebM Downloads ({autoMediaScope.units.length}{' '}
                {sourceKind === 'book' ? 'Chapters' : 'Sections'} + Whole)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Every chapter or full-length audiobook up to 06:59:00 renders into real playable MP3 (CBR + ID3v2), MP4 (H.264/AAC), WAV, WebM &amp; synchronized SRT subtitles locked to your chapter file size budget.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClearScopeAutoMedia}
                className="min-h-[34px] whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Re-render All
              </button>
            </div>
          </div>

          {/* Fixed Chapter Size Control Studio */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Fixed Size per Chapter
                  </span>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={resolvedFixedSize.enabled}
                    onChange={(e) => handleUpdateFixedSize({ enabled: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                  />
                  <span>Uniform Size Lock</span>
                </label>

                {resolvedFixedSize.enabled && (
                  <div
                    role="group"
                    aria-label="Chapter byte enforcement mode"
                    className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
                  >
                    {(
                      [
                        { id: 'exact-lock', label: 'Exact Byte Lock', icon: Lock },
                        { id: 'max-cap', label: 'Max Size Cap', icon: Unlock },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = resolvedFixedSize.mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleUpdateFixedSize({ mode: m.id as FixedSizeMode })}
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-teal-700 text-white dark:bg-teal-600'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Batch ZIP Archive Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={batchExportState.active}
                  onClick={() => void handleDownloadAllChaptersZip('mp3')}
                  className="inline-flex min-h-[32px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Archive className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>All MP3 (.zip)</span>
                </button>
                <button
                  type="button"
                  disabled={batchExportState.active}
                  onClick={() => void handleDownloadAllChaptersZip('mp4')}
                  className="inline-flex min-h-[32px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Archive className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>All MP4 (.zip)</span>
                </button>
                <button
                  type="button"
                  disabled={batchExportState.active}
                  onClick={() => void handleDownloadAllChaptersZip('both')}
                  className="inline-flex min-h-[32px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>Full Chapter Pack (.zip)</span>
                </button>
              </div>
            </div>

            {resolvedFixedSize.enabled && (
              <div className="mt-3 grid gap-3 border-t border-slate-200/80 pt-3 dark:border-slate-700/80 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {(
                    ['compact', 'standard', 'studio', 'longform'] as Exclude<FixedSizePresetId, 'custom'>[]
                  ).map((presetId) => {
                    const preset = FIXED_SIZE_PRESETS[presetId];
                    const selected = resolvedFixedSize.preset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() =>
                          handleUpdateFixedSize({
                            preset: presetId,
                            audioTargetMb: preset.audioMb,
                            videoTargetMb: preset.videoMb,
                          })
                        }
                        className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-teal-700 dark:text-teal-400 tabular-nums">
                          {preset.shortLabel}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handleUpdateFixedSize({ preset: 'custom' })}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      resolvedFixedSize.preset === 'custom'
                        ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">Custom Target</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {resolvedFixedSize.audioTargetMb} MB · {resolvedFixedSize.videoTargetMb} MB
                    </div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Audio MB</span>
                    <input
                      type="number"
                      min={0.25}
                      max={2048}
                      step={0.25}
                      value={resolvedFixedSize.audioTargetMb}
                      onChange={(e) => {
                        const v = Math.max(0.25, Math.min(2048, Number(e.target.value) || 2));
                        handleUpdateFixedSize({ preset: 'custom', audioTargetMb: v });
                      }}
                      className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Video MB</span>
                    <input
                      type="number"
                      min={0.5}
                      max={4096}
                      step={0.5}
                      value={resolvedFixedSize.videoTargetMb}
                      onChange={(e) => {
                        const v = Math.max(0.5, Math.min(4096, Number(e.target.value) || 6));
                        handleUpdateFixedSize({ preset: 'custom', videoTargetMb: v });
                      }}
                      className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <div className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                    ~{previewAudioKbps} kbps MP3 · {previewVideoPlan.width}x{previewVideoPlan.height} {Math.round(previewVideoPlan.videoBitrate / 1000)} kbps MP4
                  </div>
                </div>
              </div>
            )}

            {batchExportState.active && (
              <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {batchExportState.label}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                      {batchExportState.pct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => exportAbortRef.current?.abort()}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <X className="h-3 w-3" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
                <progress
                  value={batchExportState.pct}
                  max={100}
                  aria-label="Chapter archive packaging progress"
                  className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-teal-700 dark:[&::-webkit-progress-bar]:bg-slate-700 dark:[&::-webkit-progress-value]:bg-teal-400"
                />
              </div>
            )}
          </div>

          {/* Whole Book / Document Combined Export Row */}
          {(() => {
            const isLowData = resolvedDataMode === 'low';
            const whole = autoMediaScope.whole!;
            const wholeEntry = mediaMap[whole.key];
            const isWholeMp3Ready = Boolean(wholeEntry?.mp3Blob && wholeEntry.mp3FileName);
            const isWholeWavReady = Boolean(wholeEntry?.audioBlob && wholeEntry.audioFileName);
            const isWholeMp4Ready = Boolean(wholeEntry?.mp4Blob && wholeEntry.mp4FileName);
            const isWholeWebmReady = Boolean(wholeEntry?.videoBlob && wholeEntry.videoFileName);
            const wholeAudioFmt = previewAudioFormat[whole.key] ?? (isWholeMp3Ready ? 'mp3' : 'wav');
            const wholeVideoFmt = previewVideoFormat[whole.key] ?? (isWholeMp4Ready ? 'mp4' : 'webm');
            const activeWholeAudioUrl =
              wholeAudioFmt === 'mp3'
                ? wholeEntry?.mp3Url || wholeEntry?.audioUrl
                : wholeEntry?.audioUrl || wholeEntry?.mp3Url;
            const activeWholeVideoUrl =
              wholeVideoFmt === 'mp4'
                ? wholeEntry?.mp4Url || wholeEntry?.videoUrl
                : wholeEntry?.videoUrl || wholeEntry?.mp4Url;
            const isWholeActive =
              wholeEntry?.status === 'audio' || wholeEntry?.status === 'video';
            const isWholePreviewOpen = expandedPreviewKey === whole.key;

            return (
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 dark:border-teal-800/70 dark:bg-teal-950/20">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                      {whole.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                      {isLowData && !isWholeMp3Ready && !isWholeActive && !pendingAutoDownload
                        ? 'Paused (Low Data Mode) · Tap any format below to generate & download'
                        : isWholeMp3Ready || isWholeMp4Ready
                          ? [
                              wholeEntry?.mp3Blob ? `MP3 ${formatReaderBytes(wholeEntry.mp3Blob.size)}` : null,
                              wholeEntry?.mp4Blob ? `MP4 ${formatReaderBytes(wholeEntry.mp4Blob.size)}` : null,
                              wholeEntry?.audioDurationSec ? formatReaderDuration(wholeEntry.audioDurationSec) : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : wholeEntry?.statusLabel || whole.subtitle}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(whole.key, 'mp3')}
                      className={`inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        isWholeMp3Ready
                          ? 'border-teal-600/50 bg-white text-teal-900 hover:bg-teal-50 dark:border-teal-500/50 dark:bg-slate-900 dark:text-teal-200'
                          : 'border-slate-200 bg-white/80 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {pendingAutoDownload?.key === whole.key && pendingAutoDownload.kind === 'mp3' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700 dark:text-teal-400" />
                      ) : (
                        <FileAudio className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                      )}
                      <span className="tabular-nums">
                        {isWholeMp3Ready
                          ? `MP3 (${formatReaderBytes(wholeEntry!.mp3Blob!.size)})`
                          : wholeEntry?.status === 'audio'
                            ? `MP3 ${wholeEntry.progressPct}%`
                            : 'Whole MP3'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(whole.key, 'wav')}
                      className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Music className="h-3.5 w-3.5 text-slate-500" />
                      <span className="tabular-nums">
                        {isWholeWavReady
                          ? `WAV (${formatReaderBytes(wholeEntry!.audioBlob!.size)})`
                          : 'WAV'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(whole.key, 'mp4')}
                      className={`inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        isWholeMp4Ready
                          ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
                          : 'border border-slate-200 bg-white/80 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {pendingAutoDownload?.key === whole.key && pendingAutoDownload.kind === 'mp4' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Video className="h-3.5 w-3.5" />
                      )}
                      <span className="tabular-nums">
                        {isWholeMp4Ready
                          ? `MP4 (${formatReaderBytes(wholeEntry!.mp4Blob!.size)})`
                          : wholeEntry?.status === 'video'
                            ? `MP4 ${wholeEntry.progressPct}%`
                            : 'Whole MP4'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(whole.key, 'webm')}
                      className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Film className="h-3.5 w-3.5 text-slate-500" />
                      <span className="tabular-nums">
                        {isWholeWebmReady
                          ? `WebM (${formatReaderBytes(wholeEntry!.videoBlob!.size)})`
                          : 'WebM'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadUnitSrt(
                          whole.title,
                          whole.fileSlug,
                          whole.paragraphs,
                          whole.key,
                          'srt'
                        )
                      }
                      className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Subtitles className="h-3.5 w-3.5 text-slate-500" />
                      <span>SRT</span>
                    </button>

                    {(isWholeMp3Ready || isWholeWavReady || isWholeMp4Ready || isWholeWebmReady) && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPreviewKey((curr) => (curr === whole.key ? null : whole.key))
                        }
                        className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        <span>{isWholePreviewOpen ? 'Hide' : 'Play'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {wholeEntry?.status === 'error' && wholeEntry.error && (
                  <div className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    {wholeEntry.error} (Tap MP3 or MP4 to retry)
                  </div>
                )}

                {isWholePreviewOpen &&
                  (isWholeMp3Ready || isWholeWavReady || isWholeMp4Ready || isWholeWebmReady) && (
                    <div className="mt-3 grid gap-3 border-t border-teal-200/70 pt-3 dark:border-teal-800/60 md:grid-cols-2">
                      {activeWholeAudioUrl && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            <span>Audio Player ({wholeAudioFmt.toUpperCase()})</span>
                            {isWholeMp3Ready && isWholeWavReady && (
                              <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                                {(['mp3', 'wav'] as const).map((fmt) => (
                                  <button
                                    key={fmt}
                                    type="button"
                                    onClick={() =>
                                      setPreviewAudioFormat((p) => ({ ...p, [whole.key]: fmt }))
                                    }
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                      wholeAudioFmt === fmt
                                        ? 'bg-teal-700 text-white'
                                        : 'text-slate-600 dark:text-slate-400'
                                    }`}
                                  >
                                    {fmt}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <audio
                            controls
                            preload="metadata"
                            src={activeWholeAudioUrl}
                            onPlay={(e) => {
                              activatePhoneSpeakerSession(whole.title);
                              void playMediaElementOnSpeaker(e.currentTarget, whole.title).catch(
                                () => undefined
                              );
                            }}
                            className="h-10 w-full"
                          />
                        </div>
                      )}
                      {activeWholeVideoUrl && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            <span>Video Player ({wholeVideoFmt.toUpperCase()})</span>
                            {isWholeMp4Ready && isWholeWebmReady && (
                              <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                                {(['mp4', 'webm'] as const).map((fmt) => (
                                  <button
                                    key={fmt}
                                    type="button"
                                    onClick={() =>
                                      setPreviewVideoFormat((p) => ({ ...p, [whole.key]: fmt }))
                                    }
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                      wholeVideoFmt === fmt
                                        ? 'bg-teal-700 text-white'
                                        : 'text-slate-600 dark:text-slate-400'
                                    }`}
                                  >
                                    {fmt}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={activeWholeVideoUrl}
                            onPlay={() => activatePhoneSpeakerSession(whole.title)}
                            className="max-h-52 w-full rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  )}
              </div>
            );
          })()}

          {/* Individual Chapter / Section Cards */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {autoMediaScope.units.map((unit) => {
              const entry = mediaMap[unit.key];
              const isMp3Ready = Boolean(entry?.mp3Blob && entry.mp3FileName);
              const isWavReady = Boolean(entry?.audioBlob && entry.audioFileName);
              const isMp4Ready = Boolean(entry?.mp4Blob && entry.mp4FileName);
              const isWebmReady = Boolean(entry?.videoBlob && entry.videoFileName);
              const unitAudioFmt = previewAudioFormat[unit.key] ?? (isMp3Ready ? 'mp3' : 'wav');
              const unitVideoFmt = previewVideoFormat[unit.key] ?? (isMp4Ready ? 'mp4' : 'webm');
              const activeUnitAudioUrl =
                unitAudioFmt === 'mp3'
                  ? entry?.mp3Url || entry?.audioUrl
                  : entry?.audioUrl || entry?.mp3Url;
              const activeUnitVideoUrl =
                unitVideoFmt === 'mp4'
                  ? entry?.mp4Url || entry?.videoUrl
                  : entry?.videoUrl || entry?.mp4Url;
              const isPreviewOpen = expandedPreviewKey === unit.key;
              const isSelectedChapter =
                (sourceKind === 'book' && unit.chapterIdx === selectedChapterIdx) ||
                (sourceKind === 'builtin' && unit.builtinId === selectedBuiltinId) ||
                (sourceKind !== 'book' &&
                  sourceKind !== 'builtin' &&
                  unit.startParaIdx === currentParaIdx);

              const isUnitSelected =
                sourceKind === 'book'
                  ? unit.chapterIdx === selectedChapterIdx
                  : sourceKind === 'builtin'
                    ? unit.builtinId === selectedBuiltinId
                    : currentParaIdx >= (unit.startParaIdx ?? 0) &&
                      currentParaIdx < (unit.startParaIdx ?? 0) + unit.paragraphs.length;
              const isListeningUnit = isPlaying && isUnitSelected;

              return (
                <div
                  key={unit.key}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                    isSelectedChapter
                      ? 'border-teal-600 bg-teal-50/40 dark:border-teal-500 dark:bg-teal-950/20'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/30'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (sourceKind === 'book' && unit.chapterIdx !== undefined) {
                            setSelectedChapterIdx(unit.chapterIdx);
                            setCurrentParaIdx(0);
                          } else if (sourceKind === 'builtin' && unit.builtinId) {
                            setSelectedBuiltinId(unit.builtinId);
                            setCurrentParaIdx(0);
                          } else if (unit.startParaIdx !== undefined) {
                            setCurrentParaIdx(unit.startParaIdx);
                          }
                        }}
                        className="min-w-0 truncate text-left text-xs font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-300"
                      >
                        {unit.title}
                      </button>
                      <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide text-teal-700 tabular-nums dark:text-teal-400">
                        {unit.shortLabel} · {formatReaderDuration(unit.estDurationSec)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {entry?.status === 'ready'
                        ? [
                            entry.mp3Blob ? `MP3 ${formatReaderBytes(entry.mp3Blob.size)}` : null,
                            entry.mp4Blob ? `MP4 ${formatReaderBytes(entry.mp4Blob.size)}` : null,
                            entry.mp3BitrateKbps ? `${entry.mp3BitrateKbps} kbps` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : entry?.statusLabel || unit.subtitle}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleListenOnlineUnit(unit)}
                      className={`inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        isListeningUnit
                          ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                          : 'border-teal-600/50 bg-teal-50/80 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200'
                      }`}
                    >
                      {isListeningUnit ? (
                        <Pause className="h-3 w-3" />
                      ) : (
                        <Headphones className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                      )}
                      <span>{isListeningUnit ? 'Pause' : 'Listen'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(unit.key, 'mp3')}
                      className={`inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        isMp3Ready
                          ? 'border-teal-600/40 bg-white text-teal-900 hover:bg-teal-50 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200'
                          : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {pendingAutoDownload?.key === unit.key && pendingAutoDownload.kind === 'mp3' ? (
                        <Loader2 className="h-3 w-3 animate-spin text-teal-700 dark:text-teal-400" />
                      ) : (
                        <Download className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                      )}
                      <span className="tabular-nums">
                        {isMp3Ready
                          ? `MP3 ${formatReaderBytes(entry!.mp3Blob!.size)}`
                          : entry?.status === 'audio'
                            ? `MP3 ${entry.progressPct}%`
                            : 'MP3'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(unit.key, 'wav')}
                      className="inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <span>{isWavReady ? 'WAV' : 'WAV'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(unit.key, 'mp4')}
                      className={`inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isMp4Ready
                          ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
                          : 'border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {pendingAutoDownload?.key === unit.key && pendingAutoDownload.kind === 'mp4' ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      <span className="tabular-nums">
                        {isMp4Ready
                          ? `MP4 ${formatReaderBytes(entry!.mp4Blob!.size)}`
                          : entry?.status === 'video'
                            ? `MP4 ${entry.progressPct}%`
                            : 'MP4'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestAutoMediaDownload(unit.key, 'webm')}
                      className="inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <span>{isWebmReady ? 'WebM' : 'WebM'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadUnitSrt(
                          unit.title,
                          unit.fileSlug,
                          unit.paragraphs,
                          unit.key,
                          'srt'
                        )
                      }
                      aria-label={`Download SRT subtitles for ${unit.title}`}
                      className="inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <span>SRT</span>
                    </button>

                    {(isMp3Ready || isWavReady || isMp4Ready || isWebmReady) && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPreviewKey((curr) => (curr === unit.key ? null : unit.key))
                        }
                        aria-label={`Play ${unit.title} media preview`}
                        className="inline-flex min-h-[30px] whitespace-nowrap shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Volume2 className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                        <span>{isPreviewOpen ? 'Hide' : 'Play'}</span>
                      </button>
                    )}
                  </div>

                  {entry?.status === 'error' && entry.error && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">
                      {entry.error} (Tap MP3 or MP4 to retry)
                    </div>
                  )}

                  {isPreviewOpen && (isMp3Ready || isWavReady || isMp4Ready || isWebmReady) && (
                    <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                      {activeUnitAudioUrl && (
                        <div className="space-y-1">
                          {isMp3Ready && isWavReady && (
                            <div className="flex items-center justify-end gap-1">
                              {(['mp3', 'wav'] as const).map((fmt) => (
                                <button
                                  key={fmt}
                                  type="button"
                                  onClick={() =>
                                    setPreviewAudioFormat((p) => ({ ...p, [unit.key]: fmt }))
                                  }
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                    unitAudioFmt === fmt
                                      ? 'bg-teal-700 text-white'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {fmt}
                                </button>
                              ))}
                            </div>
                          )}
                          <audio
                            controls
                            preload="metadata"
                            src={activeUnitAudioUrl}
                            onPlay={(e) => {
                              activatePhoneSpeakerSession(unit.title);
                              void playMediaElementOnSpeaker(e.currentTarget, unit.title).catch(
                                () => undefined
                              );
                            }}
                            className="h-9 w-full"
                          />
                        </div>
                      )}
                      {activeUnitVideoUrl && (
                        <div className="space-y-1">
                          {isMp4Ready && isWebmReady && (
                            <div className="flex items-center justify-end gap-1">
                              {(['mp4', 'webm'] as const).map((fmt) => (
                                <button
                                  key={fmt}
                                  type="button"
                                  onClick={() =>
                                    setPreviewVideoFormat((p) => ({ ...p, [unit.key]: fmt }))
                                  }
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                    unitVideoFmt === fmt
                                      ? 'bg-teal-700 text-white'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {fmt}
                                </button>
                              ))}
                            </div>
                          )}
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={activeUnitVideoUrl}
                            onPlay={() => activatePhoneSpeakerSession(unit.title)}
                            className="max-h-40 w-full rounded-md border border-slate-200 bg-slate-950 dark:border-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Reader Stage + Word Syllable Inspector */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Interactive Reading Canvas */}
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-7">
          <header className="mb-5 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                {(readerDoc.literaryRegister || readerDoc.formatStyle || readerDoc.narrativeArcBeat) && (
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                    {[readerDoc.literaryRegister, readerDoc.formatStyle, readerDoc.narrativeArcBeat]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  {readerDoc.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {readerDoc.subtitle}
                  {readerDoc.settingCue ? ` · ${readerDoc.settingCue}` : ''}
                </p>
              </div>
              {((sourceKind === 'book' && (selectedBookObj?.chapters.length ?? 0) > 1) ||
                (sourceKind === 'builtin' && activePassages.length > 1) ||
                (sourceKind === 'project' && visibleProjects.length > 1)) && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={
                      sourceKind === 'book'
                        ? selectedChapterIdx <= 0
                        : sourceKind === 'builtin'
                          ? activePassages.findIndex((p) => p.id === selectedBuiltinId) <= 0
                          : visibleProjects.findIndex((p) => p.id === selectedProjectObj?.id) <= 0
                    }
                    onClick={() => navigateChapter(-1)}
                    className="inline-flex min-h-[34px] whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>{readerLanguage === 'om' ? 'Duraa' : 'Prev Ch'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      sourceKind === 'book'
                        ? selectedChapterIdx >= (selectedBookObj?.chapters.length ?? 1) - 1
                        : sourceKind === 'builtin'
                          ? activePassages.findIndex((p) => p.id === selectedBuiltinId) >=
                            activePassages.length - 1
                          : visibleProjects.findIndex((p) => p.id === selectedProjectObj?.id) >=
                            visibleProjects.length - 1
                    }
                    onClick={() => navigateChapter(1)}
                    className="inline-flex min-h-[34px] whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <span>{readerLanguage === 'om' ? 'Itti Aanu' : 'Next Ch'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* In-Chapter Qubee Search Bar */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchMatchCursor(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMatchIndices.length > 0) {
                      e.preventDefault();
                      jumpToSearchMatch(e.shiftKey ? searchMatchCursor - 1 : searchMatchCursor + 1);
                    }
                  }}
                  placeholder={
                    readerLanguage === 'om'
                      ? 'Boqonnaa kana keessaa jecha barbaadi...'
                      : 'Search within this chapter...'
                  }
                  aria-label="Search within current chapter"
                  className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
                />
              </div>
              {normalizedSearch && (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                    {searchMatchIndices.length === 0
                      ? '0'
                      : `${(searchMatchCursor % searchMatchIndices.length) + 1}/${searchMatchIndices.length}`}
                  </span>
                  <button
                    type="button"
                    disabled={searchMatchIndices.length === 0}
                    onClick={() => jumpToSearchMatch(searchMatchCursor - 1)}
                    aria-label="Previous search match"
                    className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={searchMatchIndices.length === 0}
                    onClick={() => jumpToSearchMatch(searchMatchCursor + 1)}
                    aria-label="Next search match"
                    className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {readerDoc.epigraph && (
              <blockquote className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-center dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-sm italic text-slate-700 dark:text-slate-300">
                  &ldquo;{readerDoc.epigraph.quote}&rdquo;
                </p>
                {readerDoc.epigraph.attribution && (
                  <footer className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    — {readerDoc.epigraph.attribution}
                  </footer>
                )}
              </blockquote>
            )}
          </header>

          <div className="mx-auto max-w-3xl space-y-5">
            {readerDoc.paragraphs.map((para, pIdx) => {
              const isCurrent = pIdx === currentParaIdx;
              const isHugeDoc = readerDoc.paragraphs.length > 40;
              const isSearchHitPara = Boolean(normalizedSearch && searchMatchIndices.includes(pIdx));
              const isInteractiveWindow =
                !isHugeDoc ||
                Math.abs(pIdx - currentParaIdx) <= 6 ||
                pIdx === interactiveParaIdx ||
                isSearchHitPara;

              return (
                <div
                  key={`${readerDoc.key}-p-${pIdx}`}
                  ref={(el) => {
                    paraRefs.current[pIdx] = el;
                  }}
                  onDoubleClick={() => seekChapterToPara(pIdx)}
                  className={`rounded-lg transition-colors ${
                    isCurrent && isPlaying
                      ? '-mx-3 bg-teal-50/70 px-3 py-2 dark:bg-teal-950/30'
                      : isSearchHitPara && normalizedSearch
                        ? '-mx-2 bg-amber-50/50 px-2 py-1 dark:bg-amber-950/20'
                        : ''
                  }`}
                >
                  {para.heading && (
                    <h3 className="mb-2 pt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {para.heading}
                    </h3>
                  )}

                  {isInteractiveWindow ? (
                    <p className={`${TEXT_SIZE_CLASSES[textSize]} leading-relaxed text-slate-900 dark:text-slate-100`}>
                      {para.text.split(/\s+/).filter(Boolean).map((token, wIdx) => {
                        const { leading, core, trailing } = splitWordToken(token);
                        const isKaraokeWord =
                          isCurrent && isPlaying && activeWordSyncIdx === wIdx;
                        if (!core) {
                          return (
                            <span key={`${readerDoc.key}-p-${pIdx}-w-${wIdx}`}>
                              {token}{' '}
                            </span>
                          );
                        }

                        const displayCore = showSyllables
                          ? syllabifyReaderWord(core, readerLanguage).join('·')
                          : core;
                        const isInspected =
                          core.toLowerCase() === wordAnalysis.word.toLowerCase();
                        const isSearchMatchToken = Boolean(
                          normalizedSearch && core.toLowerCase().includes(normalizedSearch)
                        );

                        return (
                          <span key={`${readerDoc.key}-p-${pIdx}-w-${wIdx}`}>
                            {leading}
                            <button
                              type="button"
                              onClick={() => setSelectedWord(core)}
                              className={`inline rounded-xs px-0.5 transition-colors ${
                                isKaraokeWord
                                  ? 'bg-amber-200/90 font-semibold text-slate-950 underline decoration-teal-700 decoration-2 underline-offset-4 dark:bg-amber-500/35 dark:text-amber-100 dark:decoration-amber-400'
                                  : isSearchMatchToken
                                    ? 'bg-amber-200/80 font-semibold text-slate-950 dark:bg-amber-600/45 dark:text-amber-100'
                                    : isInspected
                                      ? 'bg-teal-200/80 font-semibold text-teal-950 dark:bg-teal-800/80 dark:text-teal-100'
                                      : 'hover:bg-teal-100/70 dark:hover:bg-teal-900/50'
                              }`}
                            >
                              {readerLanguage === 'om' && !showSyllables
                                ? renderQubeeHighlightedToken(displayCore, highlightLongVowels)
                                : displayCore}
                            </button>
                            {trailing}{' '}
                          </span>
                        );
                      })}
                    </p>
                  ) : (
                    <p
                      onClick={() => setInteractiveParaIdx(pIdx)}
                      title={
                        readerLanguage === 'om'
                          ? 'Jechoota xiinxaluuf tuqaa, ykn asirraa dhaggeeffachuuf al lama tuqaa'
                          : 'Tap to inspect words, or double-tap to play from here'
                      }
                      className={`${TEXT_SIZE_CLASSES[textSize]} cursor-pointer leading-relaxed text-slate-900 hover:bg-slate-50/70 dark:text-slate-100 dark:hover:bg-slate-800/40`}
                    >
                      {para.text}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {readerDoc.culturalNotes && readerDoc.culturalNotes.length > 0 && (
            <section className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                {readerLanguage === 'om'
                  ? 'Ibsa Aadaa fi Jechoota Qubee'
                  : 'Cultural & Linguistic Notes'}
              </h3>
              <dl className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {readerDoc.culturalNotes.map((note, idx) => (
                  <div
                    key={`${readerDoc.key}-note-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <dt className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {note.term}
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {note.meaning}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </article>

        {/* Word, Morphology & Syllable Inspector Sidebar */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  {readerLangInfo.inspectorTitle}
                </div>
                <div className="mt-1 truncate font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  {wordAnalysis.word || '—'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {wordAnalysis.word && (
                  <button
                    type="button"
                    aria-label={
                      pinnedWords.includes(wordAnalysis.word)
                        ? 'Remove pinned word'
                        : 'Pin study word'
                    }
                    onClick={() => {
                      const cleanW = wordAnalysis.word;
                      setPinnedWords((prev) =>
                        prev.includes(cleanW)
                          ? prev.filter((w) => w !== cleanW)
                          : [cleanW, ...prev].slice(0, 30)
                      );
                    }}
                    className={`inline-flex h-[36px] w-[36px] items-center justify-center rounded-lg border transition-colors ${
                      pinnedWords.includes(wordAnalysis.word)
                        ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={!wordAnalysis.word}
                  onClick={() =>
                    void handlePronounceSinglePhrase(
                      wordAnalysis.word,
                      `inspector-${wordAnalysis.word}`
                    )
                  }
                  className="inline-flex min-h-[36px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{readerLanguage === 'om' ? 'Dhageeffadhu' : 'Hear Word'}</span>
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {readerLanguage === 'om'
                    ? 'Birsaga'
                    : readerLanguage === 'am'
                      ? 'Fidel Syllables'
                      : 'Syllable Breakdown'}{' '}
                  ({wordAnalysis.syllables.length})
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {wordAnalysis.syllables.map((syll, idx) => (
                    <span
                      key={`${wordAnalysis.word}-syll-${idx}`}
                      className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 font-mono text-sm font-semibold text-teal-900 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
                    >
                      {syll}
                    </span>
                  ))}
                </div>
              </div>

              {wordAnalysis.vowelPattern && (
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Dheerina Sagalee
                  </div>
                  <p className="mt-1 font-mono text-xs font-medium text-teal-800 dark:text-teal-300">
                    {wordAnalysis.vowelPattern}
                  </p>
                </div>
              )}

              {wordAnalysis.morphology && (
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Hundee fi Xumuraa
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                    <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      {wordAnalysis.morphology.stem}-
                    </span>
                    <span className="text-slate-400">+</span>
                    <span className="rounded bg-teal-100 px-1.5 py-0.5 font-semibold text-teal-900 dark:bg-teal-950 dark:text-teal-200">
                      -{wordAnalysis.morphology.suffix}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {wordAnalysis.morphology.label}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {readerLanguage === 'om'
                    ? 'Mallattoo Sagalee Qubee'
                    : readerLanguage === 'am'
                      ? 'Fidel Phonetic Hints'
                      : 'English Phonetic Hints'}
                </div>
                {wordAnalysis.features.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {readerLanguage === 'om'
                      ? 'Dubbachiiftuu gabaabaa fi dubbifamaa idilee — birsagaan sirriitti dubbisi.'
                      : readerLanguage === 'am'
                        ? 'Tap Hear Word to listen to native Amharic pronunciation on your speaker.'
                        : 'Standard regular spelling — read clearly syllable by syllable.'}
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {wordAnalysis.features.map((feat) => (
                      <li
                        key={`${wordAnalysis.word}-feat-${feat.token}`}
                        className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <span className="mr-1.5 font-mono font-bold text-teal-700 dark:text-teal-400">
                          {feat.token}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {feat.hint}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {pinnedWords.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  {readerLanguage === 'om'
                    ? `Jechoota Filatamoo (${pinnedWords.length})`
                    : `Pinned Study Words (${pinnedWords.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => setPinnedWords([])}
                  className="text-[11px] font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
                >
                  {readerLanguage === 'om' ? 'Hunda Haqi' : 'Clear'}
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {pinnedWords.map((w) => (
                  <div
                    key={`pinned-${w}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 pl-2 pr-1 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWord(w);
                        void handlePronounceSinglePhrase(w, `pinned-${w}`);
                      }}
                      className="font-medium text-slate-800 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-300"
                    >
                      {w}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${w}`}
                      onClick={() => setPinnedWords((prev) => prev.filter((item) => item !== w))}
                      className="rounded p-0.5 text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Reader Generated Audio & Video Downloads */}
      {readerArtifacts.length > 0 && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {readerLangInfo.label} Reader Audio &amp; Video Downloads ({readerArtifacts.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Listen or watch directly on your phone speaker, or tap Download again anytime.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {readerArtifacts.map((art) => {
              const isArtPlaying = playingArtifactId === art.id;
              const kindBadge =
                art.kind === 'video'
                  ? art.mimeType.includes('mp4')
                    ? 'MP4 Video'
                    : 'WebM Video'
                  : art.mimeType.includes('mpeg') || art.fileName.endsWith('.mp3')
                    ? 'MP3 Audio'
                    : 'WAV Audio';

              return (
                <div
                  key={art.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {art.fileName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{kindBadge}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatReaderDuration(art.durationSec)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatReaderBytes(art.sizeBytes)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleArtifactSpeaker(art)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          isArtPlaying
                            ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {isArtPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        )}
                        <span>
                          {isArtPlaying
                            ? 'Pause'
                            : art.kind === 'video'
                              ? 'Watch on Speaker'
                              : 'Listen on Speaker'}
                        </span>
                      </button>

                      {art.kind === 'video' && (
                        <button
                          type="button"
                          aria-label={`Fullscreen ${art.fileName}`}
                          onClick={() => {
                            const el = artifactMediaRefs.current[art.id] as HTMLVideoElement | null;
                            if (!el) return;
                            activatePhoneSpeakerSession(art.fileName);
                            if (el.requestFullscreen) {
                              void el.requestFullscreen().catch(() => undefined);
                            }
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch(art.blobUrl);
                          const blob = await res.blob();
                          triggerLocalFileDownload(blob, art.fileName);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>

                  {art.kind === 'audio' ? (
                    <audio
                      ref={(el) => {
                        artifactMediaRefs.current[art.id] = el;
                      }}
                      controls
                      preload="metadata"
                      src={art.blobUrl}
                      onPlay={() => {
                        activatePhoneSpeakerSession(art.fileName);
                        setPlayingArtifactId(art.id);
                      }}
                      onPause={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      onEnded={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      className="h-11 w-full"
                    />
                  ) : (
                    <video
                      ref={(el) => {
                        artifactMediaRefs.current[art.id] = el;
                      }}
                      controls
                      playsInline
                      preload="metadata"
                      src={art.blobUrl}
                      onPlay={() => {
                        activatePhoneSpeakerSession(art.fileName);
                        setPlayingArtifactId(art.id);
                      }}
                      onPause={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      onEnded={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      className="max-h-64 w-full rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
