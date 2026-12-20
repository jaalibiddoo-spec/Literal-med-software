import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Search,
  Terminal,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  DEV_BUILTIN_GUIDES,
  DEV_LANGUAGE_TRACKS,
  DEV_READING_LIBRARY,
  type DevReadingItem,
} from '../data/developerStudioData';
import { DeveloperToolsPanel } from './DeveloperToolsPanel';

type DevStudioSection = 'languages' | 'reading' | 'tools' | 'workspace';
type WorkspaceSubTab = 'sandbox' | 'snippets' | 'notes' | 'tasks';
type TaskStatus = 'todo' | 'in-progress' | 'done';

interface CustomTopic {
  id: string;
  trackId: string;
  text: string;
}

interface CustomReading {
  id: string;
  title: string;
  url: string;
  category: DevReadingItem['category'];
  notes: string;
  addedAt: string;
}

interface DevSnippet {
  id: string;
  title: string;
  language: string;
  tag: string;
  code: string;
  updatedAt: string;
}

interface DevNote {
  id: string;
  title: string;
  category: string;
  body: string;
  updatedAt: string;
}

interface DevTask {
  id: string;
  title: string;
  priority: 'high' | 'medium' | 'low';
  status: TaskStatus;
  createdAt: string;
}

interface DevStudioState {
  completedTopics: string[];
  customTopics: CustomTopic[];
  readItems: string[];
  bookmarkedItems: string[];
  customReadings: CustomReading[];
  snippets: DevSnippet[];
  notes: DevNote[];
  tasks: DevTask[];
  sandboxCode: string;
}

const STORAGE_KEY = 'qubee_fidel_dev_studio_state_v1';

