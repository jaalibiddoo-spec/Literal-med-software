import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Sparkles,
  X,
} from 'lucide-react';
import type { GeneratedBook } from '../types/studio';
import {
  buildBookHtmlArtifact,
  buildBookJsonArtifact,
  buildBookMarkdownArtifact,
  extractCulturalArtFacts,
} from '../utils/bookArtifactBuilder';
import {
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';

type ArtifactTabId = 'preview' | 'html' | 'markdown' | 'json' | 'facts';

interface BookArtifactPanelProps {
  book: GeneratedBook;
  onClose: () => void;
  onSavedToLocalStore?: () => void;
}

export const BookArtifactPanel: React.FC<BookArtifactPanelProps> = ({
  book,
  onClose,
  onSavedToLocalStore,
}) => {
  const [activeTab, setActiveTab] = useState<ArtifactTabId>('preview');
  const [copiedTab, setCopiedTab] = useState<ArtifactTabId | null>(null);

  const htmlArtifact = useMemo(() => buildBookHtmlArtifact(book), [book]);
  const markdownArtifact = useMemo(() => buildBookMarkdownArtifact(book), [book]);
  const jsonArtifact = useMemo(() => buildBookJsonArtifact(book), [book]);
  const artFacts = useMemo(() => extractCulturalArtFacts(book), [book]);

  const slugBase =
    book.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'book-artifact';

  const activeSourceText =
    activeTab === 'html' || activeTab === 'preview'
      ? htmlArtifact
      : activeTab === 'markdown'
        ? markdownArtifact
        : activeTab === 'json'
          ? jsonArtifact
          : artFacts
              .map(
                (f) =>
                  `[${f.category}] ${f.title}\n${f.detail}${f.chapterRef ? ` (${f.chapterRef})` : ''}`
              )
              .join('\n\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSourceText);
      setCopiedTab(activeTab);
      setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      // ignore clipboard errors inside restricted frames
    }
  };

  const handleDownload = async () => {
    const ext =
      activeTab === 'markdown'
        ? 'md'
        : activeTab === 'json'
          ? 'json'
          : activeTab === 'facts'
            ? 'txt'
            : 'html';
    const mime =
      ext === 'html'
        ? 'text/html;charset=utf-8'
        : ext === 'json'
          ? 'application/json;charset=utf-8'
          : 'text/plain;charset=utf-8';
    const fileName = `${slugBase}-artifact.${ext}`;
    const blob = new Blob([activeSourceText], { type: mime });
    triggerLocalFileDownload(blob, fileName);
    try {
      await saveExportedFileToLocalStore({
        kind:
          ext === 'json'
            ? 'json'
            : ext === 'md'
              ? 'md'
              : ext === 'txt'
                ? 'txt'
                : 'html',
        fileName:
          ext === 'html'
            ? `${slugBase}-interactive-artifact.html`
            : fileName,
        title: `${book.title} (Artifact)`,
        mimeType: mime,
        blob,
      });
      onSavedToLocalStore?.();
    } catch {
      // ignore offline archive error
    }
  };

  return (
    <section
      aria-label="Interactive Book Artifact Studio"
      className="rounded-xl border border-teal-200 bg-white dark:border-teal-900/60 dark:bg-slate-900 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Book Artifact Studio · {book.title}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Live interactive web edition, Markdown manuscript, JSON schema, and cultural art facts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Artifact formats"
            className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {(
              [
                { id: 'preview', label: 'Preview', icon: Eye },
                { id: 'html', label: 'HTML Code', icon: FileCode2 },
                { id: 'markdown', label: 'Markdown', icon: FileText },
                { id: 'json', label: 'JSON', icon: Code2 },
                { id: 'facts', label: `Art & Heritage (${artFacts.length})`, icon: Sparkles },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap"
          >
            {copiedTab === activeTab ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedTab === activeTab ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              Download .
              {activeTab === 'markdown'
                ? 'md'
                : activeTab === 'json'
                  ? 'json'
                  : activeTab === 'facts'
                    ? 'txt'
                    : 'html'}
            </span>
          </button>

          <button
            type="button"
            aria-label="Close Artifact Studio"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {activeTab === 'preview' ? (
        <div className="bg-slate-100 dark:bg-slate-950">
          <iframe
            title={`Interactive Artifact Preview: ${book.title}`}
            srcDoc={htmlArtifact}
            sandbox="allow-scripts allow-modals"
            className="h-[560px] w-full border-0 bg-white dark:bg-slate-950"
          />
        </div>
      ) : activeTab === 'facts' ? (
        <div className="max-h-[560px] overflow-y-auto p-5 space-y-3">
          {artFacts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate at least one chapter to populate cultural art facts, proverb epigraphs, and setting notes.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {artFacts.map((fact) => (
                <div
                  key={fact.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                    <span>{fact.category}</span>
                    {fact.chapterRef && (
                      <span className="truncate font-mono text-slate-400 normal-case">
                        {fact.chapterRef.split(':')[0]}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                    {fact.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {fact.detail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="max-h-[560px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
          <pre className="whitespace-pre-wrap break-words">{activeSourceText}</pre>
        </div>
      )}
    </section>
  );
};
