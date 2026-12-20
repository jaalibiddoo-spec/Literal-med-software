import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Package,
  RefreshCw,
  Rocket,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
  AlertCircle,
  Boxes,
} from 'lucide-react';
import type { DocumentProject, GeneratedBook } from '../types/studio';
import { PWAInstallButton } from '../hooks/usePWAInstall';

type StudioSubTab = 'deploy' | 'explorer' | 'configs' | 'stack';
type ExportTarget = 'full' | 'pwa' | 'vscode' | 'render' | 'npm';

interface GitHubUser {
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
}

interface GitHubStatusResponse {
  configured: boolean;
  connected: boolean;
  user: GitHubUser | null;
  redirectUri: string;
}

interface GitHubRepoItem {
  name: string;
  fullName: string;
  htmlUrl: string;
  private: boolean;
  defaultBranch: string;
}

interface PushResult {
  ok: boolean;
  repoUrl: string;
  fullName: string;
  branch: string;
  filesPushed: number;
  commitSha?: string;
  commitUrl?: string;
  renderDeployUrl: string;
}

interface CodebaseFileEntry {
  path: string;
  size: number;
  binary: boolean;
  generated?: boolean;
  target?: 'render' | 'docker' | 'vscode' | 'github' | 'npm' | 'pwa';
  description?: string;
}

