import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FileUp,
  Languages,
  Clapperboard,
  Sparkles,
  HardDrive,
  Cloud,
  Moon,
  Sun,
  Trash2,
  Menu,
  X,
  BookOpenCheck,
  Infinity as InfinityIcon,
  Zap,
  Video,
  Film,
  Code2,
  Stethoscope,
  Rocket,
  Home,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type {
  AutoMediaEntry,
  DailyAutoBookStatus,
  DailyCloudSyncState,
  DataUsageMode,
  DocumentProject,
  DramaSeries,
  ExportSettings,
  GeneratedBook,
  GeneratedChapter,
  GeneratedMediaArtifact,
  LexiconEntry,
  NarratorVideoMeta,
  PublicShareBlock,
  PublicShareRecord,
  SegmentItem,
  SupportedLanguage,
  VoiceAvailability,
} from './types/studio';
import {
  buildDailyAvoidBooks,
  fetchDailyAutoBookStatus,
  fetchDailyBookCheckpoint,
  projectToGeneratedBook,
  restoreDailyBookCheckpointToServer,
  triggerDailyAutoBook,
} from './utils/bookGenerator';
import { SAMPLE_DOCUMENTS, createProjectFromRawText } from './utils/docxParser';
import { getAvailableVoices } from './utils/audioEngine';
import {
  LANGUAGE_SHORT,
  buildPhoneticText,
  countWords,
  estimateDurationSeconds,
} from './utils/languageEngine';
import {
  DEFAULT_OROMO_READER_VOICE,
  DEFAULT_OROMO_TONE_PRESET,
} from './utils/oromoReaderProfile';
import {
  loadPronunciationLexicon,
  savePronunciationLexicon,
} from './utils/lexiconEngine';
import {
  deleteCloudDailyCheckpoint,
  fetchCloudBooks,
  fetchCloudDailyCheckpoint,
  fetchCloudDramaSeries,
  fetchCloudLexicon,
  fetchCloudNarratorVideos,
  fetchCloudProjects,
  getPublicShareById,
  markCloudDailyCheckpointCompleted,
  publishPublicShare,
  subscribeAuthState,
  syncBookToCloud,
  syncDailyCheckpointToCloud,
} from './utils/firebaseSync';
import { listSeriesFromDb } from './utils/dramaSeriesEngine';
import { listNarratorVideosFromLibrary } from './utils/narratorVideoLibrary';
import {
  listSavedExportsFromLocalStore,
  loadWorkspaceStateFromIndexedDb,
  saveWorkspaceStateToIndexedDb,
  type SavedExportRecord,
} from './utils/localArchive';
import {
  DocumentIntakeView,
  type IntakeTargetMode,
} from './components/DocumentIntakeView';
import { ScriptEditorView } from './components/ScriptEditorView';
import { MediaStudioView } from './components/MediaStudioView';
import { AiBookGeneratorView } from './components/AiBookGeneratorView';
import { SavedExportsView } from './components/SavedExportsView';
import { AfaanOromooReaderView } from './components/AfaanOromooReaderView';
import { CloudLibraryView } from './components/CloudLibraryView';
import {
  NarratorVideoLibraryView,
  type NarratorVideoSourcePreset,
} from './components/NarratorVideoLibraryView';
import { SeriesDramaStudioView } from './components/SeriesDramaStudioView';
import { DeveloperStudioView } from './components/DeveloperStudioView';
import { MedicalScienceStudioView } from './components/MedicalScienceStudioView';
import { CodeDeployStudioView } from './components/CodeDeployStudioView';
import { StudioHubView } from './components/StudioHubView';
import { CommandPalette, type PaletteNavItem } from './components/CommandPalette';
import { OfflineIndicator, PWAInstallButton } from './hooks/usePWAInstall';

type StudioTab =
  | 'home'
  | 'ai-writer'
  | 'series-drama'
  | 'dev-studio'
  | 'med-studio'
  | 'code-deploy'
  | 'om-reader'
  | 'narrator-videos'
  | 'intake'
  | 'script'
  | 'studio'
  | 'cloud'
  | 'exports';

const STORAGE_PROJECTS_KEY = 'qubee_fidel_local_projects_v1';
const STORAGE_BOOKS_KEY = 'qubee_fidel_ai_books_v1';
const STORAGE_THEME_KEY = 'qubee_fidel_theme_v1';
const STORAGE_SETTINGS_KEY = 'qubee_fidel_settings_v1';
const STORAGE_PREFERRED_VOICES_KEY = 'qubee_fidel_preferred_voices_v1';
const STORAGE_SIDEBAR_COLLAPSED_KEY = 'qubee_fidel_sidebar_collapsed_v1';

const DEFAULT_PREFERRED_VOICES: Record<SupportedLanguage, string> = {
  om: '',
  am: '',
  ti: '',
  sid: '',
  wal: '',
  aa: '',
  en: '',
};

function loadInitialPreferredVoices(): Record<SupportedLanguage, string> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFERRED_VOICES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<SupportedLanguage, string>>;
      return { ...DEFAULT_PREFERRED_VOICES, ...parsed };
    }
  } catch {
    // ignore storage read error
  }
  return DEFAULT_PREFERRED_VOICES;
}

const DEFAULT_SETTINGS: ExportSettings = {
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
  lowDataMode: false,
  dataUsageMode: 'unlimited',
  chapterFixedSize: {
    enabled: true,
    preset: 'standard',
    mode: 'exact-lock',
    audioTargetMb: 2,
    videoTargetMb: 6,
  },
};

function loadInitialSettings(): ExportSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ExportSettings>;
      const resolvedDataMode: DataUsageMode =
        parsed.dataUsageMode === 'low' ||
        parsed.dataUsageMode === 'standard' ||
        parsed.dataUsageMode === 'unlimited'
          ? parsed.dataUsageMode
          : parsed.lowDataMode
            ? 'low'
            : DEFAULT_SETTINGS.dataUsageMode ?? 'unlimited';
      // Upgrade untouched legacy default ('Kore' without an explicit Oromo tone preset)
      // to the flagship Native Afaan Oromoo Reader default ('Charon' + 'native-storyteller').
      const isUntouchedLegacyDefault =
        !parsed.oromoTonePreset &&
        (!parsed.geminiVoiceName || parsed.geminiVoiceName === 'Kore') &&
        (!parsed.geminiNarrationStyle ||
          parsed.geminiNarrationStyle === DEFAULT_SETTINGS.geminiNarrationStyle);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        geminiVoiceName: isUntouchedLegacyDefault
          ? DEFAULT_OROMO_READER_VOICE
          : parsed.geminiVoiceName ?? DEFAULT_OROMO_READER_VOICE,
        oromoTonePreset: parsed.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET,
        chapterFixedSize: {
          ...DEFAULT_SETTINGS.chapterFixedSize!,
          ...(parsed.chapterFixedSize ?? {}),
        },
        dataUsageMode: resolvedDataMode,
        lowDataMode: resolvedDataMode === 'low',
      };
    }
  } catch {
    // ignore storage read error
  }
  return DEFAULT_SETTINGS;
}

function loadInitialProjects(): DocumentProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DocumentProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage read error
  }
  const starter = SAMPLE_DOCUMENTS[1] ?? SAMPLE_DOCUMENTS[0];
  return [
    createProjectFromRawText(
      starter.title,
      starter.rawText,
      starter.language === 'om' ? 'om' : 'auto',
      1.0
    ),
  ];
}