const DEFAULT_SANDBOX = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
    .card { max-width: 520px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 20px; }
    h1 { margin: 0 0 8px; font-size: 20px; color: #fbbf24; }
    p { margin: 0 0 16px; color: #cbd5e1; font-size: 14px; line-height: 1.5; }
    button { background: #0f766e; color: white; border: none; border-radius: 8px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
    button:hover { background: #0d9488; }
    #out { margin-top: 14px; font-family: ui-monospace, monospace; font-size: 13px; color: #5eead4; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Live Full-Stack Sandbox</h1>
    <p>Edit HTML, CSS, or JavaScript on the left and press Run to test ideas instantly.</p>
    <button id="btn">Run Sample Logic</button>
    <div id="out"></div>
  </div>
  <script>
    const stack = ['TypeScript', 'React', 'PostgreSQL', 'Node.js'];
    let clicks = 0;
    document.getElementById('btn').addEventListener('click', () => {
      clicks++;
      document.getElementById('out').textContent =
        'Run #' + clicks + ' · Active stack: ' + stack.join(' -> ');
    });
  </script>
</body>
</html>`;

const INITIAL_STATE: DevStudioState = {
  completedTopics: [],
  customTopics: [],
  readItems: [],
  bookmarkedItems: [],
  customReadings: [],
  snippets: [
    {
      id: 'snip_fetch_timeout',
      title: 'Typed fetch() with AbortController timeout',
      language: 'TypeScript',
      tag: 'api',
      code: `async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {\n  const controller = new AbortController();\n  const timer = setTimeout(() => controller.abort(), timeoutMs);\n  try {\n    const res = await fetch(url, { signal: controller.signal });\n    if (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n    return (await res.json()) as T;\n  } finally {\n    clearTimeout(timer);\n  }\n}`,
      updatedAt: new Date().toISOString(),
    },
  ],
  notes: [
    {
      id: 'note_welcome',
      title: 'Full-Stack Architecture Study Plan',
      category: 'Architecture',
      body: `## Weekly Focus\n- Practice TypeScript generics & React state patterns\n- Review SQL indexing and EXPLAIN ANALYZE\n- Build one small REST API endpoint end-to-end with tests`,
      updatedAt: new Date().toISOString(),
    },
  ],
  tasks: [
    {
      id: 'task_1',
      title: 'Finish TypeScript discriminated unions & generics',
      priority: 'high',
      status: 'in-progress',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'task_2',
      title: 'Read OWASP Top 10 security checklist',
      priority: 'medium',
      status: 'todo',
      createdAt: new Date().toISOString(),
    },
  ],
  sandboxCode: DEFAULT_SANDBOX,
};

function sanitizeDevStudioState(
  parsed: Partial<DevStudioState>,
  useDefaultsWhenMissing: boolean
): DevStudioState {
  const stringArr = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const rawCustomReadings = Array.isArray(parsed.customReadings)
    ? parsed.customReadings.filter(
        (c): c is CustomReading =>
          Boolean(c) &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          typeof c.title === 'string' &&
          typeof c.url === 'string' &&
          isValidHttpUrl(c.url)
      )
    : [];
  const rawCustomTopics = Array.isArray(parsed.customTopics)
    ? parsed.customTopics.filter(
        (c): c is CustomTopic =>
          Boolean(c) &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          typeof c.trackId === 'string' &&
          typeof c.text === 'string'
      )
    : [];
  return {
    completedTopics: stringArr(parsed.completedTopics),
    customTopics: rawCustomTopics,
    readItems: stringArr(parsed.readItems),
    bookmarkedItems: stringArr(parsed.bookmarkedItems),
    customReadings: rawCustomReadings,
    snippets: Array.isArray(parsed.snippets)
      ? parsed.snippets.filter(
          (s): s is DevSnippet =>
            Boolean(s) && typeof s === 'object' && typeof s.id === 'string' && typeof s.code === 'string'
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.snippets
        : [],
    notes: Array.isArray(parsed.notes)
      ? parsed.notes.filter(
          (n): n is DevNote =>
            Boolean(n) && typeof n === 'object' && typeof n.id === 'string' && typeof n.title === 'string'
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.notes
        : [],
    tasks: Array.isArray(parsed.tasks)
      ? parsed.tasks.filter(
          (t): t is DevTask =>
            Boolean(t) &&
            typeof t === 'object' &&
            typeof t.id === 'string' &&
            typeof t.title === 'string' &&
            (t.status === 'todo' || t.status === 'in-progress' || t.status === 'done')
        )
      : useDefaultsWhenMissing
        ? INITIAL_STATE.tasks
        : [],
    sandboxCode: typeof parsed.sandboxCode === 'string' ? parsed.sandboxCode : DEFAULT_SANDBOX,
  };
}

function loadDevStudioState(): DevStudioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<DevStudioState>;
    return sanitizeDevStudioState(parsed, true);
  } catch {
    return INITIAL_STATE;
  }
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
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

function InlineCopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          // ignore
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {copied ? <Check className="h-3 w-3 text-teal-600" /> : <Copy className="h-3 w-3" />}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

export function DeveloperStudioView() {
  const [state, setState] = useState<DevStudioState>(loadDevStudioState);
  const [section, setSection] = useState<DevStudioSection>('languages');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceSubTab>('sandbox');

  // Language roadmaps UI state
  const [selectedTrackId, setSelectedTrackId] = useState<string>(DEV_LANGUAGE_TRACKS[0].id);
  const [trackCategoryFilter, setTrackCategoryFilter] = useState<string>('All');
  const [newTopicText, setNewTopicText] = useState('');

  // Reading material UI state
  const [readingQuery, setReadingQuery] = useState('');
  const [readingCategory, setReadingCategory] = useState<string>('All');
  const [showBookmarkedOnly, setShowBookmarkedOnly] = useState(false);
  const [activeGuideId, setActiveGuideId] = useState<string>(DEV_BUILTIN_GUIDES[0].id);
  const [customReadTitle, setCustomReadTitle] = useState('');
  const [customReadUrl, setCustomReadUrl] = useState('');
  const [customReadCat, setCustomReadCat] = useState<DevReadingItem['category']>('Backend');
  const [customReadNotes, setCustomReadNotes] = useState('');
  const [readingError, setReadingError] = useState<string | null>(null);

  // Workspace: Sandbox
  const [previewSrcDoc, setPreviewSrcDoc] = useState(state.sandboxCode);
  const [previewRunKey, setPreviewRunKey] = useState(0);

  // Workspace: Snippets
  const [snippetQuery, setSnippetQuery] = useState('');
  const [snipTitle, setSnipTitle] = useState('');
  const [snipLang, setSnipLang] = useState('TypeScript');
  const [snipTag, setSnipTag] = useState('');
  const [snipCode, setSnipCode] = useState('');

  // Workspace: Notes
  const [activeNoteId, setActiveNoteId] = useState<string | null>(state.notes[0]?.id ?? null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState('Architecture');
  const [noteBody, setNoteBody] = useState('');

  // Workspace: Tasks
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<DevTask['priority']>('medium');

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

  const validTopicKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const track of DEV_LANGUAGE_TRACKS) {
      track.topics.forEach((_, idx) => keys.add(`${track.id}:${idx}`));
    }
    for (const ct of state.customTopics) {
      keys.add(`custom:${ct.id}`);
    }
    return keys;
  }, [state.customTopics]);

  const totalTopicCount = validTopicKeys.size;
  const doneTopicCount = useMemo(
    () => state.completedTopics.filter((k) => validTopicKeys.has(k)).length,
    [state.completedTopics, validTopicKeys]
  );
  const overallProgressPct = totalTopicCount
    ? Math.round((doneTopicCount / totalTopicCount) * 100)
    : 0;

  const filteredTracks = useMemo(() => {
    if (trackCategoryFilter === 'All') return DEV_LANGUAGE_TRACKS;
    return DEV_LANGUAGE_TRACKS.filter((t) => t.category === trackCategoryFilter);
  }, [trackCategoryFilter]);

  const activeTrack = useMemo(
    () =>
      filteredTracks.find((t) => t.id === selectedTrackId) ??
      filteredTracks[0] ??
      DEV_LANGUAGE_TRACKS[0],
    [filteredTracks, selectedTrackId]
  );

  const activeTrackCustomTopics = useMemo(
    () => state.customTopics.filter((ct) => ct.trackId === activeTrack.id),
    [state.customTopics, activeTrack.id]
  );

  const toggleTopic = (key: string) => {
    setState((prev) => ({
      ...prev,
      completedTopics: prev.completedTopics.includes(key)
        ? prev.completedTopics.filter((k) => k !== key)
        : [...prev.completedTopics, key],
    }));
  };

  const addCustomTopic = () => {
    const clean = newTopicText.trim();
    if (!clean) return;
    const item: CustomTopic = {
      id: `ct_${Date.now().toString(36)}`,
      trackId: activeTrack.id,
      text: clean,
    };
    setState((prev) => ({ ...prev, customTopics: [...prev.customTopics, item] }));
    setNewTopicText('');
  };

  const deleteCustomTopic = (id: string) => {
    const topicKey = `custom:${id}`;
    setState((prev) => ({
      ...prev,
      customTopics: prev.customTopics.filter((ct) => ct.id !== id),
      completedTopics: prev.completedTopics.filter((k) => k !== topicKey),
    }));
  };

  const allReadingItems = useMemo(() => {
    const customMapped: Array<DevReadingItem & { isCustom?: boolean; notes?: string }> =
      state.customReadings.map((c) => ({
        id: c.id,
        title: c.title,
        source: 'Custom Link',
        url: c.url,
        category: c.category,
        format: 'Guide',
        summary: c.notes || 'Personal saved reference link.',
        estimatedRead: 'Saved',
        isCustom: true,
        notes: c.notes,
      }));
    return [...customMapped, ...DEV_READING_LIBRARY];
  }, [state.customReadings]);

  const completedReadingCount = useMemo(() => {
    const validIds = new Set(allReadingItems.map((i) => i.id));
    return state.readItems.filter((id) => validIds.has(id)).length;
  }, [allReadingItems, state.readItems]);

  const filteredReadings = useMemo(() => {
    const q = readingQuery.trim().toLowerCase();
    return allReadingItems.filter((item) => {
      if (readingCategory !== 'All' && item.category !== readingCategory) return false;
      if (showBookmarkedOnly && !state.bookmarkedItems.includes(item.id)) return false;
      if (
        q &&
        !`${item.title} ${item.source} ${item.summary} ${item.category}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allReadingItems, readingCategory, readingQuery, showBookmarkedOnly, state.bookmarkedItems]);

  const activeGuide =
    DEV_BUILTIN_GUIDES.find((g) => g.id === activeGuideId) ?? DEV_BUILTIN_GUIDES[0];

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
    const entry: CustomReading = {
      id: `read_${Date.now().toString(36)}`,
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

  const handleAddSnippet = () => {
    if (!snipTitle.trim() || !snipCode.trim()) return;
    const item: DevSnippet = {
      id: `snip_${Date.now().toString(36)}`,
      title: snipTitle.trim(),
      language: snipLang.trim() || 'Code',
      tag: snipTag.trim() || 'general',
      code: snipCode,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, snippets: [item, ...prev.snippets] }));
    setSnipTitle('');
    setSnipTag('');
    setSnipCode('');
  };

  const filteredSnippets = useMemo(() => {
    const q = snippetQuery.trim().toLowerCase();
    if (!q) return state.snippets;
    return state.snippets.filter((s) =>
      `${s.title} ${s.language} ${s.tag} ${s.code}`.toLowerCase().includes(q)
    );
  }, [snippetQuery, state.snippets]);

  const handleCreateNote = () => {
    const title = noteTitle.trim();
    if (!title) return;
    const note: DevNote = {
      id: `note_${Date.now().toString(36)}`,
      title,
      category: noteCategory,
      body: noteBody,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setActiveNoteId(note.id);
    setNoteTitle('');
    setNoteBody('');
  };

  const activeNote = state.notes.find((n) => n.id === activeNoteId) ?? state.notes[0] ?? null;

  const handleAddTask = () => {
    const title = taskTitle.trim();
    if (!title) return;
    const task: DevTask = {
      id: `task_${Date.now().toString(36)}`,
      title,
      priority: taskPriority,
      status: 'todo',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
    setTaskTitle('');
  };

  const moveTask = (id: string, nextStatus: TaskStatus) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)),
    }));
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setBackupNotice({
          type: 'error',
          text: 'Could not read backup file. Expected a JSON object export.',
        });
        return;
      }
      const next = sanitizeDevStudioState(parsed as Partial<DevStudioState>, false);
      setState(next);
      setPreviewSrcDoc(next.sandboxCode);
      setPreviewRunKey((k) => k + 1);
      setActiveNoteId(next.notes[0]?.id ?? null);
      setBackupNotice({
        type: 'success',
        text: 'Developer Studio workspace restored cleanly.',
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
              <Terminal className="h-3.5 w-3.5" />
              <span>Full-Stack Developer Studio</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Tools, Learning Roadmaps, Reading Library &amp; Workspace
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Master full-stack languages with tracked roadmaps, browse curated docs and offline
              guides, run local developer utilities, and build inside your personal sandbox, snippet
              vault, notes, and task board.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerDownload(
                  JSON.stringify(state, null, 2),
                  `fullstack-dev-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  'application/json'
                );
                setBackupNotice({
                  type: 'success',
                  text: 'Exported Developer Studio backup (.json).',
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
              Curriculum Progress
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {overallProgressPct}%{' '}
              <span className="text-xs font-normal text-slate-400">
                ({doneTopicCount}/{totalTopicCount})
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Reading Completed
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
              Saved Snippets
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {state.snippets.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                · {state.notes.length} notes
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Sprint Tasks Done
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

      {/* Primary Studio Switcher */}
      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            ['languages', 'Languages & Roadmaps', Code2],
            ['reading', 'Reading & Guides', BookOpen],
            ['tools', 'Developer Tools', Wrench],
            ['workspace', 'Live Workspace', Layers],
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
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* ── SECTION 1: LANGUAGES & LEARNING ROADMAPS ─────────────────────────── */}
      {section === 'languages' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {['All', 'Frontend', 'Backend', 'Database', 'Systems', 'DevOps'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTrackCategoryFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  trackCategoryFilter === cat
                    ? 'bg-teal-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[290px_1fr]">
            <aside className="space-y-2">
              {filteredTracks.map((track) => {
                const customForTrack = state.customTopics.filter((c) => c.trackId === track.id);
                const keys = [
                  ...track.topics.map((_, i) => `${track.id}:${i}`),
                  ...customForTrack.map((c) => `custom:${c.id}`),
                ];
                const done = keys.filter((k) => state.completedTopics.includes(k)).length;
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
                        : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {track.name}
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {track.category} · {track.level}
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
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  <span>{activeTrack.category}</span>
                  <span>·</span>
                  <span>{activeTrack.level} Track</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {activeTrack.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">{activeTrack.tagline}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeTrack.usedFor.map((use) => (
                    <span
                      key={use}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {use}
                    </span>
                  ))}
                </div>
              </div>

              {/* Topic Checklist */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Core Topics &amp; Mastery Checklist
                </h3>
                <div className="space-y-1.5">
                  {activeTrack.topics.map((topic, idx) => {
                    const key = `${activeTrack.id}:${idx}`;
                    const checked = state.completedTopics.includes(key);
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
                          onChange={() => toggleTopic(key)}
                          className="mt-0.5 accent-teal-600"
                        />
                        <span>{topic}</span>
                      </label>
                    );
                  })}

                  {activeTrackCustomTopics.map((ct) => {
                    const key = `custom:${ct.id}`;
                    const checked = state.completedTopics.includes(key);
                    return (
                      <div
                        key={ct.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/20"
                      >
                        <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTopic(key)}
                            className="accent-teal-600"
                          />
                          <span className={checked ? 'line-through opacity-75' : ''}>
                            {ct.text}
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-label="Remove custom topic"
                          onClick={() => deleteCustomTopic(ct.id)}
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
                    value={newTopicText}
                    onChange={(e) => setNewTopicText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addCustomTopic();
                    }}
                    placeholder={`Add custom ${activeTrack.name} goal or topic...`}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={addCustomTopic}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>

              {/* Idiomatic Snippet */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Pattern Reference: {activeTrack.snippetTitle}
                  </h3>
                  <InlineCopyBtn text={activeTrack.snippetCode} />
                </div>
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300">
                  {activeTrack.snippetCode}
                </pre>
              </div>

              {/* Pitfalls & Projects */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-1.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    Common Pitfalls to Avoid
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {activeTrack.pitfalls.map((p) => (
                      <li key={p}>• {p}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-900/50 dark:bg-teal-950/20 space-y-1.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                    Practice Project Ideas
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {activeTrack.starterProjects.map((pr) => (
                      <li key={pr}>→ {pr}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── SECTION 2: READING MATERIAL & OFFLINE GUIDES ─────────────────────── */}
      {section === 'reading' && (
        <div className="space-y-6">
          {/* Built-in Offline Quick Guides */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Built-In Engineering Quick Guides (Read Offline)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-signal handbooks built straight into the studio for fast reference anytime.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {DEV_BUILTIN_GUIDES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGuideId(g.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeGuide.id === g.id
                      ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>
            <article className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-950/50">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  {activeGuide.category} · {activeGuide.readTime} read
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
                    {sec.bullets && (
                      <ul className="space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300 list-disc">
                        {sec.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    )}
                    {sec.code && (
                      <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-emerald-300">
                        {sec.code}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </article>
          </section>

          {/* Curated External Documentation Library + Custom Links */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Official Documentation &amp; Reading List ({filteredReadings.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track what you’ve read, bookmark essentials, and save your own links.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={readingQuery}
                    onChange={(e) => setReadingQuery(e.target.value)}
                    placeholder="Search docs..."
                    className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <select
                  aria-label="Filter reading category"
                  value={readingCategory}
                  onChange={(e) => setReadingCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {['All', 'Frontend', 'Backend', 'Databases', 'Architecture', 'Security', 'DevOps', 'Algorithms'].map(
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

            {/* Add custom reading link */}
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50 md:grid-cols-[1fr_1fr_140px_auto]">
              <input
                value={customReadTitle}
                onChange={(e) => setCustomReadTitle(e.target.value)}
                placeholder="Save article or doc title..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                value={customReadUrl}
                onChange={(e) => setCustomReadUrl(e.target.value)}
                placeholder="https://..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                aria-label="Custom reading category"
                value={customReadCat}
                onChange={(e) => setCustomReadCat(e.target.value as DevReadingItem['category'])}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {(['Frontend', 'Backend', 'Databases', 'Architecture', 'Security', 'DevOps', 'Algorithms'] as const).map(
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
                placeholder="Optional short note about why you saved this link..."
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
                        <span>Open Docs</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
              {filteredReadings.length === 0 && (
                <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  No reading items match your current filter or search.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ── SECTION 3: DEVELOPER TOOLS SUITE ─────────────────────────────────── */}
      {section === 'tools' && <DeveloperToolsPanel />}

      {/* ── SECTION 4: INTERACTIVE WORKSPACE ─────────────────────────────────── */}
      {section === 'workspace' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['sandbox', 'Live HTML/CSS/JS Sandbox', FileCode2],
                ['snippets', `Snippet Vault (${state.snippets.length})`, Code2],
                ['notes', `Engineering Notes (${state.notes.length})`, BookOpen],
                ['tasks', `Sprint Tasks (${state.tasks.length})`, CheckCircle2],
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

          {workspaceTab === 'sandbox' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Sandboxed Live HTML / CSS / JavaScript Playground
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Runs safely inside an isolated iframe and saves automatically in your browser.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewSrcDoc(state.sandboxCode);
                      setPreviewRunKey((k) => k + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Run Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setState((prev) => ({ ...prev, sandboxCode: DEFAULT_SANDBOX }));
                      setPreviewSrcDoc(DEFAULT_SANDBOX);
                      setPreviewRunKey((k) => k + 1);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(state.sandboxCode, 'sandbox.html', 'text/html;charset=utf-8')
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    .html
                  </button>
                </div>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <textarea
                  value={state.sandboxCode}
                  onChange={(e) =>
                    setState((prev) => ({ ...prev, sandboxCode: e.target.value }))
                  }
                  spellCheck={false}
                  rows={18}
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:border-amber-400 focus:outline-none dark:border-slate-700"
                />
                <iframe
                  key={previewRunKey}
                  title="Live HTML CSS JS preview"
                  sandbox="allow-scripts"
                  srcDoc={previewSrcDoc}
                  className="h-[380px] w-full rounded-xl border border-slate-300 bg-slate-950 dark:border-slate-700 lg:h-auto"
                />
              </div>
            </div>
          )}

          {workspaceTab === 'snippets' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Save New Code Snippet
                </h3>
                <div className="grid gap-2 sm:grid-cols-[1fr_140px_120px]">
                  <input
                    value={snipTitle}
                    onChange={(e) => setSnipTitle(e.target.value)}
                    placeholder="Snippet title..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    value={snipLang}
                    onChange={(e) => setSnipLang(e.target.value)}
                    placeholder="Language"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    value={snipTag}
                    onChange={(e) => setSnipTag(e.target.value)}
                    placeholder="Tag (api, sql)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <textarea
                  value={snipCode}
                  onChange={(e) => setSnipCode(e.target.value)}
                  rows={5}
                  spellCheck={false}
                  placeholder="Paste reusable code snippet..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-emerald-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={handleAddSnippet}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Snippet
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={snippetQuery}
                  onChange={(e) => setSnippetQuery(e.target.value)}
                  placeholder="Search snippets by title, language, tag, or code..."
                  className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                {filteredSnippets.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          {s.title}
                        </h4>
                        <div className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                          {s.language} · #{s.tag}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <InlineCopyBtn text={s.code} />
                        <button
                          type="button"
                          aria-label={`Delete ${s.title}`}
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              snippets: prev.snippets.filter((x) => x.id !== s.id),
                            }))
                          }
                          className="rounded p-1 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                      {s.code}
                    </pre>
                  </div>
                ))}
                {filteredSnippets.length === 0 && (
                  <div className="lg:col-span-2 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                    No snippets match your search.
                  </div>
                )}
              </div>
            </div>
          )}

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
                    placeholder="New note title..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    aria-label="Note category"
                    value={noteCategory}
                    onChange={(e) => setNoteCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {['Architecture', 'Frontend', 'Backend', 'Database', 'DevOps', 'Interview Prep'].map(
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
                      <div className="text-[10px] text-slate-500">{n.category}</div>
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
                          {activeNote.category}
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
                              `${slug || 'engineering-note'}.md`,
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
                      placeholder="Write architecture notes, commands, schemas, or study takeaways..."
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Create your first engineering note on the left.</p>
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
                  placeholder="Add a build task, bug fix, or learning goal..."
                  className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  aria-label="Task priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as DevTask['priority'])}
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
                    ['todo', 'To Do'],
                    ['in-progress', 'In Progress'],
                    ['done', 'Done'],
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
    </div>
  );
}