interface PackageSummary {
  name: string;
  version: string;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

interface CodebaseTreeResponse {
  ok: boolean;
  fileCount: number;
  templateCount: number;
  files: CodebaseFileEntry[];
  deployTemplates: CodebaseFileEntry[];
  packageSummary: PackageSummary | null;
}

interface PwaCheckState {
  checked: boolean;
  manifestOk: boolean;
  manifestName: string;
  iconCount: number;
  swRegistrations: number;
  online: boolean;
}

interface CodeDeployStudioViewProps {
  books?: GeneratedBook[];
  projects?: DocumentProject[];
  onSavedToLocalStore?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function categorizeFile(entry: CodebaseFileEntry): string {
  if (entry.generated) return 'Generated Deploy Configs';
  const p = entry.path;
  if (p.startsWith('server/')) return 'Server & APIs';
  if (p === 'server.ts') return 'Server & APIs';
  if (p.startsWith('src/components/')) return 'Components';
  if (p.startsWith('src/data/')) return 'Data';
  if (p.startsWith('src/hooks/')) return 'Hooks';
  if (p.startsWith('src/types/')) return 'Types';
  if (p.startsWith('src/utils/')) return 'Utils';
  if (p.startsWith('public/')) return 'Public & PWA';
  return 'Root & Build';
}

const FOLDER_ORDER = [
  'Generated Deploy Configs',
  'Root & Build',
  'Server & APIs',
  'Components',
  'Data',
  'Hooks',
  'Types',
  'Utils',
  'Public & PWA',
];

function downloadFromEndpoint(target: ExportTarget) {
  const link = document.createElement('a');
  link.href = `/api/codebase/export.zip?target=${encodeURIComponent(target)}`;
  link.download = `qubee-fidel-studio-${target}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function downloadSingleTextFile(filePath: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filePath.split('/').pop() || 'file.txt';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fileIcon(filePath: string) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return FileJson;
  if (lower.endsWith('.md') || lower.endsWith('.txt')) return FileText;
  return FileCode2;
}

export function CodeDeployStudioView({
  books = [],
  projects = [],
  onSavedToLocalStore,
}: CodeDeployStudioViewProps) {
  const [subTab, setSubTab] = useState<StudioSubTab>('deploy');

  // GitHub OAuth status & popup state
  const [ghStatus, setGhStatus] = useState<GitHubStatusResponse | null>(null);
  const [ghLoading, setGhLoading] = useState(true);
  const [ghConnecting, setGhConnecting] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghRepos, setGhRepos] = useState<GitHubRepoItem[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // GitHub push form state
  const [repoName, setRepoName] = useState('qubee-fidel-studio');
  const [isPrivate, setIsPrivate] = useState(true);
  const [commitMessage, setCommitMessage] = useState(
    'Deploy Qubee & Fidel Studio with Render, Docker, PWA & VS Code configs'
  );
  const [pushing, setPushing] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushResult, setPushResult] = useState<PushResult | null>(null);

  // Codebase tree & active file state
  const [tree, setTree] = useState<CodebaseTreeResponse | null>(null);
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(['Generated Deploy Configs', 'Root & Build', 'Server & APIs'])
  );
  const [selectedPath, setSelectedPath] = useState<string>('package.json');
  const [fileContent, setFileContent] = useState<string>('');
  const [fileIsBinary, setFileIsBinary] = useState<boolean>(false);
  const [fileDescription, setFileDescription] = useState<string>('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Config viewer tab state
  const [selectedConfigPath, setSelectedConfigPath] = useState<string>('render.yaml');
  const [configContent, setConfigContent] = useState<string>('');
  const [configError, setConfigError] = useState<string | null>(null);
  const [configLoading, setConfigLoading] = useState(false);

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live PWA readiness check
  const [pwaCheck, setPwaCheck] = useState<PwaCheckState>({
    checked: false,
    manifestOk: false,
    manifestName: '',
    iconCount: 0,
    swRegistrations: 0,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  });

  const handleCopy = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }, []);

  const fetchGitHubStatus = useCallback(async () => {
    setGhLoading(true);
    try {
      const resp = await fetch('/api/auth/github/status', { credentials: 'include' });
      const data = (await resp.json()) as GitHubStatusResponse;
      setGhStatus(data);
      return data;
    } catch {
      setGhError('Could not check GitHub sign-in status.');
      return null;
    } finally {
      setGhLoading(false);
    }
  }, []);

  const fetchGitHubRepos = useCallback(async () => {
    setReposLoading(true);
    try {
      const resp = await fetch('/api/deploy/github/repos', { credentials: 'include' });
      if (!resp.ok) return;
      const data = (await resp.json()) as { ok: boolean; repos?: GitHubRepoItem[] };
      if (data.ok && Array.isArray(data.repos)) {
        setGhRepos(data.repos);
      }
    } catch {
      // non-blocking
    } finally {
      setReposLoading(false);
    }
  }, []);

  const fetchTree = useCallback(async () => {
    setTreeLoading(true);
    setTreeError(null);
    try {
      const resp = await fetch('/api/codebase/tree');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as CodebaseTreeResponse;
      setTree(data);
    } catch (err) {
      setTreeError(err instanceof Error ? err.message : 'Failed to load codebase structure.');
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const loadFile = useCallback(async (filePath: string) => {
    setSelectedPath(filePath);
    setFileLoading(true);
    setFileError(null);
    try {
      const resp = await fetch(`/api/codebase/file?path=${encodeURIComponent(filePath)}`);
      const data = (await resp.json()) as {
        ok: boolean;
        content?: string;
        description?: string;
        binary?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `Could not open ${filePath}`);
      }
      setFileContent(data.content ?? '');
      setFileIsBinary(Boolean(data.binary));
      setFileDescription(data.description ?? '');
    } catch (err) {
      setFileContent('');
      setFileIsBinary(false);
      setFileDescription('');
      setFileError(err instanceof Error ? err.message : 'Could not load file.');
    } finally {
      setFileLoading(false);
    }
  }, []);

  const loadConfigFile = useCallback(async (configPath: string) => {
    setSelectedConfigPath(configPath);
    setConfigLoading(true);
    setConfigError(null);
    try {
      const resp = await fetch(`/api/codebase/file?path=${encodeURIComponent(configPath)}`);
      const data = (await resp.json()) as { ok: boolean; content?: string; error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Failed to load config template.');
      }
      setConfigContent(data.content ?? '');
    } catch (err) {
      setConfigContent('');
      setConfigError(err instanceof Error ? err.message : 'Failed to load config template.');
    } finally {
      setConfigLoading(false);
    }
  }, []);

  const runPwaCheck = useCallback(async () => {
    let manifestOk = false;
    let manifestName = '';
    let iconCount = 0;
    let swRegistrations = 0;

    try {
      const resp = await fetch('/manifest.webmanifest');
      if (resp.ok) {
        const json = (await resp.json()) as {
          name?: string;
          short_name?: string;
          icons?: unknown[];
        };
        manifestOk = true;
        manifestName = json.name || json.short_name || 'App Manifest';
        iconCount = Array.isArray(json.icons) ? json.icons.length : 0;
      }
    } catch {
      manifestOk = false;
    }

    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        swRegistrations = regs.length;
      }
    } catch {
      swRegistrations = 0;
    }

    setPwaCheck({
      checked: true,
      manifestOk,
      manifestName,
      iconCount,
      swRegistrations,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });
  }, []);

  useEffect(() => {
    void fetchGitHubStatus().then((status) => {
      if (status?.connected) {
        void fetchGitHubRepos();
      }
    });
    void fetchTree();
    void loadFile('package.json');
    void loadConfigFile('render.yaml');
    void runPwaCheck();
  }, [fetchGitHubStatus, fetchGitHubRepos, fetchTree, loadFile, loadConfigFile, runPwaCheck]);

  // Listen strictly for OAuth popup postMessage from our own origin & popup window
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data?.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(null);
        void fetchGitHubStatus().then((status) => {
          if (status?.connected) void fetchGitHubRepos();
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(data.error || 'GitHub sign-in did not complete.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, [fetchGitHubStatus, fetchGitHubRepos]);

  const handleConnectGitHub = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      const resp = await fetch('/api/auth/github/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setGhConnecting(false);
        setGhError(data.error || 'GitHub OAuth is not configured yet.');
        return;
      }
      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setGhConnecting(false);
        setGhError('Popup was blocked by the browser. Allow popups for this site and try again.');
        return;
      }
      popupRef.current = popup;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          setGhConnecting(false);
          void fetchGitHubStatus().then((status) => {
            if (status?.connected) void fetchGitHubRepos();
          });
        }
      }, 600);
    } catch {
      setGhConnecting(false);
      setGhError('Could not start GitHub sign-in flow.');
    }
  };

  const handleDisconnectGitHub = async () => {
    setGhError(null);
    try {
      await fetch('/api/auth/github/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setGhRepos([]);
      setPushResult(null);
      await fetchGitHubStatus();
    } catch {
      setGhError('Could not disconnect GitHub right now.');
    }
  };

  const handlePushToGitHub = async () => {
    const cleanName = repoName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
    if (!cleanName) {
      setPushError('Enter a valid repository name (letters, numbers, hyphens, dots, or underscores).');
      return;
    }
    setPushing(true);
    setPushError(null);
    setPushResult(null);
    try {
      const resp = await fetch('/api/deploy/github/push', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoName: cleanName,
          isPrivate,
          commitMessage: commitMessage.trim(),
        }),
      });
      const data = (await resp.json()) as PushResult & { error?: string };
      if (resp.status === 401) {
        void fetchGitHubStatus();
        setGhRepos([]);
      }
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `Push failed (HTTP ${resp.status}).`);
      }
      setPushResult(data);
      void fetchGitHubRepos();
    } catch (err) {
      setPushError(err instanceof Error ? err.message : 'GitHub push failed.');
    } finally {
      setPushing(false);
    }
  };

  const groupedFiles = useMemo(() => {
    if (!tree) return [];
    const all: CodebaseFileEntry[] = [...tree.deployTemplates, ...tree.files];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q ? all.filter((f) => f.path.toLowerCase().includes(q)) : all;

    const map = new Map<string, CodebaseFileEntry[]>();
    for (const f of filtered) {
      const group = categorizeFile(f);
      const list = map.get(group) ?? [];
      list.push(f);
      map.set(group, list);
    }

    return FOLDER_ORDER.filter((name) => map.has(name)).map((name) => ({
      name,
      items: map.get(name)!,
    }));
  }, [tree, searchQuery]);

  const toggleFolder = (name: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const activeCallbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback`
      : ghStatus?.redirectUri || '/auth/callback';

  const deployTargets: Array<{
    id: string;
    title: string;
    badge: string;
    description: string;
    zipTarget: ExportTarget;
    zipLabel: string;
    externalUrl?: string;
    externalLabel?: string;
    icon: typeof Rocket;
    accent: string;
    showPwaInstall?: boolean;
  }> = [
    {
      id: 'render',
      title: 'Render Cloud Web Service',
      badge: 'render.yaml Ready',
      description:
        'One-click Render Blueprint with buildCommand, startCommand, health check (/api/health), and environment variable slots.',
      zipTarget: 'render',
      zipLabel: 'Download Render Bundle (.zip)',
      externalUrl: pushResult?.renderDeployUrl || 'https://dashboard.render.com',
      externalLabel: pushResult ? 'Deploy Pushed Repo on Render' : 'Open Render Dashboard',
      icon: Server,
      accent: 'text-teal-700 bg-teal-50 dark:bg-teal-950/60 dark:text-teal-300',
    },
    {
      id: 'github',
      title: 'GitHub + Actions CI',
      badge: 'OAuth Push + CI',
      description:
        'Includes .github/workflows/ci.yml running npm run lint and npm run build automatically on every push to main.',
      zipTarget: 'full',
      zipLabel: 'Download Full Repo (.zip)',
      externalUrl: pushResult?.repoUrl || ghStatus?.user?.profileUrl || 'https://github.com',
      externalLabel: pushResult ? 'Open Pushed Repo' : 'Open GitHub',
      icon: GitBranch,
      accent: 'text-slate-800 bg-slate-100 dark:bg-slate-800 dark:text-slate-200',
    },
    {
      id: 'vscode',
      title: 'VS Code Workspace',
      badge: 'F5 Debug Ready',
      description:
        'Pre-configured .vscode/settings.json, extensions.json, launch.json (F5 runs tsx server.ts), and tasks.json.',
      zipTarget: 'vscode',
      zipLabel: 'Download VS Code Project (.zip)',
      icon: Code2,
      accent: 'text-sky-700 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300',
    },
    {
      id: 'pwa',
      title: 'Progressive Web App (PWA)',
      badge: pwaCheck.manifestOk ? 'Manifest Active' : 'VitePWA Configured',
      description:
        'Installable on Android, iOS, and desktop via vite-plugin-pwa with offline Workbox caching and 192/512/maskable icons.',
      zipTarget: 'pwa',
      zipLabel: 'Download PWA Kit (.zip)',
      icon: Smartphone,
      accent: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300',
      showPwaInstall: true,
    },
    {
      id: 'npm',
      title: 'npm, React 19 & Vite',
      badge: tree?.packageSummary ? `v${tree.packageSummary.version}` : 'ESM + TS',
      description:
        'Complete TypeScript + React + Express bundle ready for npm install, npm run dev, npm run lint, and npm run build.',
      zipTarget: 'npm',
      zipLabel: 'Download npm / React (.zip)',
      externalUrl: 'https://www.npmjs.com',
      externalLabel: 'Open npm',
      icon: Package,
      accent: 'text-amber-700 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      id: 'docker',
      title: 'Docker Container',
      badge: 'Multi-Stage Node 22',
      description:
        'Hardened multi-stage Dockerfile running as a non-root user with .dockerignore excluding .env, keys, and build artifacts.',
      zipTarget: 'full',
      zipLabel: 'Download Docker Bundle (.zip)',
      externalUrl: 'https://hub.docker.com',
      externalLabel: 'Open Docker Hub',
      icon: Boxes,
      accent: 'text-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
  ];

  const totalConfigCount = tree?.templateCount ?? 0;
  const totalFileCount = tree?.fileCount ?? 0;
  const depCount = tree?.packageSummary ? Object.keys(tree.packageSummary.dependencies).length : 0;
  const devDepCount = tree?.packageSummary
    ? Object.keys(tree.packageSummary.devDependencies).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 p-6 text-white shadow-sm dark:border-slate-800 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-500/15 px-3 py-1 text-xs font-medium text-teal-200">
              <Rocket className="h-3.5 w-3.5" />
              <span>Code &amp; Deploy Studio · Live Source &amp; One-Tap Delivery</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Structured App Codebase &amp; One-Tap Deployment
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Browse the live sanitized source code behind this app, download ready-to-run bundles for
              VS Code, PWA, npm/React, Render, and Docker, or sign in with GitHub directly to push and
              launch on Render in one tap.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => downloadFromEndpoint('full')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-500"
            >
              <Archive className="h-4 w-4" />
              <span>Download Full App (.zip)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('explorer');
                if (!fileContent) void loadFile('package.json');
              }}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Code2 className="h-4 w-4" />
              <span>Browse Source Code</span>
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">
          <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-slate-400">Source Files</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums">
              {treeLoading ? '—' : totalFileCount}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-slate-400">Deploy Configs</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums">
              {treeLoading ? '—' : totalConfigCount}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-slate-400">GitHub Status</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
              {ghLoading ? (
                <span className="text-slate-300">Checking...</span>
              ) : ghStatus?.connected ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span className="truncate text-emerald-300">@{ghStatus.user?.login}</span>
                </>
              ) : ghStatus?.configured ? (
                <span className="text-amber-300">Ready to sign in</span>
              ) : (
                <span className="text-slate-300">OAuth setup needed</span>
              )}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-slate-400">Packages</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums">
              {treeLoading ? '—' : `${depCount + devDepCount}`}
            </div>
          </div>
        </div>
      </section>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Code and Deploy Studio sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
      >
        {(
          [
            { id: 'deploy', label: 'One-Tap Deploy Hub', icon: Rocket },
            { id: 'explorer', label: 'Structured Code Explorer', icon: FolderOpen },
            { id: 'configs', label: 'Ready-to-Deploy Configs', icon: Layers },
            { id: 'stack', label: 'npm, React & PWA Inspector', icon: Terminal },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── TAB 1: ONE-TAP DEPLOY HUB ──────────────────────────────────────── */}
      {subTab === 'deploy' && (
        <div className="space-y-6">
          {/* GitHub Sign-In & One-Tap Push Panel */}
          <div className="grid gap-6 lg:grid-cols-5">
            {/* GitHub Account Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-800">
                      <GitBranch className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        GitHub Account Sign-In
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        OAuth 2.0 popup · No tokens pasted
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Refresh GitHub status"
                    onClick={() => void fetchGitHubStatus()}
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${ghLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {ghError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{ghError}</span>
                  </div>
                )}

                {ghStatus?.connected && ghStatus.user ? (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-3">
                      {ghStatus.user.avatarUrl ? (
                        <img
                          src={ghStatus.user.avatarUrl}
                          alt={ghStatus.user.login}
                          className="h-10 w-10 rounded-full border border-emerald-300 object-cover dark:border-emerald-700"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                          {ghStatus.user.login.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {ghStatus.user.name}
                        </div>
                        <a
                          href={ghStatus.user.profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                        >
                          <span>@{ghStatus.user.login}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>Connected securely via HttpOnly server session.</span>
                    </div>
                  </div>
                ) : !ghLoading && ghStatus && !ghStatus.configured ? (
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                    <div className="font-semibold">One-time OAuth setup required</div>
                    <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                      Create a GitHub OAuth App, set the callback URL below, then add{' '}
                      <code className="rounded bg-amber-200/60 px-1 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
                        GITHUB_CLIENT_ID
                      </code>{' '}
                      and{' '}
                      <code className="rounded bg-amber-200/60 px-1 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
                        GITHUB_CLIENT_SECRET
                      </code>{' '}
                      in <strong>Settings &gt; Secrets</strong>.
                    </p>
                    <div className="flex items-center gap-1.5 rounded-lg border border-amber-300/70 bg-white px-2.5 py-1.5 dark:border-amber-800 dark:bg-slate-900">
                      <code className="flex-1 truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                        {activeCallbackUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy('callback', activeCallbackUrl)}
                        className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950/50"
                      >
                        {copiedKey === 'callback' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === 'callback' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Sign in with your GitHub account to push the entire sanitized source tree plus
                    Render, Docker, PWA, and VS Code configs in one click.
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-col gap-2">
                {ghStatus?.connected ? (
                  <button
                    type="button"
                    onClick={() => void handleDisconnectGitHub()}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Disconnect GitHub</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={ghConnecting || ghLoading || (ghStatus !== null && !ghStatus.configured)}
                    onClick={() => void handleConnectGitHub()}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {ghConnecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <GitBranch className="h-4 w-4" />
                    )}
                    <span>{ghConnecting ? 'Waiting for GitHub...' : 'Connect GitHub Account'}</span>
                  </button>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Secrets (<code className="font-mono">.env</code>, keys, lockfiles) are always
                  excluded automatically from exports and pushes.
                </p>
              </div>
            </div>

            {/* One-Tap Push to GitHub + Render Unlock */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    One-Tap Push to GitHub &amp; Launch on Render
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Creates the repository if missing, commits all source + deploy configs, and
                    unlocks one-click Render deployment.
                  </p>
                </div>
                {ghStatus?.connected && (
                  <button
                    type="button"
                    onClick={() => void fetchGitHubRepos()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3 w-3 ${reposLoading ? 'animate-spin' : ''}`} />
                    <span>Load Repos</span>
                  </button>
                )}
              </div>

              <div className="mt-4 space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="deploy-repo-name"
                      className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Repository Name
                    </label>
                    <input
                      id="deploy-repo-name"
                      type="text"
                      value={repoName}
                      onChange={(e) => setRepoName(e.target.value)}
                      placeholder="qubee-fidel-studio"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Visibility
                    </span>
                    <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
                      <button
                        type="button"
                        onClick={() => setIsPrivate(true)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          isPrivate
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        <span>Private</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPrivate(false)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          !isPrivate
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        <span>Public</span>
                      </button>
                    </div>
                  </div>
                </div>

                {ghRepos.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Or update an existing repository:
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                      {ghRepos.slice(0, 10).map((r) => (
                        <button
                          key={r.fullName}
                          type="button"
                          onClick={() => {
                            setRepoName(r.name);
                            setIsPrivate(r.private);
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                            repoName === r.name
                              ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {r.private ? <Lock className="h-2.5 w-2.5" /> : <Globe className="h-2.5 w-2.5" />}
                          <span>{r.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="deploy-commit-msg"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Commit Message
                  </label>
                  <input
                    id="deploy-commit-msg"
                    type="text"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {pushError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{pushError}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!ghStatus?.connected || pushing}
                    onClick={() => void handlePushToGitHub()}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pushing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Rocket className="h-4 w-4" />
                    )}
                    <span>
                      {pushing
                        ? 'Pushing Files to GitHub...'
                        : ghStatus?.connected
                          ? 'Push Complete App to GitHub'
                          : 'Sign in with GitHub First'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFromEndpoint('full')}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Download className="h-4 w-4" />
                    <span>Export ZIP</span>
                  </button>
                </div>

                {pushResult && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          Pushed {pushResult.filesPushed} files to {pushResult.fullName} (
                          {pushResult.branch})
                        </span>
                      </div>
                      {pushResult.commitSha && (
                        <a
                          href={pushResult.commitUrl || pushResult.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                        >
                          <GitCommitHorizontal className="h-3.5 w-3.5" />
                          <span>{pushResult.commitSha.slice(0, 7)}</span>
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={pushResult.renderDeployUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        <Cloud className="h-4 w-4" />
                        <span>One-Tap Deploy to Render</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={pushResult.repoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                      >
                        <GitBranch className="h-4 w-4" />
                        <span>Open GitHub Repository</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Target Deploy Cards */}
          <div>
            <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
              Deployment Targets &amp; Downloadable Bundles
            </h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {deployTargets.map((target) => {
                const Icon = target.icon;
                return (
                  <div
                    key={target.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-800"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${target.accent}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {target.badge}
                        </span>
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {target.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {target.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => downloadFromEndpoint(target.zipTarget)}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{target.zipLabel}</span>
                      </button>
                      {target.showPwaInstall && (
                        <div className="[&>button]:w-full [&>button]:justify-center">
                          <PWAInstallButton
                            variant="compact"
                            books={books}
                            projects={projects}
                            onSavedToLocalStore={onSavedToLocalStore}
                          />
                        </div>
                      )}
                      {target.externalUrl && target.externalLabel && (
                        <a
                          href={target.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <span>{target.externalLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: STRUCTURED CODE EXPLORER ──────────────────────────────── */}
      {subTab === 'explorer' && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* File Tree Sidebar */}
          <div className="flex max-h-[680px] flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
            <div className="border-b border-slate-200 p-3 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter files..."
                  aria-label="Filter source files"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {totalFileCount} source · {totalConfigCount} deploy configs
                </span>
                <button
                  type="button"
                  onClick={() => void fetchTree()}
                  className="inline-flex items-center gap-1 hover:text-teal-700 dark:hover:text-teal-400"
                >
                  <RefreshCw className={`h-3 w-3 ${treeLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {treeLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading codebase tree...</span>
                </div>
              ) : treeError ? (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {treeError}
                </div>
              ) : groupedFiles.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">No files match filter.</div>
              ) : (
                <div className="space-y-1">
                  {groupedFiles.map((group) => {
                    const isOpen = searchQuery.trim().length > 0 || expandedFolders.has(group.name);
                    return (
                      <div key={group.name}>
                        <button
                          type="button"
                          onClick={() => toggleFolder(group.name)}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <span className="inline-flex items-center gap-1.5 truncate">
                            {isOpen ? (
                              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                            <span className="truncate">{group.name}</span>
                          </span>
                          <span className="text-[10px] font-normal text-slate-400">
                            {group.items.length}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="ml-3 space-y-0.5 border-l border-slate-200 pl-2 dark:border-slate-800">
                            {group.items.map((item) => {
                              const Icon = fileIcon(item.path);
                              const active = selectedPath === item.path;
                              return (
                                <button
                                  key={item.path}
                                  type="button"
                                  onClick={() => void loadFile(item.path)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] transition-colors ${
                                    active
                                      ? 'bg-teal-50 font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-200'
                                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/70'
                                  }`}
                                >
                                  <span className="inline-flex min-w-0 items-center gap-1.5">
                                    <Icon className="h-3 w-3 shrink-0 opacity-70" />
                                    <span className="truncate">{item.path}</span>
                                  </span>
                                  <span className="shrink-0 font-mono text-[10px] opacity-60">
                                    {formatBytes(item.size)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Code Viewer Pane */}
          <div className="flex max-h-[680px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-semibold text-teal-300">
                  {selectedPath}
                </div>
                {fileDescription && (
                  <div className="truncate text-[11px] text-slate-400">{fileDescription}</div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!fileContent || fileIsBinary || fileLoading}
                  onClick={() => void handleCopy('code-file', fileContent)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  {copiedKey === 'code-file' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedKey === 'code-file' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  disabled={!fileContent || fileIsBinary || fileLoading}
                  onClick={() => downloadSingleTextFile(selectedPath, fileContent)}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-500 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{fileIsBinary ? 'In ZIP Bundle' : 'Download'}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4">
              {fileLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Reading {selectedPath}...</span>
                </div>
              ) : fileError ? (
                <div className="rounded-lg border border-red-900/60 bg-red-950/40 p-3 text-xs text-red-300">
                  {fileError}
                </div>
              ) : (
                <pre className="whitespace-pre font-mono text-[11.5px] leading-relaxed text-slate-200">
                  {fileContent}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: READY-TO-DEPLOY CONFIGS ────────────────────────────────── */}
      {subTab === 'configs' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {(tree?.deployTemplates ?? []).map((tpl) => {
              const active = selectedConfigPath === tpl.path;
              return (
                <button
                  key={tpl.path}
                  type="button"
                  onClick={() => void loadConfigFile(tpl.path)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/40'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      {tpl.path}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {tpl.target}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {tpl.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex max-h-[620px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 lg:col-span-8">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
              <span className="font-mono text-xs font-semibold text-teal-300">
                {selectedConfigPath}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!configContent || configLoading || Boolean(configError)}
                  onClick={() => void handleCopy('config-file', configContent)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  {copiedKey === 'config-file' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedKey === 'config-file' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  disabled={!configContent || configLoading || Boolean(configError)}
                  onClick={() => downloadSingleTextFile(selectedConfigPath, configContent)}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-500 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {configLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading template...</span>
                </div>
              ) : configError ? (
                <div className="rounded-lg border border-red-900/60 bg-red-950/40 p-3 text-xs text-red-300">
                  {configError}
                </div>
              ) : (
                <pre className="whitespace-pre font-mono text-[11.5px] leading-relaxed text-slate-200">
                  {configContent}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: NPM, REACT & PWA INSPECTOR ─────────────────────────────── */}
      {subTab === 'stack' && (
        <div className="space-y-6">
          {/* Live PWA Status */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Live PWA Readiness Check
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Checks manifest, app icons, service worker registrations, and connectivity
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void runPwaCheck()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-check</span>
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500">Web Manifest</div>
                <div className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                  {pwaCheck.manifestOk ? `OK · ${pwaCheck.manifestName}` : 'Not detected'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500">Manifest Icons</div>
                <div className="mt-1 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {pwaCheck.iconCount} icons
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500">Service Workers</div>
                <div className="mt-1 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {pwaCheck.swRegistrations} registered
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500">Network State</div>
                <div className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                  {pwaCheck.online ? 'Online' : 'Offline'}
                </div>
              </div>
            </div>
          </div>

          {/* npm Scripts */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              npm Scripts ({tree?.packageSummary?.name || 'app'})
            </h2>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {Object.entries(tree?.packageSummary?.scripts ?? {}).map(([name, cmd]) => (
                <div
                  key={name}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                      npm run {name}
                    </span>
                    <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {cmd}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(`script-${name}`, `npm run ${name}`)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedKey === `script-${name}` ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedKey === `script-${name}` ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Dependencies */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Runtime Dependencies ({depCount})
              </h3>
              <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {Object.entries(tree?.packageSummary?.dependencies ?? {}).map(([pkg, ver]) => (
                  <div key={pkg} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="font-mono text-slate-800 dark:text-slate-200">{pkg}</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {ver}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Dev Dependencies ({devDepCount})
              </h3>
              <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {Object.entries(tree?.packageSummary?.devDependencies ?? {}).map(([pkg, ver]) => (
                  <div key={pkg} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="font-mono text-slate-800 dark:text-slate-200">{pkg}</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {ver}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
