import { useMemo } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpenCheck,
  Clapperboard,
  Cloud,
  Code2,
  FileUp,
  Film,
  HardDrive,
  Languages,
  Rocket,
  Search,
  Sparkles,
  Stethoscope,
  Video,
} from 'lucide-react';
import type { DocumentProject, DramaSeries, GeneratedBook, NarratorVideoMeta } from '../types/studio';
import { loadCurriculumPrefs } from '../utils/curriculumReadingStore';
import { getCourseById } from '../data/medicalCurriculumBooks';
import { LANGUAGE_SHORT } from '../utils/languageEngine';

export type HubTabId =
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

interface StudioHubViewProps {
  projects: DocumentProject[];
  books: GeneratedBook[];
  dramaSeries: DramaSeries[];
  narratorVideos: NarratorVideoMeta[];
  savedExportsCount: number;
  cloudConnected: boolean;
  onNavigate: (tab: HubTabId) => void;
  onSelectProject: (projectId: string) => void;
  onSelectBook: (bookId: string) => void;
  onOpenCommandPalette: () => void;
}

interface SuiteCardDef {
  id: HubTabId;
  title: string;
  description: string;
  meta: string;
  icon: typeof Sparkles;
  accent: string;
}

export function StudioHubView({
  projects,
  books,
  dramaSeries,
  narratorVideos,
  savedExportsCount,
  cloudConnected,
  onNavigate,
  onSelectProject,
  onSelectBook,
  onOpenCommandPalette,
}: StudioHubViewProps) {
  const lastCurriculum = useMemo(() => {
    try {
      const prefs = loadCurriculumPrefs();
      if (!prefs.lastOpened) return null;
      const course = getCourseById(prefs.lastOpened.courseId);
      return { session: prefs.lastOpened, course };
    } catch {
      return null;
    }
  }, []);

  const suiteGroups: Array<{
    heading: string;
    summary: string;
    items: SuiteCardDef[];
  }> = [
    {
      heading: 'Reading & Study',
      summary: 'Evidence-based textbooks, unlimited PDF reading, and multilingual narration.',
      items: [
        {
          id: 'med-studio',
          title: 'Medical Science Studio',
          description:
            '5 disciplines, 25 required curriculum courses, alternative books, lab result PDF interpreter, guidelines, and unlimited PDF volumes.',
          meta: 'Medicine · Pharmacy · Lab · Midwifery · Radiology',
          icon: Stethoscope,
          accent: 'text-teal-700 dark:text-teal-400',
        },
        {
          id: 'om-reader',
          title: 'Afaan Oromoo Reader',
          description:
            'Dedicated multilingual reader with native phonetic pacing, chapter playback, and offline reading continuity.',
          meta: 'Afaan Oromoo · Amharic · English',
          icon: BookOpenCheck,
          accent: 'text-amber-700 dark:text-amber-400',
        },
      ],
    },
    {
      heading: 'Creative & Media Production',
      summary: 'Write long-form books, direct drama episodes, and render audio or video.',
      items: [
        {
          id: 'ai-writer',
          title: 'AI Fiction & Book Studio',
          description:
            'Generate multi-chapter novels, daily editions, cover art, and print-ready PDF/DOCX manuscripts.',
          meta: `${books.length} ${books.length === 1 ? 'book' : 'books'} in library`,
          icon: Sparkles,
          accent: 'text-teal-700 dark:text-teal-400',
        },
        {
          id: 'series-drama',
          title: 'Series Film & Drama Studio',
          description:
            'Plan seasons, generate each episode separately, and export downloadable audio and video episodes.',
          meta: `${dramaSeries.length} ${dramaSeries.length === 1 ? 'series' : 'series'}`,
          icon: Film,
          accent: 'text-amber-700 dark:text-amber-400',
        },
        {
          id: 'narrator-videos',
          title: 'Narrator Video Library',
          description:
            'Turn book chapters or custom scripts into ready-to-play narrated video episodes.',
          meta: `${narratorVideos.length} ${narratorVideos.length === 1 ? 'video' : 'videos'}`,
          icon: Video,
          accent: 'text-slate-700 dark:text-slate-300',
        },
        {
          id: 'studio',
          title: 'Audio & Video Studio',
          description:
            'Mix speech voices, waveform visuals, captions, and export MP3 or MP4 files locally.',
          meta: `${projects.length} active ${projects.length === 1 ? 'document' : 'documents'}`,
          icon: Clapperboard,
          accent: 'text-teal-700 dark:text-teal-400',
        },
      ],
    },
    {
      heading: 'Engineering & Deployment',
      summary: 'Learn full-stack development and ship the studio to GitHub, Render, or PWA.',
      items: [
        {
          id: 'dev-studio',
          title: 'Full-Stack Dev Studio',
          description:
            'Structured developer roadmaps, interactive tools, reading library, notes, flashcards, and task workspace.',
          meta: 'Frontend · Backend · Databases · DevOps',
          icon: Code2,
          accent: 'text-teal-700 dark:text-teal-400',
        },
        {
          id: 'code-deploy',
          title: 'Code & Deploy Studio',
          description:
            'Browse full source files, download tailored ZIP bundles (PWA, VS Code, Render, npm), and push to GitHub.',
          meta: 'GitHub · Render · Docker · VS Code · PWA',
          icon: Rocket,
          accent: 'text-amber-700 dark:text-amber-400',
        },
      ],
    },
    {
      heading: 'Documents, Sync & Exports',
      summary: 'Import documents, refine phonetics, sync across devices, and manage offline downloads.',
      items: [
        {
          id: 'intake',
          title: 'Phone & File Upload',
          description: 'Import Word, PDF, or text files from phone or desktop directly into the queue.',
          meta: 'DOCX · TXT · Paste',
          icon: FileUp,
          accent: 'text-slate-700 dark:text-slate-300',
        },
        {
          id: 'script',
          title: 'Script & Phonetics Editor',
          description: 'Inspect segmented paragraphs, pronunciation rules, and estimated narration timing.',
          meta: 'Segmentation · Phonetics',
          icon: Languages,
          accent: 'text-teal-700 dark:text-teal-400',
        },
        {
          id: 'cloud',
          title: 'Cloud Sync & Share',
          description: 'Sign in to back up projects, books, pronunciation lexicon, and share public editions.',
          meta: cloudConnected ? 'Connected' : 'Ready to connect',
          icon: Cloud,
          accent: 'text-teal-700 dark:text-teal-400',
        },
        {
          id: 'exports',
          title: 'Saved Exports',
          description: 'Access local offline downloads and full workspace JSON backups on this device.',
          meta: `${savedExportsCount} saved ${savedExportsCount === 1 ? 'item' : 'items'}`,
          icon: HardDrive,
          accent: 'text-slate-700 dark:text-slate-300',
        },
      ],
    },
  ];

  const latestBook = books[0] ?? null;
  const latestProject = projects[0] ?? null;

  return (
    <div className="space-y-10">
      {/* Editorial Hero — Single Dominant Anchor */}
      <section className="flex flex-col gap-6 border-b border-slate-200 pb-8 dark:border-slate-800 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
            Unified Workspace · Books · Media · Medical Science · Engineering
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl [text-wrap:balance]">
            Everything you read, create, and build in one calm studio.
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-[15px]">
            Jump directly into your curriculum textbooks, multilingual readers, book and drama
            production tools, or full-stack deployment workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <span>Quick jump</span>
            <kbd className="ml-1 font-mono text-[10px] text-slate-400">Ctrl K</kbd>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(lastCurriculum ? 'med-studio' : 'ai-writer')}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
          >
            <span>{lastCurriculum ? 'Resume Reading' : 'Open Book Studio'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Quiet Workspace Snapshot Row (Real Counts Only, Zero Cards-in-Cards) */}
      <section className="grid grid-cols-2 gap-6 border-b border-slate-200 pb-8 dark:border-slate-800 sm:grid-cols-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Documents in queue</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {projects.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Library books</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {books.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Drama series &amp; videos</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {dramaSeries.length + narratorVideos.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Offline saved exports</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {savedExportsCount}
          </div>
        </div>
      </section>

      {/* Continue Where You Left Off */}
      {(lastCurriculum || latestBook || latestProject) && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Continue where you left off
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {lastCurriculum && (
              <button
                type="button"
                onClick={() => onNavigate('med-studio')}
                className="group flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-teal-400">
                    <BookMarked className="h-3.5 w-3.5" />
                    <span>{lastCurriculum.session.discipline}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lastCurriculum.session.kind === 'master-pdf'
                        ? 'Master PDF'
                        : lastCurriculum.session.kind === 'discipline-pdf'
                          ? 'Full Volume PDF'
                          : lastCurriculum.session.viewMode === 'pdf'
                            ? 'PDF Reader'
                            : 'Studio Reader'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lastCurriculum.course
                      ? `${lastCurriculum.course.code}: ${lastCurriculum.course.title}`
                      : `${lastCurriculum.session.discipline} Curriculum`}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 group-hover:underline dark:text-teal-400">
                  <span>Resume reading</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}

            {latestBook && (
              <button
                type="button"
                onClick={() => onSelectBook(latestBook.id)}
                className="group flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>AI Book Studio</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{latestBook.chapters.length} chapters</span>
                  </div>
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {latestBook.title}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 group-hover:underline dark:text-teal-400">
                  <span>Open book</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}

            {latestProject && (
              <button
                type="button"
                onClick={() => onSelectProject(latestProject.id)}
                className="group flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Document Queue</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{LANGUAGE_SHORT[latestProject.primaryLanguage]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{latestProject.segments.length} segments</span>
                  </div>
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {latestProject.title}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 group-hover:underline dark:text-teal-400">
                  <span>Edit script</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Organized Suite Pillars */}
      <div className="space-y-10">
        {suiteGroups.map((group) => (
          <section key={group.heading} className="space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {group.heading}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{group.summary}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="group flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/40"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className={`h-4 w-4 shrink-0 ${item.accent}`} />
                          <span className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                            {item.title}
                          </span>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-teal-700 dark:text-slate-600 dark:group-hover:text-teal-400" />
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.description}
                      </p>
                    </div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {item.meta}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
