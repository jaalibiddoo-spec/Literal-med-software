import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookMarked,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MEDICAL_BREAKTHROUGHS,
  MEDICAL_BUILTIN_GUIDES,
  MEDICAL_COURSE_TRACKS,
  MEDICAL_FLASHCARD_SEEDS,
  MEDICAL_READING_LIBRARY,
  type MedicalDiscipline,
  type MedicalReadingItem,
} from '../data/medicalStudioData';
import {
  getCourseById,
  getCoursesByDiscipline,
} from '../data/medicalCurriculumBooks';
import type { LastOpenedSession } from '../data/medicalCurriculumTypes';
import { loadCurriculumPrefs } from '../utils/curriculumReadingStore';
import {
  CurriculumReaderPanel,
  type CurriculumLaunchTarget,
} from './CurriculumReaderPanel';
import {
  buildClinicalGuidesPdfBlob,
  buildReadingLibraryPdfBlob,
} from '../utils/curriculumPdf';
import { MedicalToolsPanel } from './MedicalToolsPanel';
import { LabInterpreterPanel } from './LabInterpreterPanel';

type MedStudioSection =
  | 'courses'
  | 'curriculum'
  | 'lab-interpreter'
  | 'reading'
  | 'updates'
  | 'tools'
  | 'workspace';
type MedWorkspaceTab = 'notes' | 'flashcards' | 'tasks';
type MedTaskStatus = 'todo' | 'in-progress' | 'done';
type PubMedTopic =
  | 'breakthroughs'
  | 'medicine'
  | 'pharmacy'
  | 'laboratory'
  | 'midwifery'
  | 'radiology';

interface CustomModule {
  id: string;
  trackId: string;
  text: string;
}

interface CustomMedReading {
  id: string;
  title: string;
  url: string;
  category: MedicalReadingItem['category'];
  notes: string;
  addedAt: string;
}

interface MedNote {
  id: string;
  title: string;
  discipline: string;
  body: string;
  updatedAt: string;
}

interface MedFlashcard {
  id: string;
  discipline: MedicalDiscipline;
  front: string;
  back: string;
}

interface MedTask {
  id: string;
  title: string;
  priority: 'high' | 'medium' | 'low';
  status: MedTaskStatus;
  createdAt: string;
}

interface MedStudioState {
  completedModules: string[];
  customModules: CustomModule[];
  readItems: string[];
  bookmarkedItems: string[];
  customReadings: CustomMedReading[];
  notes: MedNote[];
  flashcards: MedFlashcard[];
  tasks: MedTask[];
}

interface PubMedArticle {
  pmid: string;
  title: string;
  journal: string;
  pubDate: string;
  authors: string[];
  url: string;
}

const STORAGE_KEY = 'qubee_fidel_medical_studio_state_v1';