function loadInitialBooks(): GeneratedBook[] {
  try {
    const raw = localStorage.getItem(STORAGE_BOOKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GeneratedBook[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export default function App() {
  const [projects, setProjects] = useState<DocumentProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => projects[0]?.id ?? ''
  );

  const [books, setBooks] = useState<GeneratedBook[]>(loadInitialBooks);
  const [activeBookId, setActiveBookId] = useState<string | null>(
    () => books[0]?.id ?? null
  );

  const [activeTab, setActiveTab] = useState<StudioTab>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [settings, setSettings] = useState<ExportSettings>(loadInitialSettings);
  const [voices, setVoices] = useState<VoiceAvailability>(() => getAvailableVoices());
  const [preferredVoices, setPreferredVoices] = useState<
    Record<SupportedLanguage, string>
  >(loadInitialPreferredVoices);
  const [artifacts, setArtifacts] = useState<GeneratedMediaArtifact[]>([]);
  const artifactsRef = useRef<GeneratedMediaArtifact[]>([]);
  const [autoMediaMap, setAutoMediaMap] = useState<Record<string, AutoMediaEntry>>({});
  const autoMediaRef = useRef<Record<string, AutoMediaEntry>>({});
  const [savedExports, setSavedExports] = useState<SavedExportRecord[]>([]);
  const [narratorVideos, setNarratorVideos] = useState<NarratorVideoMeta[]>([]);
  const [dramaSeries, setDramaSeries] = useState<DramaSeries[]>([]);
  const [dramaSeriesLoaded, setDramaSeriesLoaded] = useState(false);
  const [narratorVideoPreset, setNarratorVideoPreset] =
    useState<NarratorVideoSourcePreset | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [exportIntent, setExportIntent] = useState<'audio' | 'video' | null>(null);
  const [readerTarget, setReaderTarget] = useState<{
    kind: 'project' | 'book';
    id: string;
    chapterIdx?: number;
    autoPlay?: boolean;
    nonce: number;
  } | null>(null);
  const [isWorkspaceHydrated, setIsWorkspaceHydrated] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [lexicon, setLexicon] = useState<LexiconEntry[]>(loadPronunciationLexicon);
  const [shareBanner, setShareBanner] = useState<string | null>(null);
  const [dailyBookStatus, setDailyBookStatus] = useState<DailyAutoBookStatus | null>(null);
  const [dailyCloudSyncState, setDailyCloudSyncState] = useState<DailyCloudSyncState | null>(null);
  const syncedUidRef = useRef<string | null>(null);
  const cloudUserRef = useRef<User | null>(null);
  const userEditedProjectsRef = useRef(false);
  const userEditedBooksRef = useRef(false);
  const booksRef = useRef<GeneratedBook[]>(books);
  const autoTriggeredDailyDateRef = useRef<string | null>(null);
  const lastCloudSyncedCountByDateRef = useRef<Record<string, number>>({});
  const checkpointSyncInFlightRef = useRef(false);
  const restoredDailyDateKeysRef = useRef<Set<string>>(new Set());
  const publishedDailyBookIdsRef = useRef<Set<string>>(new Set());
  const publishingDailyBookInFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    cloudUserRef.current = cloudUser;
    if (!cloudUser) {
      restoredDailyDateKeysRef.current.clear();
      setDailyCloudSyncState(null);
    }
  }, [cloudUser]);

  const refreshNarratorVideos = useCallback(async () => {
    const localList = await listNarratorVideosFromLibrary();
    const uid = cloudUserRef.current?.uid;
    if (!uid) {
      setNarratorVideos(localList);
      return;
    }
    try {
      const cloudList = await fetchCloudNarratorVideos(uid);
      const localMap = new Map(localList.map((v) => [v.id, v]));
      const merged: NarratorVideoMeta[] = localList.map((lv) => {
        const match = cloudList.find((cv) => cv.id === lv.id);
        return match ? { ...lv, cloudSynced: true } : lv;
      });
      for (const cv of cloudList) {
        if (!localMap.has(cv.id)) {
          merged.push(cv);
        }
      }
      merged.sort((a, b) =>
        (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
      );
      setNarratorVideos(merged);
    } catch {
      setNarratorVideos(localList);
    }
  }, []);

  useEffect(() => {
    void refreshNarratorVideos();
  }, [refreshNarratorVideos, cloudUser]);

  const refreshDramaSeries = useCallback(async () => {
    try {
      const localList = await listSeriesFromDb();
      const uid = cloudUserRef.current?.uid;
      if (!uid) {
        setDramaSeries(localList);
        return;
      }
      try {
        const cloudList = await fetchCloudDramaSeries(uid);
        const localMap = new Map(localList.map((s) => [s.id, s]));
        const merged: DramaSeries[] = localList.map((ls) => {
          const match = cloudList.find((cs) => cs.id === ls.id);
          return match ? { ...ls, cloudSynced: true } : ls;
        });
        for (const cs of cloudList) {
          if (!localMap.has(cs.id)) {
            merged.push(cs);
          }
        }
        merged.sort((a, b) =>
          (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
        );
        setDramaSeries(merged);
      } catch {
        setDramaSeries(localList);
      }
    } finally {
      setDramaSeriesLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshDramaSeries();
  }, [refreshDramaSeries, cloudUser]);

  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  useEffect(() => {
    autoMediaRef.current = autoMediaMap;
  }, [autoMediaMap]);

  useEffect(() => {
    artifactsRef.current = artifacts;
  }, [artifacts]);

  useEffect(() => {
    return () => {
      for (const entry of Object.values(autoMediaRef.current)) {
        if (entry.audioUrl) URL.revokeObjectURL(entry.audioUrl);
        if (entry.mp3Url) URL.revokeObjectURL(entry.mp3Url);
        if (entry.videoUrl) URL.revokeObjectURL(entry.videoUrl);
        if (entry.mp4Url) URL.revokeObjectURL(entry.mp4Url);
      }
      for (const art of artifactsRef.current) {
        if (art.blobUrl) URL.revokeObjectURL(art.blobUrl);
      }
    };
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const refreshSavedExports = useCallback(async () => {
    const list = await listSavedExportsFromLocalStore();
    setSavedExports(list);
  }, []);

  useEffect(() => {
    void refreshSavedExports();
  }, [refreshSavedExports]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [storedProjects, storedBooks] = await Promise.all([
        loadWorkspaceStateFromIndexedDb<DocumentProject[]>('projects'),
        loadWorkspaceStateFromIndexedDb<GeneratedBook[]>('books'),
      ]);
      if (cancelled) return;
      if (
        !userEditedProjectsRef.current &&
        Array.isArray(storedProjects) &&
        storedProjects.length > 0
      ) {
        setProjects(storedProjects);
        setActiveProjectId((curr) =>
          storedProjects.some((p) => p.id === curr) ? curr : storedProjects[0].id
        );
      }
      if (
        !userEditedBooksRef.current &&
        Array.isArray(storedBooks) &&
        storedBooks.length > 0
      ) {
        setBooks(storedBooks);
        setActiveBookId((curr) =>
          curr && storedBooks.some((b) => b.id === curr) ? curr : storedBooks[0].id
        );
      }
      setIsWorkspaceHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    if (!isWorkspaceHydrated && !userEditedProjectsRef.current) return;
    void saveWorkspaceStateToIndexedDb('projects', projects);
    try {
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(projects));
    } catch {
      // IndexedDB holds unlimited projects even if localStorage reaches quota
    }
  }, [projects, isWorkspaceHydrated]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage write error
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_PREFERRED_VOICES_KEY,
        JSON.stringify(preferredVoices)
      );
    } catch {
      // ignore storage write error
    }
  }, [preferredVoices]);

  useEffect(() => {
    if (!isWorkspaceHydrated && !userEditedBooksRef.current) return;
    void saveWorkspaceStateToIndexedDb('books', books);
    try {
      localStorage.setItem(STORAGE_BOOKS_KEY, JSON.stringify(books));
    } catch {
      // IndexedDB holds unlimited books even if localStorage reaches quota
    }
  }, [books, isWorkspaceHydrated]);

  useEffect(() => {
    savePronunciationLexicon(lexicon);
  }, [lexicon]);

  useEffect(() => {
    const unsubscribe = subscribeAuthState((user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        syncedUidRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => setVoices(getAvailableVoices());
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', refresh);
    };
  }, []);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeBook =
    books.find((b) => b.id === activeBookId) ?? books[0] ?? null;

  const handleProjectLoaded = (
    newProj: DocumentProject,
    target: IntakeTargetMode = 'script'
  ) => {
    userEditedProjectsRef.current = true;
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    if (target === 'audio' || target === 'video') {
      setExportIntent(target);
      setActiveTab('studio');
    } else if (target === 'om-reader') {
      setExportIntent(null);
      setReaderTarget({ kind: 'project', id: newProj.id, nonce: Date.now() });
      setActiveTab('om-reader');
    } else if (target === 'book-edit') {
      setExportIntent(null);
      const importedBook = projectToGeneratedBook(newProj, {
        narrativePov: 'Third Person Limited',
      });
      userEditedBooksRef.current = true;
      setBooks((prev) => [importedBook, ...prev]);
      setActiveBookId(importedBook.id);
      setShareBanner(
        `Imported "${importedBook.title}" (${importedBook.chapters.length} ch.) into AI Book Studio — click Auto-Edit Book to polish.`
      );
      setActiveTab('ai-writer');
    } else {
      setExportIntent(null);
      setActiveTab('script');
    }
  };

  const handleStudioDocumentUploaded = (
    newProj: DocumentProject,
    intent?: 'audio' | 'video'
  ) => {
    userEditedProjectsRef.current = true;
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setExportIntent(intent ?? null);
  };

  const handleReaderDocumentUploaded = (newProj: DocumentProject) => {
    userEditedProjectsRef.current = true;
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
  };

  const handleOpenProjectInOromoReader = (proj: DocumentProject) => {
    setActiveProjectId(proj.id);
    setReaderTarget({ kind: 'project', id: proj.id, nonce: Date.now() });
    setActiveTab('om-reader');
  };

  const handleOpenBookInOromoReader = (
    book: GeneratedBook,
    chapterIdx?: number,
    autoPlay?: boolean
  ) => {
    setActiveBookId(book.id);
    setReaderTarget({
      kind: 'book',
      id: book.id,
      chapterIdx,
      autoPlay,
      nonce: Date.now(),
    });
    setActiveTab('om-reader');
  };

  const handleSendChapterToNarratorVideo = (
    book: GeneratedBook,
    chapterIdx = 0
  ) => {
    const ch = book.chapters[chapterIdx] ?? book.chapters[0];
    if (!ch) return;
    const excerpt = ch.sections
      .flatMap((s) => s.paragraphs)
      .filter(Boolean)
      .slice(0, 6)
      .join('\n\n');
    setNarratorVideoPreset({
      bookId: book.id,
      bookTitle: book.title,
      chapterNumber: ch.chapterNumber,
      title: `${book.title} — Boqonnaa ${ch.chapterNumber}`,
      scriptText: excerpt,
      nonce: Date.now(),
    });
    setActiveTab('narrator-videos');
  };

  const handleSendBookToMediaStudio = (newProj: DocumentProject) => {
    userEditedProjectsRef.current = true;
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setExportIntent(null);
    setActiveTab('studio');
  };

  const handleBookCreatedOrUpdated = (book: GeneratedBook) => {
    userEditedBooksRef.current = true;
    setBooks((prev) => {
      const existing = prev.find((b) => b.id === book.id);
      const merged: GeneratedBook =
        existing && existing.cover && !book.cover
          ? { ...book, cover: existing.cover }
          : book;
      if (existing) {
        return prev.map((b) => (b.id === book.id ? merged : b));
      }
      return [merged, ...prev];
    });
    setActiveBookId(book.id);
  };

  const handleUpdateProject = (updated: DocumentProject) => {
    userEditedProjectsRef.current = true;
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    userEditedProjectsRef.current = true;
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (activeProjectId === id) {
      setActiveProjectId(remaining[0].id);
    }
  };

  const handleArtifactCreated = (artifact: GeneratedMediaArtifact) => {
    setArtifacts((prev) => {
      const next = [artifact, ...prev];
      const MAX_RECENT_ARTIFACTS = 20;
      if (next.length > MAX_RECENT_ARTIFACTS) {
        for (const old of next.slice(MAX_RECENT_ARTIFACTS)) {
          if (old.blobUrl) URL.revokeObjectURL(old.blobUrl);
        }
        return next.slice(0, MAX_RECENT_ARTIFACTS);
      }
      return next;
    });
  };

  const handleRestoreBackup = (payload: {
    projects: DocumentProject[];
    books: GeneratedBook[];
    settings?: ExportSettings;
  }) => {
    if (payload.projects.length > 0) {
      userEditedProjectsRef.current = true;
      setProjects(payload.projects);
      setActiveProjectId(payload.projects[0].id);
    }
    if (payload.books.length > 0) {
      userEditedBooksRef.current = true;
      setBooks(payload.books);
      setActiveBookId(payload.books[0].id);
    }
    if (payload.settings) {
      setSettings(payload.settings);
    }
  };

  const handleMergeCloudData = useCallback(
    (payload: {
      projects: DocumentProject[];
      books: GeneratedBook[];
      lexicon: LexiconEntry[];
    }) => {
      if (payload.projects.length > 0) {
        userEditedProjectsRef.current = true;
        setProjects((prev) => {
          const byId = new Map<string, DocumentProject>();
          for (const p of prev) byId.set(p.id, p);
          for (const cp of payload.projects) {
            const local = byId.get(cp.id);
            if (!local || cp.updatedAt > local.updatedAt) {
              byId.set(cp.id, {
                ...cp,
                sourceFileSize: local?.sourceFileSize ?? cp.sourceFileSize,
              });
            }
          }
          return Array.from(byId.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
          );
        });
      }

      if (payload.books.length > 0) {
        userEditedBooksRef.current = true;
        setBooks((prev) => {
          const byId = new Map<string, GeneratedBook>();
          for (const b of prev) byId.set(b.id, b);
          for (const cb of payload.books) {
            const local = byId.get(cb.id);
            if (!local || cb.updatedAt > local.updatedAt) {
              byId.set(cb.id, {
                ...cb,
                cover: cb.cover ?? local?.cover,
              });
            }
          }
          return Array.from(byId.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
          );
        });
      }

      if (payload.lexicon.length > 0) {
        setLexicon((prev) => {
          const byId = new Map<string, LexiconEntry>();
          for (const entry of prev) byId.set(entry.id, entry);
          for (const cloudEntry of payload.lexicon) {
            byId.set(cloudEntry.id, cloudEntry);
          }
          return Array.from(byId.values());
        });
      }
    },
    []
  );

  const handleOpenSharedRecord = useCallback((share: PublicShareRecord) => {
    const nowIso = share.updatedAtIso ?? new Date().toISOString();
    if (share.kind === 'book') {
      const chaptersMap = new Map<
        number,
        {
          chapterNumber: number;
          chapterTitle: string;
          sections: Array<{ heading: string; paragraphs: string[] }>;
        }
      >();
      let currentChapNum = 1;
      for (const block of share.contentBlocks) {
        const heading = (block.heading ?? '').trim();
        let sectionHeading = '';
        if (heading) {
          const m = heading.match(/^(\d+)\.\s*(.+)$/);
          if (m) {
            currentChapNum = Math.max(1, Number(m[1]));
            const rest = m[2];
            const parts = rest.split(/\s+—\s+/);
            const chTitle = parts[0]?.trim() || `Chapter ${currentChapNum}`;
            sectionHeading = parts[1]?.trim() || '';
            if (!chaptersMap.has(currentChapNum)) {
              chaptersMap.set(currentChapNum, {
                chapterNumber: currentChapNum,
                chapterTitle: chTitle,
                sections: [],
              });
            }
          } else {
            if (!chaptersMap.has(currentChapNum)) {
              chaptersMap.set(currentChapNum, {
                chapterNumber: currentChapNum,
                chapterTitle: heading,
                sections: [],
              });
            } else {
              sectionHeading = heading;
            }
          }
        }
        if (!chaptersMap.has(currentChapNum)) {
          chaptersMap.set(currentChapNum, {
            chapterNumber: currentChapNum,
            chapterTitle: share.title,
            sections: [],
          });
        }
        const ch = chaptersMap.get(currentChapNum)!;
        const lastSec = ch.sections[ch.sections.length - 1];
        if (!lastSec || (sectionHeading && lastSec.heading !== sectionHeading)) {
          ch.sections.push({
            heading: sectionHeading || (ch.sections.length === 0 ? share.subtitle || 'Chapter' : ''),
            paragraphs: [block.text],
          });
        } else {
          lastSec.paragraphs.push(block.text);
        }
      }

      const chapters: GeneratedChapter[] = Array.from(chaptersMap.values())
        .sort((a, b) => a.chapterNumber - b.chapterNumber)
        .map((c) => ({
          chapterNumber: c.chapterNumber,
          chapterTitle: c.chapterTitle,
          targetPagesForChapter: Math.max(1, c.sections.length),
          sections: c.sections,
          continuitySummary: share.summary || c.chapterTitle,
        }));

      const sharedBook: GeneratedBook = {
        id: share.id,
        promptInput: share.title,
        title: share.title,
        subtitle: share.subtitle || `Shared by ${share.authorName}`,
        synopsis: share.summary,
        language: share.language,
        genre: share.genre || 'Cultural Heritage',
        targetPages: Math.max(2, chapters.length * 2),
        provider: 'gemini-free',
        chapters:
          chapters.length > 0
            ? chapters
            : [
                {
                  chapterNumber: 1,
                  chapterTitle: share.title,
                  targetPagesForChapter: 1,
                  sections: [{ heading: '', paragraphs: [share.summary || share.title] }],
                  continuitySummary: share.title,
                },
              ],
        createdAt: share.createdAtIso ?? nowIso,
        updatedAt: nowIso,
      };

      userEditedBooksRef.current = true;
      setBooks((prev) => {
        const existing = prev.find((b) => b.id === sharedBook.id);
        if (existing) {
          return prev.map((b) =>
            b.id === sharedBook.id ? { ...sharedBook, cover: existing.cover } : b
          );
        }
        return [sharedBook, ...prev];
      });
      setActiveBookId(sharedBook.id);
      setReaderTarget({ kind: 'book', id: sharedBook.id, chapterIdx: 0, nonce: Date.now() });
      setActiveTab('om-reader');
      return;
    }

    const segLang: SupportedLanguage =
      share.language === 'trilingual' ? 'om' : share.language;
    const segments: SegmentItem[] = share.contentBlocks.map((block, idx) => ({
      id: `${share.id}_seg_${idx}`,
      index: idx,
      heading: block.heading,
      text: block.text,
      language: segLang,
      confidence: 1,
      phoneticText: buildPhoneticText(block.text, segLang),
      wordCount: countWords(block.text),
      estimatedDurationSec: estimateDurationSeconds(block.text, segLang),
    }));

    const sharedProject: DocumentProject = {
      id: share.id,
      title: share.title,
      sourceFileName: `${share.id}.txt`,
      sourceFileSize: share.contentBlocks.reduce((sum, b) => sum + b.text.length, 0),
      sourceFormat: 'manual',
      createdAt: share.createdAtIso ?? nowIso,
      updatedAt: nowIso,
      primaryLanguage: segLang,
      segments,
    };

    userEditedProjectsRef.current = true;
    setProjects((prev) => {
      const existing = prev.find((p) => p.id === sharedProject.id);
      if (existing) {
        return prev.map((p) => (p.id === sharedProject.id ? sharedProject : p));
      }
      return [sharedProject, ...prev];
    });
    setActiveProjectId(sharedProject.id);
    setReaderTarget({ kind: 'project', id: sharedProject.id, nonce: Date.now() });
    setActiveTab('om-reader');
  }, []);

  useEffect(() => {
    if (!authReady || !isWorkspaceHydrated || !cloudUser) return;
    if (syncedUidRef.current === cloudUser.uid) return;
    syncedUidRef.current = cloudUser.uid;
    let cancelled = false;
    (async () => {
      try {
        const [cloudProjects, cloudBooks, cloudLexicon] = await Promise.all([
          fetchCloudProjects(cloudUser.uid),
          fetchCloudBooks(cloudUser.uid),
          fetchCloudLexicon(cloudUser.uid),
        ]);
        if (cancelled) return;
        handleMergeCloudData({
          projects: cloudProjects,
          books: cloudBooks,
          lexicon: cloudLexicon,
        });
      } catch {
        // Offline or unverified account; user can retry anytime in Cloud Sync tab
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, isWorkspaceHydrated, cloudUser, handleMergeCloudData]);

  useEffect(() => {
    if (!isWorkspaceHydrated || typeof window === 'undefined') return;
    const shareParam = new URLSearchParams(window.location.search).get('share')?.trim();
    if (!shareParam) return;
    let cancelled = false;
    (async () => {
      try {
        const record = await getPublicShareById(shareParam);
        if (cancelled) return;
        if (record) {
          handleOpenSharedRecord(record);
          setShareBanner(`Opened shared edition: ${record.title}`);
          try {
            window.history.replaceState({}, '', window.location.pathname);
          } catch {
            // ignore history errors
          }
        } else {
          setShareBanner('Shared link could not be found or is no longer public.');
        }
      } catch {
        if (!cancelled) {
          setShareBanner('Could not open shared link right now. Check connection or sign in.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isWorkspaceHydrated, handleOpenSharedRecord]);

  const syncActiveDailyCheckpointIfNeeded = useCallback(
    async (status: DailyAutoBookStatus) => {
      const user = cloudUserRef.current;
      const summary = status.activeDraftSummary;
      if (!user || !summary || checkpointSyncInFlightRef.current) return;

      const lastSynced = lastCloudSyncedCountByDateRef.current[summary.dateKey] ?? -1;
      const needsSync =
        summary.completedCount > lastSynced ||
        (summary.plannedCount > 0 && lastSynced < 0);
      if (!needsSync) return;

      checkpointSyncInFlightRef.current = true;
      setDailyCloudSyncState((prev) => ({
        dateKey: summary.dateKey,
        syncedChapters: Math.max(0, lastSynced),
        plannedChapters: summary.plannedCount,
        restoredFromCloud: prev?.restoredFromCloud,
        restoredChaptersCount: prev?.restoredChaptersCount,
        publishedBookId: prev?.publishedBookId,
        publishedShareId: prev?.publishedShareId,
        isSyncing: true,
        lastSyncedAtIso: prev?.lastSyncedAtIso ?? null,
        error: null,
      }));

      try {
        const res = await fetchDailyBookCheckpoint(summary.dateKey);
        if (!res?.draft) return;
        const syncedTotal = await syncDailyCheckpointToCloud(
          user.uid,
          res.draft,
          Math.max(0, lastSynced)
        );
        lastCloudSyncedCountByDateRef.current[summary.dateKey] = syncedTotal;
        setDailyCloudSyncState((prev) => ({
          dateKey: summary.dateKey,
          syncedChapters: syncedTotal,
          plannedChapters: res.draft?.plannedChapters.length ?? summary.plannedCount,
          restoredFromCloud: prev?.restoredFromCloud,
          restoredChaptersCount: prev?.restoredChaptersCount,
          publishedBookId: prev?.publishedBookId,
          publishedShareId: prev?.publishedShareId,
          isSyncing: false,
          lastSyncedAtIso: new Date().toISOString(),
          error: null,
        }));
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Checkpoint cloud sync failed.';
        setDailyCloudSyncState((prev) =>
          prev
            ? { ...prev, isSyncing: false, error: errMsg }
            : {
                dateKey: summary.dateKey,
                syncedChapters: Math.max(0, lastSynced),
                plannedChapters: summary.plannedCount,
                isSyncing: false,
                error: errMsg,
              }
        );
      } finally {
        checkpointSyncInFlightRef.current = false;
      }
    },
    []
  );

  const autoPublishCompletedDailyBookIfNeeded = useCallback(
    async (status: DailyAutoBookStatus) => {
      const user = cloudUserRef.current;
      const todayBook = status.todayBook;
      if (!user || !todayBook || todayBook.chapters.length === 0) return;
      if (
        publishedDailyBookIdsRef.current.has(todayBook.id) ||
        publishingDailyBookInFlightRef.current.has(todayBook.id)
      ) {
        return;
      }

      publishingDailyBookInFlightRef.current.add(todayBook.id);
      setDailyCloudSyncState((prev) => ({
        dateKey: status.todayDateKey,
        syncedChapters: todayBook.chapters.length,
        plannedChapters: todayBook.chapters.length,
        restoredFromCloud: prev?.restoredFromCloud,
        restoredChaptersCount: prev?.restoredChaptersCount,
        publishedBookId: prev?.publishedBookId,
        publishedShareId: prev?.publishedShareId,
        isSyncing: true,
        lastSyncedAtIso: prev?.lastSyncedAtIso ?? null,
        error: null,
      }));

      try {
        await syncBookToCloud(user.uid, todayBook);

        let shareId: string | undefined;
        if (status.config.autoPublishToCloud !== false) {
          const blocks: PublicShareBlock[] = todayBook.chapters.flatMap((ch) =>
            ch.sections.flatMap((sec) =>
              sec.paragraphs.map((p, idx) => ({
                heading:
                  idx === 0
                    ? `${ch.chapterNumber}. ${ch.chapterTitle}${sec.heading ? ` — ${sec.heading}` : ''}`
                    : undefined,
                text: p,
              }))
            )
          );
          shareId = await publishPublicShare({
            uid: user.uid,
            authorName: user.displayName?.trim() || 'Community Author',
            kind: 'book',
            sourceId: todayBook.id,
            title: todayBook.title,
            subtitle: todayBook.subtitle,
            summary: todayBook.synopsis || todayBook.promptInput,
            language: todayBook.language,
            genre: todayBook.genre,
            contentBlocks: blocks,
          });
        }

        await markCloudDailyCheckpointCompleted(
          user.uid,
          status.todayDateKey,
          todayBook.id,
          shareId
        );

        publishedDailyBookIdsRef.current.add(todayBook.id);
        lastCloudSyncedCountByDateRef.current[status.todayDateKey] = todayBook.chapters.length;

        setDailyCloudSyncState({
          dateKey: status.todayDateKey,
          syncedChapters: todayBook.chapters.length,
          plannedChapters: todayBook.chapters.length,
          publishedBookId: todayBook.id,
          publishedShareId: shareId ?? null,
          isSyncing: false,
          lastSyncedAtIso: new Date().toISOString(),
          error: null,
        });

        setShareBanner(
          shareId
            ? `Daily Edition Published to Cloud Library & Public Catalog (${status.todayDateKey}): "${todayBook.title}".`
            : `Daily Edition Backed Up to Cloud Library (${status.todayDateKey}): "${todayBook.title}".`
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Cloud Library auto-publish paused.';
        setDailyCloudSyncState((prev) =>
          prev
            ? { ...prev, isSyncing: false, error: errMsg }
            : {
                dateKey: status.todayDateKey,
                syncedChapters: todayBook.chapters.length,
                plannedChapters: todayBook.chapters.length,
                isSyncing: false,
                error: errMsg,
              }
        );
      } finally {
        publishingDailyBookInFlightRef.current.delete(todayBook.id);
      }
    },
    []
  );

  const applyDailyBookStatus = useCallback(
    (status: DailyAutoBookStatus | null) => {
      if (!status) return;
      setDailyBookStatus(status);
      if (status.activeDraftSummary) {
        void syncActiveDailyCheckpointIfNeeded(status);
      }
      const todayBook = status.todayBook;
      if (!todayBook) return;

      const alreadyPresent = booksRef.current.some((b) => b.id === todayBook.id);
      if (!alreadyPresent) {
        userEditedBooksRef.current = true;
        setBooks((prev) => {
          if (prev.some((b) => b.id === todayBook.id)) {
            return prev;
          }
          return [todayBook, ...prev];
        });
        setActiveBookId((curr) => curr || todayBook.id);
        setShareBanner(
          `Daily Book Ready (${status.todayDateKey}): "${todayBook.title}" was automatically added to your library.`
        );
      }
      void autoPublishCompletedDailyBookIfNeeded(status);
    },
    [autoPublishCompletedDailyBookIfNeeded, syncActiveDailyCheckpointIfNeeded]
  );

  const handleBeforeForceDailyRegenerate = useCallback(async (dateKey: string) => {
    lastCloudSyncedCountByDateRef.current[dateKey] = -1;
    const user = cloudUserRef.current;
    if (!user) return;
    try {
      await deleteCloudDailyCheckpoint(user.uid, dateKey);
      setDailyCloudSyncState({
        dateKey,
        syncedChapters: 0,
        plannedChapters: 0,
        isSyncing: false,
        lastSyncedAtIso: new Date().toISOString(),
        error: null,
      });
    } catch {
      // Non-blocking reset
    }
  }, []);

  const refreshDailyBookStatus = useCallback(async () => {
    const status = await fetchDailyAutoBookStatus();
    applyDailyBookStatus(status);
    return status;
  }, [applyDailyBookStatus]);

  useEffect(() => {
    if (!isWorkspaceHydrated || !authReady) return;
    let cancelled = false;
    (async () => {
      let status = await fetchDailyAutoBookStatus();
      if (cancelled || !status) return;

      const user = cloudUser;
      const targetDateKey = status.todayDateKey;
      const serverCompletedCount = status.activeDraftSummary?.completedCount ?? 0;

      // Recover progress or finished daily edition from Firestore after server restarts
      if (
        user &&
        !restoredDailyDateKeysRef.current.has(targetDateKey) &&
        (!status.todayBook || serverCompletedCount === 0)
      ) {
        restoredDailyDateKeysRef.current.add(targetDateKey);
        try {
          const cloudCheckpoint = await fetchCloudDailyCheckpoint(
            user.uid,
            targetDateKey
          );
          if (!cancelled && cloudCheckpoint) {
            if (cloudCheckpoint.status === 'completed' && cloudCheckpoint.publishedBookId) {
              let matchedBook = booksRef.current.find(
                (b) =>
                  b.id === cloudCheckpoint.publishedBookId ||
                  b.dailyEditionDateKey === targetDateKey
              );
              if (!matchedBook) {
                const cloudBooks = await fetchCloudBooks(user.uid);
                if (!cancelled) {
                  matchedBook = cloudBooks.find(
                    (b) =>
                      b.id === cloudCheckpoint.publishedBookId ||
                      b.dailyEditionDateKey === targetDateKey
                  );
                  if (matchedBook) {
                    userEditedBooksRef.current = true;
                    const resolvedBook = matchedBook;
                    setBooks((prev) =>
                      prev.some((b) => b.id === resolvedBook.id)
                        ? prev
                        : [resolvedBook, ...prev]
                    );
                  }
                }
              }
              if (!cancelled && matchedBook && matchedBook.chapters.length > 0 && !status.todayBook) {
                publishedDailyBookIdsRef.current.add(matchedBook.id);
                const restored = await restoreDailyBookCheckpointToServer({
                  todayBook: matchedBook,
                  avoidBooks: buildDailyAvoidBooks([matchedBook, ...booksRef.current]),
                });
                if (!cancelled && restored) {
                  status = restored;
                  setDailyCloudSyncState({
                    dateKey: status.todayDateKey,
                    syncedChapters: matchedBook.chapters.length,
                    plannedChapters: matchedBook.chapters.length,
                    restoredFromCloud: true,
                    restoredChaptersCount: matchedBook.chapters.length,
                    publishedBookId: matchedBook.id,
                    publishedShareId: cloudCheckpoint.publishedShareId ?? null,
                    isSyncing: false,
                    lastSyncedAtIso: new Date().toISOString(),
                    error: null,
                  });
                }
              }
            } else if (
              !status.todayBook &&
              cloudCheckpoint.completedChapters.length > serverCompletedCount
            ) {
              const restored = await restoreDailyBookCheckpointToServer({
                draft: cloudCheckpoint,
                avoidBooks: buildDailyAvoidBooks(booksRef.current),
              });
              if (!cancelled && restored) {
                status = restored;
                lastCloudSyncedCountByDateRef.current[status.todayDateKey] =
                  cloudCheckpoint.completedChapters.length;
                setDailyCloudSyncState({
                  dateKey: status.todayDateKey,
                  syncedChapters: cloudCheckpoint.completedChapters.length,
                  plannedChapters: cloudCheckpoint.plannedChapters.length,
                  restoredFromCloud: true,
                  restoredChaptersCount: cloudCheckpoint.completedChapters.length,
                  isSyncing: false,
                  lastSyncedAtIso: new Date().toISOString(),
                  error: null,
                });
                setShareBanner(
                  `Resumed Daily Checkpoint from Firestore: restored Chapter ${cloudCheckpoint.completedChapters.length}/${Math.max(cloudCheckpoint.completedChapters.length, cloudCheckpoint.plannedChapters.length)} after server restart.`
                );
              }
            }
          }
        } catch {
          // Offline or unconfigured checkpoint is non-blocking
        }
      }

      if (cancelled) return;
      applyDailyBookStatus(status);

      const alreadyHaveDaily = Boolean(
        status.todayBook ||
          booksRef.current.some((b) => b.dailyEditionDateKey === status.todayDateKey)
      );
      if (
        status.config.enabled &&
        !alreadyHaveDaily &&
        !status.isGeneratingToday &&
        autoTriggeredDailyDateRef.current !== status.todayDateKey
      ) {
        autoTriggeredDailyDateRef.current = status.todayDateKey;
        try {
          const triggered = await triggerDailyAutoBook({
            wait: false,
            avoidBooks: buildDailyAvoidBooks(booksRef.current),
          });
          if (!cancelled && triggered) {
            applyDailyBookStatus(triggered);
          }
        } catch {
          // Server background retry handles transient quota issues automatically
        }
      }
    })();

    const periodicTimer = window.setInterval(() => {
      void refreshDailyBookStatus();
    }, 15 * 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(periodicTimer);
    };
  }, [
    isWorkspaceHydrated,
    authReady,
    cloudUser,
    applyDailyBookStatus,
    refreshDailyBookStatus,
  ]);

  useEffect(() => {
    if (!dailyBookStatus?.isGeneratingToday) return;
    const pollTimer = window.setInterval(() => {
      void refreshDailyBookStatus();
    }, 3_000);
    return () => window.clearInterval(pollTimer);
  }, [dailyBookStatus?.isGeneratingToday, refreshDailyBookStatus]);

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: StudioTab;
      label: string;
      shortLabel?: string;
      count?: number;
      icon: typeof FileUp;
      keywords: string;
    }>;
  }> = [
    {
      title: 'Overview',
      items: [
        {
          id: 'home',
          label: 'Studio Home',
          icon: Home,
          keywords: 'dashboard overview hub start welcome',
        },
      ],
    },
    {
      title: 'Reading & Study',
      items: [
        {
          id: 'med-studio',
          label: 'Medical Science',
          icon: Stethoscope,
          keywords: 'medicine pharmacy laboratory midwifery radiology curriculum pdf textbook guidelines pubmed lab interpreter',
        },
        {
          id: 'om-reader',
          label: 'Afaan Oromoo Reader',
          icon: BookOpenCheck,
          keywords: 'oromo amharic english reader dubbisaa audio phonetic',
        },
      ],
    },
    {
      title: 'Creative & Media',
      items: [
        {
          id: 'ai-writer',
          label: 'AI Book Studio',
          count: books.length,
          icon: Sparkles,
          keywords: 'fiction novel book generator chapter pdf docx daily',
        },
        {
          id: 'series-drama',
          label: 'Series & Drama',
          count: dramaSeries.length,
          icon: Film,
          keywords: 'film drama episode season video audio download',
        },
        {
          id: 'narrator-videos',
          label: 'Narrator Videos',
          count: narratorVideos.length,
          icon: Video,
          keywords: 'video narration episode library mp4',
        },
        {
          id: 'studio',
          label: 'Audio & Video Studio',
          icon: Clapperboard,
          keywords: 'export mp3 mp4 voice mixer waveform',
        },
        {
          id: 'script',
          label: 'Script & Phonetics',
          icon: Languages,
          keywords: 'segment pronunciation timing editor',
        },
        {
          id: 'intake',
          label: 'Phone & File Upload',
          icon: FileUp,
          keywords: 'import upload docx txt pdf document',
        },
      ],
    },
    {
      title: 'Engineering & Library',
      items: [
        {
          id: 'dev-studio',
          label: 'Full-Stack Dev',
          icon: Code2,
          keywords: 'developer coding languages roadmap workspace tools',
        },
        {
          id: 'code-deploy',
          label: 'Code & Deploy',
          icon: Rocket,
          keywords: 'github render docker vscode npm pwa zip deploy',
        },
        {
          id: 'cloud',
          label: cloudUser ? 'Cloud Sync' : 'Cloud & Share',
          icon: Cloud,
          keywords: 'firebase backup sync share catalog lexicon',
        },
        {
          id: 'exports',
          label: 'Saved Exports',
          count: savedExports.length,
          icon: HardDrive,
          keywords: 'offline downloads local json backup archive',
        },
      ],
    },
  ];

  const paletteNavItems: PaletteNavItem[] = navGroups.flatMap((g) =>
    g.items.map((item) => ({
      id: item.id,
      label: item.label,
      group: g.title,
      keywords: item.keywords,
    }))
  );

  const activeNavMeta = (() => {
    for (const group of navGroups) {
      const found = group.items.find((i) => i.id === activeTab);
      if (found) return { group: group.title, item: found };
    }
    return null;
  })();

  const activeDataMode: DataUsageMode =
    settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard');

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-0.5">
        {/* Brand Row */}
        <div
          className={`flex items-center ${
            collapsed ? 'justify-center px-0' : 'justify-between px-2'
          } pt-1`}
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              setMobileNavOpen(false);
            }}
            title="Qubee & Fidel Studio"
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-display text-xs font-bold text-amber-300 dark:bg-teal-600 dark:text-white">
              QF
            </span>
            {!collapsed && (
              <span className="truncate font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Qubee &amp; Fidel
              </span>
            )}
          </button>

          {!collapsed && (
            <button
              type="button"
              aria-label="Collapse sidebar"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {collapsed && (
          <div className="flex justify-center">
            <button
              type="button"
              aria-label="Expand sidebar"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Grouped Navigation */}
        <nav aria-label="Workspace navigation" className="space-y-5">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <div className="px-2.5 pb-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex min-h-[38px] w-full items-center rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
                    } ${
                      active
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Active Document Queue */}
        {!collapsed && (
          <div className="space-y-1.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between px-2.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              <span>Document queue</span>
              <span className="font-mono tabular-nums">{projects.length}</span>
            </div>
            <div className="max-h-40 space-y-0.5 overflow-y-auto pr-0.5">
              {projects.map((proj) => {
                const isSelected = proj.id === activeProject.id;
                return (
                  <div
                    key={proj.id}
                    className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? 'bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(proj.id);
                        if (
                          activeTab === 'home' ||
                          activeTab === 'intake' ||
                          activeTab === 'ai-writer' ||
                          activeTab === 'exports'
                        ) {
                          setActiveTab('script');
                        }
                        setMobileNavOpen(false);
                      }}
                      className="flex-1 truncate text-left"
                    >
                      <span className="mr-1.5 font-mono text-[10px] text-slate-400">
                        {LANGUAGE_SHORT[proj.primaryLanguage]}
                      </span>
                      <span className="truncate">{proj.title}</span>
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${proj.title}`}
                        onClick={() => handleDeleteProject(proj.id)}
                        className="opacity-0 text-slate-400 transition-opacity hover:text-red-600 focus:opacity-100 group-hover:opacity-100 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Utilities */}
      <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-slate-800">
        {!collapsed && (
          <div className="space-y-1.5">
            <div className="px-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Data &amp; quality mode
            </div>
            <div
              role="group"
              aria-label="Data usage mode"
              className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
            >
              {(
                [
                  { id: 'low', label: 'Low', title: 'Save bandwidth and pause automatic downloads' },
                  { id: 'standard', label: 'Std', title: 'Balanced 24kHz audio and 30fps video' },
                  { id: 'unlimited', label: 'Max', title: 'Unlimited studio audio, 60fps video, full prefetch' },
                ] as const
              ).map((opt) => {
                const active = activeDataMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    aria-pressed={active}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        dataUsageMode: opt.id,
                        lowDataMode: opt.id === 'low',
                      }))
                    }
                    className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? opt.id === 'low'
                          ? 'bg-amber-100 text-amber-950 dark:bg-amber-900/70 dark:text-amber-100'
                          : opt.id === 'unlimited'
                            ? 'bg-teal-700 text-white dark:bg-teal-600'
                            : 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.id === 'low' && <Zap className="h-3 w-3" />}
                    {opt.id === 'unlimited' && <InfinityIcon className="h-3 w-3" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!collapsed && (
          <PWAInstallButton
            variant="sidebar"
            books={books}
            projects={projects}
            onSavedToLocalStore={() => void refreshSavedExports()}
          />
        )}

        <button
          type="button"
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          onClick={() => setIsDark((d) => !d)}
          className={`flex min-h-[38px] w-full items-center rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 ${
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          }`}
        >
          {!collapsed && <span>{isDark ? 'Light mode' : 'Dark mode'}</span>}
          {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );

  const breadcrumbTitle =
    activeTab === 'home'
      ? 'Studio Home'
      : activeTab === 'ai-writer'
        ? activeBook?.title || 'AI Book Studio'
        : activeTab === 'series-drama'
          ? 'Series Film & Drama Studio'
          : activeTab === 'dev-studio'
            ? 'Full-Stack Dev Studio'
            : activeTab === 'med-studio'
              ? 'Medical Science Studio'
              : activeTab === 'code-deploy'
                ? 'Code & Deploy Studio'
                : activeTab === 'om-reader'
                  ? 'Afaan Oromoo Reader'
                  : activeTab === 'narrator-videos'
                    ? 'Narrator Videos'
                    : activeTab === 'cloud'
                      ? 'Cloud Sync & Share'
                      : activeTab === 'exports'
                        ? 'Saved Exports'
                        : activeProject.title;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Sticky Collapsible Desktop Sidebar */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 border-r border-slate-200 bg-white p-3.5 transition-[width] duration-200 dark:border-slate-800 dark:bg-slate-900 lg:block ${
            sidebarCollapsed ? 'w-[72px]' : 'w-[264px]'
          }`}
        >
          {renderSidebarBody(sidebarCollapsed)}
        </aside>

        {/* Mobile Slide-Out Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-50 h-full w-[272px] border-r border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              {renderSidebarBody(false)}
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean 56px Sticky Top Bar (Breadcrumb + Quick Jump + Theme + 1 Primary Action) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setActiveTab('home')}
                  className="hidden text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 sm:inline whitespace-nowrap shrink-0"
                >
                  {activeNavMeta && activeTab !== 'home' ? activeNavMeta.group : 'Workspace'}
                </button>
                <span
                  aria-hidden="true"
                  className="hidden text-slate-300 dark:text-slate-700 sm:inline"
                >
                  /
                </span>
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {breadcrumbTitle}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-500 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Quick jump</span>
                <kbd className="hidden font-mono text-[10px] text-slate-400 md:inline">Ctrl K</kbd>
              </button>

              <button
                type="button"
                aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                onClick={() => setIsDark((d) => !d)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 shrink-0"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {activeTab === 'home' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('intake')}
                  className="inline-flex h-9 items-center rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                >
                  Upload File
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('home')}
                  className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                >
                  Studio Home
                </button>
              )}
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
            {shareBanner && (
              <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
                <span>{shareBanner}</span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => setShareBanner(null)}
                  className="rounded p-1 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {activeTab === 'home' && (
              <StudioHubView
                projects={projects}
                books={books}
                dramaSeries={dramaSeries}
                narratorVideos={narratorVideos}
                savedExportsCount={savedExports.length}
                cloudConnected={Boolean(cloudUser)}
                onNavigate={(tab) => setActiveTab(tab)}
                onSelectProject={(id) => {
                  setActiveProjectId(id);
                  setActiveTab('script');
                }}
                onSelectBook={(id) => {
                  setActiveBookId(id);
                  setActiveTab('ai-writer');
                }}
                onOpenCommandPalette={() => setCommandOpen(true)}
              />
            )}
            {activeTab === 'ai-writer' && (
              <AiBookGeneratorView
                books={books}
                activeBook={activeBook}
                speechRate={settings.speechRate}
                settings={settings}
                onChangeSettings={setSettings}
                autoMediaMap={autoMediaMap}
                onChangeAutoMediaMap={setAutoMediaMap}
                onBookCreatedOrUpdated={handleBookCreatedOrUpdated}
                onSelectBook={setActiveBookId}
                onSendToMediaStudio={handleSendBookToMediaStudio}
                onOpenOromoReader={handleOpenBookInOromoReader}
                onSendChapterToNarratorVideo={handleSendChapterToNarratorVideo}
                onArtifactCreated={handleArtifactCreated}
                onSavedToLocalStore={() => void refreshSavedExports()}
                dailyBookStatus={dailyBookStatus}
                onDailyBookStatusChange={applyDailyBookStatus}
                cloudUser={cloudUser}
                dailyCloudSyncState={dailyCloudSyncState}
                onOpenCloudTab={() => setActiveTab('cloud')}
                onBeforeForceDailyRegenerate={handleBeforeForceDailyRegenerate}
              />
            )}

            <div className={activeTab === 'series-drama' ? 'block' : 'hidden'}>
              <SeriesDramaStudioView
                seriesList={dramaSeries}
                seriesLoaded={dramaSeriesLoaded}
                settings={settings}
                cloudUser={cloudUser}
                onRefreshSeries={refreshDramaSeries}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            </div>

            {activeTab === 'dev-studio' && <DeveloperStudioView />}

            {activeTab === 'med-studio' && <MedicalScienceStudioView />}

            {activeTab === 'code-deploy' && (
              <CodeDeployStudioView
                books={books}
                projects={projects}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            )}

            {activeTab === 'narrator-videos' && (
              <NarratorVideoLibraryView
                books={books}
                videos={narratorVideos}
                settings={settings}
                cloudUser={cloudUser}
                sourcePreset={narratorVideoPreset}
                onClearSourcePreset={() => setNarratorVideoPreset(null)}
                onRefreshLibrary={refreshNarratorVideos}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            )}

            {activeTab === 'om-reader' && (
              <AfaanOromooReaderView
                projects={projects}
                books={books}
                activeProject={activeProject}
                activeBook={activeBook}
                settings={settings}
                voices={voices}
                preferredVoices={preferredVoices}
                readerTarget={readerTarget}
                autoMediaMap={autoMediaMap}
                onChangeAutoMediaMap={setAutoMediaMap}
                onClearReaderTarget={() => setReaderTarget(null)}
                onChangeSettings={setSettings}
                onChangePreferredVoice={(lang, uri) =>
                  setPreferredVoices((prev) => ({ ...prev, [lang]: uri }))
                }
                onImportDocumentToStudio={handleReaderDocumentUploaded}
                onArtifactCreated={handleArtifactCreated}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            )}

            {activeTab === 'intake' && (
              <DocumentIntakeView
                onProjectLoaded={handleProjectLoaded}
                speechRate={settings.speechRate}
              />
            )}

            {activeTab === 'script' && (
              <ScriptEditorView
                project={activeProject}
                settings={settings}
                preferredVoices={preferredVoices}
                onUpdateProject={handleUpdateProject}
                onProceedToExport={() => setActiveTab('studio')}
                onOpenOromoReader={handleOpenProjectInOromoReader}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            )}

            {activeTab === 'studio' && (
              <MediaStudioView
                project={activeProject}
                settings={settings}
                voices={voices}
                preferredVoices={preferredVoices}
                artifacts={artifacts}
                autoExportIntent={exportIntent}
                onClearExportIntent={() => setExportIntent(null)}
                onUploadDocument={handleStudioDocumentUploaded}
                onOpenOromoReader={handleOpenProjectInOromoReader}
                onUpdateProject={handleUpdateProject}
                onChangeSettings={setSettings}
                onChangePreferredVoice={(lang, uri) =>
                  setPreferredVoices((prev) => ({ ...prev, [lang]: uri }))
                }
                onArtifactCreated={handleArtifactCreated}
                onSavedToLocalStore={() => void refreshSavedExports()}
              />
            )}

            {activeTab === 'cloud' && (
              <CloudLibraryView
                user={cloudUser}
                projects={projects}
                books={books}
                activeProject={activeProject}
                activeBook={activeBook}
                lexicon={lexicon}
                onChangeLexicon={setLexicon}
                onMergeCloudData={handleMergeCloudData}
                onOpenSharedRecord={handleOpenSharedRecord}
              />
            )}

            {activeTab === 'exports' && (
              <SavedExportsView
                records={savedExports}
                projects={projects}
                books={books}
                settings={settings}
                onRefreshRecords={refreshSavedExports}
                onRestoreBackup={handleRestoreBackup}
              />
            )}
          </main>
        </div>
      </div>
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        navItems={paletteNavItems}
        projects={projects}
        books={books}
        isDark={isDark}
        dataUsageMode={activeDataMode}
        onNavigate={(tab) => setActiveTab(tab)}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setActiveTab('script');
        }}
        onSelectBook={(id) => {
          setActiveBookId(id);
          setActiveTab('ai-writer');
        }}
        onToggleTheme={() => setIsDark((d) => !d)}
        onSetDataMode={(mode) =>
          setSettings((prev) => ({
            ...prev,
            dataUsageMode: mode,
            lowDataMode: mode === 'low',
          }))
        }
      />
      <OfflineIndicator />
    </div>
  );
}
