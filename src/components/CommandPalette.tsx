import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Moon,
  Search,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { DataUsageMode, DocumentProject, GeneratedBook } from '../types/studio';
import type { HubTabId } from './StudioHubView';

export interface PaletteNavItem {
  id: HubTabId;
  label: string;
  group: string;
  keywords: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: PaletteNavItem[];
  projects: DocumentProject[];
  books: GeneratedBook[];
  isDark: boolean;
  dataUsageMode: DataUsageMode;
  onNavigate: (tab: HubTabId) => void;
  onSelectProject: (projectId: string) => void;
  onSelectBook: (bookId: string) => void;
  onToggleTheme: () => void;
  onSetDataMode: (mode: DataUsageMode) => void;
}

interface PaletteResult {
  key: string;
  label: string;
  subtitle: string;
  group: string;
  icon: 'nav' | 'book' | 'project' | 'action';
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  navItems,
  projects,
  books,
  isDark,
  dataUsageMode,
  onNavigate,
  onSelectProject,
  onSelectBook,
  onToggleTheme,
  onSetDataMode,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  const results = useMemo<PaletteResult[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteResult[] = [];

    for (const item of navItems) {
      if (
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      ) {
        list.push({
          key: `nav-${item.id}`,
          label: item.label,
          subtitle: item.group,
          group: 'Workspaces',
          icon: 'nav',
          run: () => {
            onNavigate(item.id);
            onClose();
          },
        });
      }
    }

    for (const book of books.slice(0, 12)) {
      if (!q || book.title.toLowerCase().includes(q) || book.genre.toLowerCase().includes(q)) {
        list.push({
          key: `book-${book.id}`,
          label: book.title,
          subtitle: `${book.chapters.length} chapters · ${book.genre}`,
          group: 'Books',
          icon: 'book',
          run: () => {
            onSelectBook(book.id);
            onClose();
          },
        });
      }
    }

    for (const proj of projects.slice(0, 12)) {
      if (!q || proj.title.toLowerCase().includes(q)) {
        list.push({
          key: `proj-${proj.id}`,
          label: proj.title,
          subtitle: `${proj.segments.length} segments`,
          group: 'Documents',
          icon: 'project',
          run: () => {
            onSelectProject(proj.id);
            onClose();
          },
        });
      }
    }

    const actions: PaletteResult[] = [
      {
        key: 'act-theme',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Appearance',
        group: 'Quick Actions',
        icon: 'action',
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        key: 'act-mode-unlimited',
        label: 'Set Data Mode: Unlimited',
        subtitle: dataUsageMode === 'unlimited' ? 'Active' : 'Highest audio & video quality',
        group: 'Quick Actions',
        icon: 'action',
        run: () => {
          onSetDataMode('unlimited');
          onClose();
        },
      },
      {
        key: 'act-mode-low',
        label: 'Set Data Mode: Low Data',
        subtitle: dataUsageMode === 'low' ? 'Active' : 'Save bandwidth on mobile',
        group: 'Quick Actions',
        icon: 'action',
        run: () => {
          onSetDataMode('low');
          onClose();
        },
      },
    ];

    for (const a of actions) {
      if (!q || a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)) {
        list.push(a);
      }
    }

    return list;
  }, [
    query,
    navItems,
    books,
    projects,
    isDark,
    dataUsageMode,
    onNavigate,
    onSelectBook,
    onSelectProject,
    onToggleTheme,
    onSetDataMode,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length ? (prev - 1 + results.length) % results.length : 0
        );
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        results[activeIndex].run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 px-4 pt-[12vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a studio, book, document, or action..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            aria-label="Close quick jump"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching studios, books, or documents.
            </div>
          ) : (
            results.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.run}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                    selected
                      ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {item.icon === 'book' ? (
                      <BookOpen className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    ) : item.icon === 'project' ? (
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : item.icon === 'action' ? (
                      item.key === 'act-theme' ? (
                        isDark ? (
                          <Sun className="h-4 w-4 shrink-0 text-amber-500" />
                        ) : (
                          <Moon className="h-4 w-4 shrink-0 text-slate-500" />
                        )
                      ) : (
                        <Zap className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      )
                    ) : (
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{item.label}</div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.group} · {item.subtitle}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <span className="shrink-0 font-mono text-[10px] text-teal-700 dark:text-teal-400">
                      Enter
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