const INITIAL_STATE: MedStudioState = {
  completedModules: [],
  customModules: [],
  readItems: [],
  bookmarkedItems: [],
  customReadings: [],
  notes: [
    {
      id: 'med_note_welcome',
      title: 'Clinical Rotation Study Plan',
      discipline: 'Medicine',
      body: `## Weekly Focus\n- Practice ABCDE primary survey & stepwise ABG interpretation\n- Review renal drug dosing (CrCl vs eGFR) & high-alert interactions\n- Walk through CLSI phlebotomy order of draw & WHO PPH 4 Ts bundle\n- Complete 5 chest X-ray RIPE + ABCDEF reviews`,
      updatedAt: new Date().toISOString(),
    },
  ],
  flashcards: MEDICAL_FLASHCARD_SEEDS.map((c) => ({ ...c })),
  tasks: [
    {
      id: 'med_task_1',
      title: 'Review Sepsis First-Hour Bundle & ABG practice cases',
      priority: 'high',
      status: 'in-progress',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'med_task_2',
      title: 'Bookmark WHO Labour Care Guide & ACR Appropriateness Criteria',
      priority: 'medium',
      status: 'todo',
      createdAt: new Date().toISOString(),
    },
  ],
};

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeMedState(
  parsed: Partial<MedStudioState>,
  useDefaultsWhenMissing: boolean
): MedStudioState {
  const stringArr = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const validDisc = (d: unknown): d is MedicalDiscipline =>
    d === 'Medicine' ||
    d === 'Pharmacy' ||
    d === 'Laboratory' ||
    d === 'Midwifery' ||
    d === 'Radiology';

  return {
    completedModules: stringArr(parsed.completedModules),
    customModules: Array.isArray(parsed.customModules)
      ? parsed.customModules.filter(
          (m): m is CustomModule =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof m.id === 'string' &&
            typeof m.trackId === 'string' &&
            typeof m.text === 'string'
        )
      : [],
    readItems: stringArr(parsed.readItems),
    bookmarkedItems: stringArr(parsed.bookmarkedItems),
    customReadings: Array.isArray(parsed.customReadings)
      ? parsed.customReadings.filter(
          (c): c is CustomMedReading =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof c.id === 'string' &&
            typeof c.title === 'string' &&
            typeof c.url === 'string' &&
            isValidHttpUrl(c.url)
        )
      : [],
    notes: Array.isArray(parsed.notes)
      ? parsed.notes.filter(
          (n): n is MedNote =>
            Boolean(n) && typeof n === 'object' && typeof n.id === 'string' && typeof n.title === 'string'
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.notes
        : [],
    flashcards: Array.isArray(parsed.flashcards)
      ? parsed.flashcards.filter(
          (f): f is MedFlashcard =>
            Boolean(f) &&
            typeof f === 'object' &&
            typeof f.id === 'string' &&
            typeof f.front === 'string' &&
            typeof f.back === 'string' &&
            validDisc(f.discipline)
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.flashcards
        : [],
    tasks: Array.isArray(parsed.tasks)
      ? parsed.tasks.filter(
          (t): t is MedTask =>
            Boolean(t) &&
            typeof t === 'object' &&
            typeof t.id === 'string' &&
            typeof t.title === 'string' &&
            (t.status === 'todo' || t.status === 'in-progress' || t.status === 'done')
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.tasks
        : [],
  };
}

function loadMedStudioState(): MedStudioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<MedStudioState>;
    return sanitizeMedState(parsed, true);
  } catch {
    return INITIAL_STATE;
  }
}

function triggerDownload(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function MedicalScienceStudioView() {
  const [state, setState] = useState<MedStudioState>(loadMedStudioState);
  const [lastReadSession, setLastReadSession] = useState<LastOpenedSession | null>(() => {
    try {
      return loadCurriculumPrefs().lastOpened;
    } catch {
      return null;
    }
  });
  const [section, setSection] = useState<MedStudioSection>(() => {
    try {
      const prefs = loadCurriculumPrefs();
      if (prefs.autoOpenLast && prefs.lastOpened) return 'curriculum';
    } catch {
      // fallback to courses
    }
    return 'courses';
  });
  const [launchTarget, setLaunchTarget] = useState<CurriculumLaunchTarget | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<MedWorkspaceTab>('notes');

  const openCurriculum = useCallback(
    (opts: Omit<CurriculumLaunchTarget, 'nonce'>) => {
      setLaunchTarget({ ...opts, nonce: Date.now() + Math.random() });
      setSection('curriculum');
    },
    []
  );

  // Courses UI
  const [selectedTrackId, setSelectedTrackId] = useState<string>(MEDICAL_COURSE_TRACKS[0].id);
  const [newModuleText, setNewModuleText] = useState('');

  // Reading & Guidelines UI
  const [readingQuery, setReadingQuery] = useState('');
  const [readingCategory, setReadingCategory] = useState<string>('All');
  const [showBookmarkedOnly, setShowBookmarkedOnly] = useState(false);
  const [activeGuideId, setActiveGuideId] = useState<string>(MEDICAL_BUILTIN_GUIDES[0].id);
  const [customReadTitle, setCustomReadTitle] = useState('');
  const [customReadUrl, setCustomReadUrl] = useState('');
  const [customReadCat, setCustomReadCat] = useState<MedicalReadingItem['category']>('Guidelines');
  const [customReadNotes, setCustomReadNotes] = useState('');
  const [readingError, setReadingError] = useState<string | null>(null);
  const [guidePdfBusy, setGuidePdfBusy] = useState(false);

  const downloadBlobFile = useCallback((blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, []);

  // Live PubMed Updates UI
  const [pubmedTopic, setPubmedTopic] = useState<PubMedTopic>('breakthroughs');
  const [pubmedQuery, setPubmedQuery] = useState('');
  const [pubmedArticles, setPubmedArticles] = useState<PubMedArticle[]>([]);
  const [pubmedFetchedAt, setPubmedFetchedAt] = useState<string | null>(null);
  const [pubmedLoading, setPubmedLoading] = useState(false);
  const [pubmedError, setPubmedError] = useState<string | null>(null);
  const [pubmedLoadedOnce, setPubmedLoadedOnce] = useState(false);

  // Workspace: Notes
  const [activeNoteId, setActiveNoteId] = useState<string | null>(state.notes[0]?.id ?? null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDiscipline, setNoteDiscipline] = useState<string>('Medicine');

  // Workspace: Flashcards
  const [fcDisc, setFcDisc] = useState<MedicalDiscipline>('Medicine');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcFilter, setFcFilter] = useState<string>('All');
  const [flippedCardIds, setFlippedCardIds] = useState<string[]>([]);

  // Workspace: Tasks
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<MedTask['priority']>('medium');

  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const fetchPubMedUpdates = useCallback(async (topic: PubMedTopic, customQ?: string) => {
    setPubmedLoading(true);
    setPubmedError(null);
    try {
      const params = new URLSearchParams({ topic });
      if (customQ && customQ.trim()) params.set('q', customQ.trim());
      const resp = await fetch(`/api/medical/pubmed-updates?${params.toString()}`);
      const json = (await resp.json()) as {
        ok?: boolean;
        articles?: PubMedArticle[];
        fetchedAt?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Could not load live PubMed updates.');
      }
      setPubmedArticles(Array.isArray(json.articles) ? json.articles : []);
      setPubmedFetchedAt(json.fetchedAt ?? new Date().toISOString());
      setPubmedLoadedOnce(true);
    } catch (err) {
      setPubmedError(
        err instanceof Error ? err.message : 'Live PubMed feed is currently unavailable.'
      );
      setPubmedLoadedOnce(true);
    } finally {
      setPubmedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'updates' && !pubmedLoadedOnce && !pubmedLoading) {
      void fetchPubMedUpdates(pubmedTopic);
    }
  }, [section, pubmedLoadedOnce, pubmedLoading, pubmedTopic, fetchPubMedUpdates]);

  // Validated KPI counts
  const validModuleKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const track of MEDICAL_COURSE_TRACKS) {
      track.modules.forEach((_, idx) => keys.add(`${track.id}:${idx}`));
    }
    for (const cm of state.customModules) {
      keys.add(`custom:${cm.id}`);
    }
    return keys;
  }, [state.customModules]);

  const totalModuleCount = validModuleKeys.size;
  const doneModuleCount = useMemo(
    () => state.completedModules.filter((k) => validModuleKeys.has(k)).length,
    [state.completedModules, validModuleKeys]
  );
  const overallProgressPct = totalModuleCount
    ? Math.round((doneModuleCount / totalModuleCount) * 100)
    : 0;

  const activeTrack =
    MEDICAL_COURSE_TRACKS.find((t) => t.id === selectedTrackId) ?? MEDICAL_COURSE_TRACKS[0];
  const activeTrackCustomModules = state.customModules.filter((m) => m.trackId === activeTrack.id);

  const toggleModule = (key: string) => {
    setState((prev) => ({
      ...prev,
      completedModules: prev.completedModules.includes(key)
        ? prev.completedModules.filter((k) => k !== key)
        : [...prev.completedModules, key],
    }));
  };

  const addCustomModule = () => {
    const clean = newModuleText.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      customModules: [
        ...prev.customModules,
        { id: `cm_${Date.now().toString(36)}`, trackId: activeTrack.id, text: clean },
      ],
    }));
    setNewModuleText('');
  };

  const deleteCustomModule = (id: string) => {
    const key = `custom:${id}`;
    setState((prev) => ({
      ...prev,
      customModules: prev.customModules.filter((m) => m.id !== id),
      completedModules: prev.completedModules.filter((k) => k !== key),
    }));
  };

  const allReadingItems = useMemo(() => {
    const customMapped: Array<MedicalReadingItem & { isCustom?: boolean }> =
      state.customReadings.map((c) => ({
        id: c.id,
        title: c.title,
        source: 'Custom Saved Link',
        url: c.url,
        category: c.category,
        format: 'Reference',
        summary: c.notes || 'Personal saved guideline or study resource.',
        cadence: 'Saved',
        isCustom: true,
      }));
    return [...customMapped, ...MEDICAL_READING_LIBRARY];
  }, [state.customReadings]);

  const completedReadingCount = useMemo(() => {
    const ids = new Set(allReadingItems.map((i) => i.id));
    return state.readItems.filter((id) => ids.has(id)).length;
  }, [allReadingItems, state.readItems]);

  const filteredReadings = useMemo(() => {
    const q = readingQuery.trim().toLowerCase();
    return allReadingItems.filter((item) => {
      if (readingCategory !== 'All' && item.category !== readingCategory) return false;
      if (showBookmarkedOnly && !state.bookmarkedItems.includes(item.id)) return false;
      if (q && !`${item.title} ${item.source} ${item.summary} ${item.category}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allReadingItems, readingCategory, readingQuery, showBookmarkedOnly, state.bookmarkedItems]);

  const activeGuide =
    MEDICAL_BUILTIN_GUIDES.find((g) => g.id === activeGuideId) ?? MEDICAL_BUILTIN_GUIDES[0];

  const handleAddCustomReading = () => {
    const title = customReadTitle.trim();
    const url = customReadUrl.trim();
    if (!title || !url) {
      setReadingError('Enter both a title and a valid http(s) URL.');
      return;
    }
    if (!isValidHttpUrl(url)) {
      setReadingError('URL must start with https:// or http://');
      return;
    }
    setReadingError(null);
    const entry: CustomMedReading = {
      id: `mread_${Date.now().toString(36)}`,
      title,
      url,
      category: customReadCat,
      notes: customReadNotes.trim(),
      addedAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, customReadings: [entry, ...prev.customReadings] }));
    setCustomReadTitle('');
    setCustomReadUrl('');
    setCustomReadNotes('');
  };

  const toggleRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      readItems: prev.readItems.includes(id)
        ? prev.readItems.filter((x) => x !== id)
        : [...prev.readItems, id],
    }));
  };

  const toggleBookmark = (id: string) => {
    setState((prev) => ({
      ...prev,
      bookmarkedItems: prev.bookmarkedItems.includes(id)
        ? prev.bookmarkedItems.filter((x) => x !== id)
        : [...prev.bookmarkedItems, id],
    }));
  };

  const handleCreateNote = () => {
    const title = noteTitle.trim();
    if (!title) return;
    const note: MedNote = {
      id: `med_note_${Date.now().toString(36)}`,
      title,
      discipline: noteDiscipline,
      body: '',
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setActiveNoteId(note.id);
    setNoteTitle('');
  };

  const activeNote = state.notes.find((n) => n.id === activeNoteId) ?? state.notes[0] ?? null;

  const handleAddFlashcard = () => {
    if (!fcFront.trim() || !fcBack.trim()) return;
    const card: MedFlashcard = {
      id: `fc_${Date.now().toString(36)}`,
      discipline: fcDisc,
      front: fcFront.trim(),
      back: fcBack.trim(),
    };
    setState((prev) => ({ ...prev, flashcards: [card, ...prev.flashcards] }));
    setFcFront('');
    setFcBack('');
  };

  const filteredFlashcards = useMemo(() => {
    if (fcFilter === 'All') return state.flashcards;
    return state.flashcards.filter((c) => c.discipline === fcFilter);
  }, [fcFilter, state.flashcards]);

  const handleAddTask = () => {
    const title = taskTitle.trim();
    if (!title) return;
    setState((prev) => ({
      ...prev,
      tasks: [
        {
          id: `mtask_${Date.now().toString(36)}`,
          title,
          priority: taskPriority,
          status: 'todo',
          createdAt: new Date().toISOString(),
        },
        ...prev.tasks,
      ],
    }));
    setTaskTitle('');
  };

  const moveTask = (id: string, nextStatus: MedTaskStatus) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)),
    }));
  };

  const handleImportBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setBackupNotice({
          type: 'error',
          text: 'Could not read backup file. Expected a JSON object export.',
        });
        return;
      }
      const next = sanitizeMedState(parsed as Partial<MedStudioState>, false);
      setState(next);
      setActiveNoteId(next.notes[0]?.id ?? null);
      setBackupNotice({
        type: 'success',
        text: 'Medical Science Studio workspace restored cleanly.',
      });
    } catch {
      setBackupNotice({
        type: 'error',
        text: 'Could not read backup file. Please select a valid .json export.',
      });
    }
  };

  const doneTasksCount = state.tasks.filter((t) => t.status === 'done').length;

  return (
    <div className="space-y-6">
      {/* Studio Hero Header */}
      <section className="overflow-hidden rounded-2xl border border-teal-500/25 bg-slate-950 p-6 text-white shadow-xl lg:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-teal-300">
              <Stethoscope className="h-3.5 w-3.5" />
              <span>Medical Science Studio</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Medicine, Pharmacy, Laboratory, Midwifery &amp; Radiology
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Structured health-sciences courses, official WHO/CDC/NICE/FIGO/ACR guidelines, live
              peer-reviewed PubMed updates, landmark breakthroughs, clinical calculators, and a
              personal study workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerDownload(
                  JSON.stringify(state, null, 2),
                  `medical-science-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  'application/json'
                );
                setBackupNotice({
                  type: 'success',
                  text: 'Exported Medical Science Studio backup (.json).',
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Workspace</span>
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20">
              <Upload className="h-3.5 w-3.5 text-teal-300" />
              <span>Import</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportBackup(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Live KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Course Mastery
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {overallProgressPct}%{' '}
              <span className="text-xs font-normal text-slate-400">
                ({doneModuleCount}/{totalModuleCount})
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Guidelines Read
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {completedReadingCount}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {allReadingItems.length}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Notes &amp; Cards
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {state.notes.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                · {state.flashcards.length} cards
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Study Tasks Done
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {doneTasksCount}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {state.tasks.length}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Educational Disclaimer */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>Educational &amp; Reference Notice:</strong> Course checklists, reference ranges,
        and clinical calculators support learning and study review only. Always verify dosing,
        diagnostics, and patient decisions against current official guidelines, local protocols,
        and qualified clinical supervision.
      </div>

      {backupNotice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2 text-xs font-medium ${
            backupNotice.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
              : 'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
          }`}
        >
          <span>{backupNotice.text}</span>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            className="hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Continue Reading Banner */}
      {lastReadSession && section !== 'curriculum' && (() => {
        const lastCourse = getCourseById(lastReadSession.courseId);
        const lastBook = lastCourse?.alternativeBooks.find(
          (b) => b.id === lastReadSession.bookId
        );
        return (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50/90 via-white to-amber-50/70 px-4 py-3 dark:border-teal-800/70 dark:from-teal-950/40 dark:via-slate-900 dark:to-amber-950/20">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                <BookMarked className="h-3.5 w-3.5" />
                <span>Continue Reading · {lastReadSession.discipline}</span>
                {lastReadSession.kind === 'master-pdf' && (
                  <span className="text-amber-700 dark:text-amber-400">· All 5 Disciplines Master PDF</span>
                )}
                {lastReadSession.kind === 'discipline-pdf' && (
                  <span className="text-amber-700 dark:text-amber-400">· Full Volume PDF</span>
                )}
                {lastReadSession.kind === 'uploaded-pdf' && (
                  <span className="text-amber-700 dark:text-amber-400">· Uploaded PDF</span>
                )}
              </div>
              <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {lastCourse
                  ? `${lastCourse.code}: ${lastCourse.title}`
                  : `${lastReadSession.discipline} Curriculum`}
              </div>
              <div className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                {lastBook
                  ? `${lastBook.title} (${lastBook.style})`
                  : lastCourse?.chapters[lastReadSession.chapterIndex]?.title
                    ? `Chapter ${lastReadSession.chapterIndex + 1}: ${lastCourse.chapters[lastReadSession.chapterIndex].title}`
                    : `Resume in ${lastReadSession.viewMode === 'pdf' ? 'PDF Reader' : 'Studio Reader'}`}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  openCurriculum({
                    discipline: lastReadSession.discipline,
                    courseId: lastReadSession.courseId,
                    viewMode: 'studio',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-600"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Continue Reading</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openCurriculum({
                    discipline: lastReadSession.discipline,
                    courseId: lastReadSession.courseId,
                    viewMode: 'pdf',
                    compileMasterAll: lastReadSession.kind === 'master-pdf',
                    compileFullDiscipline: lastReadSession.kind === 'discipline-pdf',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-amber-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Open PDF</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Primary Section Switcher */}
      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            ['courses', 'Courses (5 Disciplines)', GraduationCap],
            ['curriculum', 'Curriculum Books & PDF', BookMarked],
            ['lab-interpreter', 'Lab Interpreter (PDF)', FileSearch],
            ['reading', 'Reading & Guidelines', BookOpen],
            ['updates', 'Updates & Breakthroughs', Newspaper],
            ['tools', 'Clinical & Lab Tools', Calculator],
            ['workspace', 'Study Workspace', Layers],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-amber-300 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* ── SECTION 1: COURSES & ROADMAPS ──────────────────────────────────── */}
      {section === 'courses' && (
        <div className="grid gap-5 lg:grid-cols-[290px_1fr]">
          <aside className="space-y-2">
            {MEDICAL_COURSE_TRACKS.map((track) => {
              const customForTrack = state.customModules.filter((m) => m.trackId === track.id);
              const keys = [
                ...track.modules.map((_, i) => `${track.id}:${i}`),
                ...customForTrack.map((c) => `custom:${c.id}`),
              ];
              const done = keys.filter((k) => state.completedModules.includes(k)).length;
              const pct = keys.length ? Math.round((done / keys.length) * 100) : 0;
              const selected = track.id === activeTrack.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => setSelectedTrackId(track.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-white hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {track.discipline}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {track.name}
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </aside>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="space-y-1.5 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                <span>{activeTrack.discipline}</span>
                <span>·</span>
                <span>{activeTrack.level} Curriculum</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {activeTrack.name}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">{activeTrack.tagline}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeTrack.focusAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </div>

            {/* Integrated Required Curriculum Courses, Textbooks & PDFs */}
            {(() => {
              const discCourses = getCoursesByDiscipline(activeTrack.discipline);
              if (discCourses.length === 0) return null;
              return (
                <div className="space-y-3 rounded-xl border border-teal-200/80 bg-teal-50/40 p-4 dark:border-teal-900/60 dark:bg-teal-950/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                        Required {activeTrack.discipline} Courses, Books &amp; Detailed PDFs (
                        {discCourses.length})
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        Read every required course continuously in-studio, switch alternative
                        books per subject, or compile detailed PDF textbooks.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openCurriculum({
                          discipline: activeTrack.discipline,
                          courseId: discCourses[0].id,
                          viewMode: 'pdf',
                          compileFullDiscipline: true,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Full {activeTrack.discipline} Textbook PDF</span>
                    </button>
                  </div>
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {discCourses.map((course) => (
                      <div
                        key={course.id}
                        className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
                            <span className="text-teal-700 dark:text-teal-400">
                              {course.code} · {course.stage}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {course.chapters.length} ch · {course.alternativeBooks.length} books
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">
                            {course.title}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                            {course.overview}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openCurriculum({
                                discipline: activeTrack.discipline,
                                courseId: course.id,
                                viewMode: 'studio',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-teal-600"
                          >
                            <BookOpen className="h-3 w-3" />
                            <span>Read Book</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openCurriculum({
                                discipline: activeTrack.discipline,
                                courseId: course.id,
                                viewMode: 'pdf',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <FileText className="h-3 w-3" />
                            <span>Open PDF</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Course Modules &amp; Mastery Checklist
              </h3>
              <div className="space-y-1.5">
                {activeTrack.modules.map((mod, idx) => {
                  const key = `${activeTrack.id}:${idx}`;
                  const checked = state.completedModules.includes(key);
                  return (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                        checked
                          ? 'border-teal-300 bg-teal-50/60 text-teal-900 line-through dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-200'
                          : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleModule(key)}
                        className="mt-0.5 accent-teal-600"
                      />
                      <span>{mod}</span>
                    </label>
                  );
                })}
                {activeTrackCustomModules.map((cm) => {
                  const key = `custom:${cm.id}`;
                  const checked = state.completedModules.includes(key);
                  return (
                    <div
                      key={cm.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/20"
                    >
                      <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModule(key)}
                          className="accent-teal-600"
                        />
                        <span className={checked ? 'line-through opacity-75' : ''}>{cm.text}</span>
                      </label>
                      <button
                        type="button"
                        aria-label="Remove custom module"
                        onClick={() => deleteCustomModule(cm.id)}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  value={newModuleText}
                  onChange={(e) => setNewModuleText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addCustomModule();
                  }}
                  placeholder={`Add custom ${activeTrack.discipline} lecture, topic, or rotation goal...`}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={addCustomModule}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>

            {/* Key Protocol */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Core Bedside Protocol: {activeTrack.protocolTitle}
              </h3>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-200">
                {activeTrack.protocolSummary}
              </pre>
            </div>

            {/* Pitfalls & Competencies */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Safety Pitfalls to Watch
                </h4>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {activeTrack.pitfalls.map((p) => (
                    <li key={p}>• {p}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-900/50 dark:bg-teal-950/20 space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                  Key Practical / OSCE Competencies
                </h4>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {activeTrack.competencies.map((c) => (
                    <li key={c}>→ {c}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── SECTION 2: READING MATERIAL & GUIDELINES ───────────────────────── */}
      {section === 'reading' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Built-In Clinical Quick Guides (Offline Reference)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  High-yield summaries across Medicine, Pharmacy, Laboratory, Midwifery, and Radiology.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={guidePdfBusy}
                  onClick={async () => {
                    setGuidePdfBusy(true);
                    try {
                      const built = await buildClinicalGuidesPdfBlob(
                        [activeGuide],
                        activeGuide.title,
                        `guide-${activeGuide.discipline}-${activeGuide.title}`
                      );
                      downloadBlobFile(built.blob, built.fileName);
                    } catch (err) {
                      setBackupNotice({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Could not export guide PDF.',
                      });
                    } finally {
                      setGuidePdfBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-teal-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>This Guide PDF</span>
                </button>
                <button
                  type="button"
                  disabled={guidePdfBusy}
                  onClick={async () => {
                    setGuidePdfBusy(true);
                    try {
                      const built = await buildClinicalGuidesPdfBlob(
                        MEDICAL_BUILTIN_GUIDES,
                        'All Clinical Quick Guides (Offline Volume)',
                        'all-medical-clinical-quick-guides'
                      );
                      downloadBlobFile(built.blob, built.fileName);
                    } catch (err) {
                      setBackupNotice({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Could not export all guides PDF.',
                      });
                    } finally {
                      setGuidePdfBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950"
                >
                  {guidePdfBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>All Guides PDF</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {MEDICAL_BUILTIN_GUIDES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGuideId(g.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeGuide.id === g.id
                      ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>
            <article className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-950/50">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  {activeGuide.discipline} · {activeGuide.readTime} read
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                  {activeGuide.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {activeGuide.summary}
                </p>
              </div>
              <div className="space-y-4">
                {activeGuide.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-1.5">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {sec.heading}
                    </h4>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {sec.body}
                    </p>
                    {sec.highlight && (
                      <div className="rounded-lg bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-amber-200">
                        {sec.highlight}
                      </div>
                    )}
                    {sec.bullets && (
                      <ul className="space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300 list-disc">
                        {sec.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Official Guidelines, Textbooks &amp; Reading Library ({filteredReadings.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track reading progress, bookmark essential portals, and save your own references.
                </p>
              </div>
              <button
                type="button"
                disabled={guidePdfBusy || filteredReadings.length === 0}
                onClick={async () => {
                  setGuidePdfBusy(true);
                  try {
                    const built = await buildReadingLibraryPdfBlob(filteredReadings);
                    downloadBlobFile(built.blob, built.fileName);
                  } catch (err) {
                    setBackupNotice({
                      type: 'error',
                      text: err instanceof Error ? err.message : 'Could not export reading library PDF.',
                    });
                  } finally {
                    setGuidePdfBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Library PDF ({filteredReadings.length})</span>
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={readingQuery}
                    onChange={(e) => setReadingQuery(e.target.value)}
                    placeholder="Search guidelines..."
                    className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <select
                  aria-label="Filter medical reading category"
                  value={readingCategory}
                  onChange={(e) => setReadingCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {['All', 'Guidelines', 'Medicine', 'Pharmacy', 'Laboratory', 'Midwifery', 'Radiology', 'Public Health'].map(
                    (c) => (
                      <option key={c} value={c}>{c}</option>
                    )
                  )}
                </select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700">
                  <input
                    type="checkbox"
                    checked={showBookmarkedOnly}
                    onChange={(e) => setShowBookmarkedOnly(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Bookmarked</span>
                </label>
              </div>
            </div>

            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50 md:grid-cols-[1fr_1fr_140px_auto]">
              <input
                value={customReadTitle}
                onChange={(e) => setCustomReadTitle(e.target.value)}
                placeholder="Save guideline or journal title..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                value={customReadUrl}
                onChange={(e) => setCustomReadUrl(e.target.value)}
                placeholder="https://..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                aria-label="Custom medical link category"
                value={customReadCat}
                onChange={(e) => setCustomReadCat(e.target.value as MedicalReadingItem['category'])}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {(['Guidelines', 'Medicine', 'Pharmacy', 'Laboratory', 'Midwifery', 'Radiology', 'Public Health'] as const).map(
                  (c) => (
                    <option key={c} value={c}>{c}</option>
                  )
                )}
              </select>
              <button
                type="button"
                onClick={handleAddCustomReading}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
              <input
                value={customReadNotes}
                onChange={(e) => setCustomReadNotes(e.target.value)}
                placeholder="Optional short note..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 md:col-span-4"
              />
              {readingError && (
                <div className="text-xs text-red-600 dark:text-red-400 md:col-span-4">
                  {readingError}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredReadings.map((item) => {
                const isRead = state.readItems.includes(item.id);
                const isBookmarked = state.bookmarkedItems.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                      isRead
                        ? 'border-teal-300 bg-teal-50/40 dark:border-teal-800 dark:bg-teal-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                          {item.category} · {item.format}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark item'}
                            onClick={() => toggleBookmark(item.id)}
                            className={`rounded p-1 ${
                              isBookmarked ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <Bookmark className="h-3.5 w-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
                          </button>
                          {'isCustom' in item && Boolean(item.isCustom) && (
                            <button
                              type="button"
                              aria-label="Delete saved link"
                              onClick={() =>
                                setState((prev) => ({
                                  ...prev,
                                  customReadings: prev.customReadings.filter((c) => c.id !== item.id),
                                  readItems: prev.readItems.filter((id) => id !== item.id),
                                  bookmarkedItems: prev.bookmarkedItems.filter((id) => id !== item.id),
                                }))
                              }
                              className="rounded p-1 text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.summary}
                      </p>
                      <div className="text-[10px] text-slate-400">
                        {item.source} · {item.cadence}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => toggleRead(item.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                          isRead
                            ? 'bg-teal-700 text-white'
                            : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{isRead ? 'Read' : 'Mark Read'}</span>
                      </button>
                      <a
                        href={isValidHttpUrl(item.url) ? item.url : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline dark:text-amber-400"
                      >
                        <span>Open Resource</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
              {filteredReadings.length === 0 && (
                <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  No guidelines or reading items match your current filter.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ── SECTION 3: LIVE UPDATES & SCIENCE BREAKTHROUGHS ────────────────── */}
      {section === 'updates' && (
        <div className="space-y-6">
          {/* Live PubMed Feed */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Newspaper className="h-4 w-4 text-teal-600" />
                  <span>Live Peer-Reviewed Research Updates (PubMed / NCBI)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pulls real recent publications directly from PubMed with verified journal names
                  and PMIDs.
                  {pubmedFetchedAt && (
                    <span className="ml-1 font-mono text-[10px]">
                      Updated {new Date(pubmedFetchedAt).toLocaleTimeString()}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={pubmedLoading}
                onClick={() => void fetchPubMedUpdates(pubmedTopic, pubmedQuery)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-60"
              >
                {pubmedLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Refresh Feed</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['breakthroughs', 'Top Trials & Breakthroughs'],
                  ['medicine', 'Medicine'],
                  ['pharmacy', 'Pharmacy'],
                  ['laboratory', 'Laboratory'],
                  ['midwifery', 'Midwifery'],
                  ['radiology', 'Radiology'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPubmedTopic(id);
                    setPubmedQuery('');
                    void fetchPubMedUpdates(id);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    pubmedTopic === id && !pubmedQuery.trim()
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={pubmedQuery}
                onChange={(e) => setPubmedQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && pubmedQuery.trim()) {
                    void fetchPubMedUpdates(pubmedTopic, pubmedQuery);
                  }
                }}
                placeholder="Search any medical topic on PubMed (e.g. malaria vaccine, sepsis lactate, MRI AI)..."
                className="flex-1 min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                disabled={pubmedLoading || !pubmedQuery.trim()}
                onClick={() => void fetchPubMedUpdates(pubmedTopic, pubmedQuery)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950"
              >
                <Search className="h-3.5 w-3.5" />
                Search PubMed
              </button>
            </div>

            {pubmedLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-10 text-xs text-slate-500 dark:border-slate-800">
                <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                <span>Fetching live citations from PubMed...</span>
              </div>
            ) : pubmedError ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200 space-y-2">
                <p>{pubmedError}</p>
                <a
                  href="https://pubmed.ncbi.nlm.nih.gov/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  Open PubMed directly <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ) : pubmedArticles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                No recent citations returned for this query. Try another search term.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {pubmedArticles.map((art) => (
                  <article
                    key={art.pmid}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                        {art.pubDate || 'Recent'} · PMID {art.pmid}
                      </div>
                      <h3 className="text-xs font-bold leading-snug text-slate-900 dark:text-white">
                        {art.title}
                      </h3>
                      <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {art.journal}
                      </div>
                      {art.authors.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                          {art.authors.join(', ')}
                        </div>
                      )}
                    </div>
                    <a
                      href={isValidHttpUrl(art.url) ? art.url : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 border-t border-slate-200/70 pt-2.5 text-[11px] font-semibold text-teal-700 hover:underline dark:border-slate-800 dark:text-teal-400"
                    >
                      <span>Read Abstract on PubMed</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Landmark Medical Science Breakthroughs */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span>Landmark Medical Science Breakthroughs</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-impact discoveries reshaping modern clinical care, pharmacology, diagnostics,
                maternal health, and imaging.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {MEDICAL_BREAKTHROUGHS.map((bt) => (
                <div
                  key={bt.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-amber-700 dark:text-amber-400">{bt.year}</span>
                      <span className="text-teal-700 dark:text-teal-400">{bt.discipline}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{bt.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {bt.impact}
                    </p>
                  </div>
                  <a
                    href={isValidHttpUrl(bt.sourceUrl) ? bt.sourceUrl : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    <span>{bt.sourceLabel}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ── SECTION: LAB RESULT INTERPRETER (IMAGE / PDF -> PDF REPORT) ─────── */}
      {section === 'lab-interpreter' && <LabInterpreterPanel />}

      {/* ── SECTION 4: CLINICAL & LAB TOOLS ────────────────────────────────── */}
      {section === 'tools' && <MedicalToolsPanel />}

      {/* ── SECTION 5: STUDY WORKSPACE ─────────────────────────────────────── */}
      {section === 'workspace' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['notes', `Study Notes (${state.notes.length})`, BookOpen],
                ['flashcards', `Active-Recall Flashcards (${state.flashcards.length})`, RotateCw],
                ['tasks', `Rotation Tasks (${state.tasks.length})`, CheckCircle2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setWorkspaceTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  workspaceTab === id
                    ? 'border-teal-600 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {workspaceTab === 'notes' && (
            <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
              <aside className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="space-y-2">
                  <input
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateNote();
                    }}
                    placeholder="New study note title..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    aria-label="Note discipline"
                    value={noteDiscipline}
                    onChange={(e) => setNoteDiscipline(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {['Medicine', 'Pharmacy', 'Laboratory', 'Midwifery', 'Radiology', 'Research'].map(
                      (c) => (
                        <option key={c} value={c}>{c}</option>
                      )
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={handleCreateNote}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create Note
                  </button>
                </div>
                <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                  {state.notes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setActiveNoteId(n.id)}
                      className={`w-full rounded-lg border p-2.5 text-left text-xs transition ${
                        activeNote?.id === n.id
                          ? 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                        {n.title}
                      </div>
                      <div className="text-[10px] text-slate-500">{n.discipline}</div>
                    </button>
                  ))}
                </div>
              </aside>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                {activeNote ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-[10px] font-bold uppercase text-teal-700 dark:text-teal-400">
                          {activeNote.discipline}
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {activeNote.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const slug = activeNote.title
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')
                              .replace(/^-+|-+$/g, '');
                            triggerDownload(
                              `# ${activeNote.title}\n\n${activeNote.body}`,
                              `${slug || 'medical-note'}.md`,
                              'text/markdown;charset=utf-8'
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium dark:border-slate-700"
                        >
                          <Download className="h-3 w-3" />
                          .md
                        </button>
                        <button
                          type="button"
                          aria-label="Delete note"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              notes: prev.notes.filter((n) => n.id !== activeNote.id),
                            }))
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={activeNote.body}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState((prev) => ({
                          ...prev,
                          notes: prev.notes.map((n) =>
                            n.id === activeNote.id
                              ? { ...n, body: val, updatedAt: new Date().toISOString() }
                              : n
                          ),
                        }));
                      }}
                      rows={14}
                      placeholder="Write case notes, drug mnemonics, lab patterns, or guideline takeaways..."
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Create your first study note on the left.</p>
                )}
              </div>
            </div>
          )}

          {workspaceTab === 'flashcards' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Add Active-Recall Flashcard
                </h3>
                <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                  <select
                    aria-label="Flashcard discipline"
                    value={fcDisc}
                    onChange={(e) => setFcDisc(e.target.value as MedicalDiscipline)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {(['Medicine', 'Pharmacy', 'Laboratory', 'Midwifery', 'Radiology'] as const).map(
                      (d) => (
                        <option key={d} value={d}>{d}</option>
                      )
                    )}
                  </select>
                  <input
                    value={fcFront}
                    onChange={(e) => setFcFront(e.target.value)}
                    placeholder="Question / prompt (front)..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <textarea
                  value={fcBack}
                  onChange={(e) => setFcBack(e.target.value)}
                  rows={2}
                  placeholder="Answer / high-yield explanation (back)..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={handleAddFlashcard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Flashcard
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {['All', 'Medicine', 'Pharmacy', 'Laboratory', 'Midwifery', 'Radiology'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFcFilter(d)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      fcFilter === d
                        ? 'bg-teal-700 text-white'
                        : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {filteredFlashcards.map((card) => {
                  const flipped = flippedCardIds.includes(card.id);
                  return (
                    <div
                      key={card.id}
                      className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                        flipped
                          ? 'border-teal-400 bg-teal-50/50 dark:border-teal-700 dark:bg-teal-950/30'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            {card.discipline} · {flipped ? 'Answer' : 'Question'}
                          </span>
                          <button
                            type="button"
                            aria-label="Delete flashcard"
                            onClick={() => {
                              setState((prev) => ({
                                ...prev,
                                flashcards: prev.flashcards.filter((c) => c.id !== card.id),
                              }));
                              setFlippedCardIds((prev) => prev.filter((id) => id !== card.id));
                            }}
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-900 dark:text-slate-100">
                          {flipped ? card.back : card.front}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFlippedCardIds((prev) =>
                            prev.includes(card.id)
                              ? prev.filter((id) => id !== card.id)
                              : [...prev, card.id]
                          )
                        }
                        className="mt-4 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <RotateCw className="h-3 w-3" />
                        <span>{flipped ? 'Show Question' : 'Reveal Answer'}</span>
                      </button>
                    </div>
                  );
                })}
                {filteredFlashcards.length === 0 && (
                  <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                    No flashcards in this discipline yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {workspaceTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddTask();
                  }}
                  placeholder="Add an exam topic, lab competency, or rotation task..."
                  className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  aria-label="Study task priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as MedTask['priority'])}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddTask}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Task
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {(
                  [
                    ['todo', 'To Study'],
                    ['in-progress', 'In Progress'],
                    ['done', 'Completed'],
                  ] as const
                ).map(([colStatus, colLabel]) => {
                  const colTasks = state.tasks.filter((t) => t.status === colStatus);
                  return (
                    <div
                      key={colStatus}
                      className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          {colLabel}
                        </span>
                        <span className="font-mono text-xs text-slate-400">{colTasks.length}</span>
                      </div>
                      <div className="space-y-2">
                        {colTasks.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`text-xs font-medium ${
                                  t.status === 'done'
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {t.title}
                              </span>
                              <button
                                type="button"
                                aria-label="Delete task"
                                onClick={() =>
                                  setState((prev) => ({
                                    ...prev,
                                    tasks: prev.tasks.filter((x) => x.id !== t.id),
                                  }))
                                }
                                className="text-slate-400 hover:text-red-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[10px] font-bold uppercase ${
                                  t.priority === 'high'
                                    ? 'text-red-600 dark:text-red-400'
                                    : t.priority === 'medium'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-teal-700 dark:text-teal-400'
                                }`}
                              >
                                {t.priority}
                              </span>
                              <div className="flex items-center gap-1">
                                {colStatus === 'todo' && (
                                  <button
                                    type="button"
                                    onClick={() => moveTask(t.id, 'in-progress')}
                                    className="inline-flex items-center gap-0.5 rounded bg-teal-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-teal-600"
                                  >
                                    Start <ArrowRight className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                {colStatus === 'in-progress' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => moveTask(t.id, 'todo')}
                                      className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                    >
                                      Back
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => moveTask(t.id, 'done')}
                                      className="inline-flex items-center gap-0.5 rounded bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-slate-950 hover:bg-amber-400"
                                    >
                                      Complete <Check className="h-2.5 w-2.5" />
                                    </button>
                                  </>
                                )}
                                {colStatus === 'done' && (
                                  <button
                                    type="button"
                                    onClick={() => moveTask(t.id, 'todo')}
                                    className="rounded border border-slate-300 px-2 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                  >
                                    Reopen
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                        {colTasks.length === 0 && (
                          <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-400 dark:border-slate-800">
                            Empty
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── SECTION: CURRICULUM BOOKS & CONTINUOUS PDF READER ──────────────── */}
      {section === 'curriculum' && (
        <CurriculumReaderPanel
          launchTarget={launchTarget}
          onClearLaunchTarget={() => setLaunchTarget(null)}
          onLastOpenedChange={setLastReadSession}
        />
      )}
    </div>
  );
}
