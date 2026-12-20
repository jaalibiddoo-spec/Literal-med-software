import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Trash2,
  HardDrive,
  FileJson,
  Upload,
  AlertCircle,
  CheckCircle2,
  Volume2,
  Film,
  X,
  Smartphone,
} from 'lucide-react';
import type { DocumentProject, ExportSettings, GeneratedBook } from '../types/studio';
import {
  buildWorkspaceBackupBlob,
  clearAllSavedExports,
  deleteSavedExport,
  getSavedExportBlob,
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
  type SavedExportRecord,
} from '../utils/localArchive';
import { activatePhoneSpeakerSession, playMediaElementOnSpeaker } from '../utils/audioEngine';
import { buildStandaloneMobileAppHtml } from '../utils/mobilePackageBuilder';

interface SavedExportsViewProps {
  records: SavedExportRecord[];
  projects: DocumentProject[];
  books: GeneratedBook[];
  settings: ExportSettings;
  onRefreshRecords: () => Promise<void>;
  onRestoreBackup: (payload: {
    projects: DocumentProject[];
    books: GeneratedBook[];
    settings?: ExportSettings;
  }) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatKindLabel(record: SavedExportRecord): string {
  switch (record.kind) {
    case 'docx':
      return 'Word (.docx)';
    case 'doc':
      return 'Word Legacy (.doc)';
    case 'pdf':
      return 'PDF Document (.pdf)';
    case 'epub':
      return 'EPUB E-Book (.epub)';
    case 'odt':
      return 'OpenDocument (.odt)';
    case 'rtf':
      return 'Rich Text (.rtf)';
    case 'html':
      return 'HTML5 Document (.html)';
    case 'md':
      return 'Markdown (.md)';
    case 'txt':
      return 'Plain Text (.txt)';
    case 'tex':
      return 'LaTeX Source (.tex)';
    case 'fb2':
      return 'FictionBook (.fb2)';
    case 'json':
      return 'JSON Manuscript (.json)';
    case 'csv':
      return 'CSV Data Table (.csv)';
    case 'zip':
      return 'All-Formats Bundle (.zip)';
    case 'cover':
      return 'Book Cover (.png)';
    case 'audio':
      if (record.mimeType.includes('mpeg') || record.fileName.toLowerCase().endsWith('.mp3')) {
        return 'Audio (.mp3)';
      }
      return 'Audio (.wav)';
    case 'video':
      if (record.mimeType.includes('mp4') || record.fileName.toLowerCase().endsWith('.mp4')) {
        return 'Video (.mp4)';
      }
      return 'Video (.webm)';
    case 'mobile-app':
      return record.fileName.toLowerCase().endsWith('.zip')
        ? 'Mobile PWA Bundle (.zip)'
        : 'Offline Mobile App (.html)';
    default:
      return 'Workspace Backup';
  }
}

export const SavedExportsView: React.FC<SavedExportsViewProps> = ({
  records,
  projects,
  books,
  settings,
  onRefreshRecords,
  onRestoreBackup,
}) => {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMedia, setActiveMedia] = useState<{
    record: SavedExportRecord;
    url: string;
  } | null>(null);
  const activePlayerRef = useRef<HTMLMediaElement | null>(null);

  useEffect(() => {
    return () => {
      if (activeMedia?.url) {
        URL.revokeObjectURL(activeMedia.url);
      }
    };
  }, [activeMedia]);

  const totalBytes = records.reduce((acc, r) => acc + r.sizeBytes, 0);

  const handleListenOrWatch = async (record: SavedExportRecord) => {
    setErrorMsg(null);
    activatePhoneSpeakerSession(record.fileName);
    try {
      const blob = await getSavedExportBlob(record.id);
      if (!blob) {
        setErrorMsg(`File "${record.fileName}" was not found in local storage.`);
        return;
      }
      const nextUrl = URL.createObjectURL(blob);
      setActiveMedia((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { record, url: nextUrl };
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load media from local storage.'
      );
    }
  };

  const handleRedownload = async (record: SavedExportRecord) => {
    setErrorMsg(null);
    try {
      const blob = await getSavedExportBlob(record.id);
      if (!blob) {
        setErrorMsg(`File "${record.fileName}" was not found in local storage.`);
        return;
      }
      triggerLocalFileDownload(blob, record.fileName);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to read file from local storage.'
      );
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    await deleteSavedExport(id);
    await onRefreshRecords();
  };

  const handleClearAll = async () => {
    setErrorMsg(null);
    await clearAllSavedExports();
    await onRefreshRecords();
    setStatusMsg('Cleared all saved export files from browser storage.');
  };

  const handleDownloadFullBackup = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const blob = buildWorkspaceBackupBlob({ projects, books, settings });
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `qubee-fidel-backup-${stamp}.json`;
      await saveExportedFileToLocalStore({
        title: `Full Workspace Backup (${stamp})`,
        fileName,
        kind: 'backup',
        mimeType: 'application/json',
        blob,
      });
      await onRefreshRecords();
      triggerLocalFileDownload(blob, fileName);
      setStatusMsg(
        `Saved backup (${projects.length} documents, ${books.length} books) to local storage and Downloads.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export backup.');
    }
  };

  const handleDownloadMobileFile = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const liveUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const html = buildStandaloneMobileAppHtml(books, projects, liveUrl);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const fileName = 'qubee-fidel-mobile-reader.html';
      await saveExportedFileToLocalStore({
        title: 'Offline Mobile Reader App (.html)',
        fileName,
        kind: 'mobile-app',
        mimeType: 'text/html',
        blob,
      });
      await onRefreshRecords();
      triggerLocalFileDownload(blob, fileName);
      setStatusMsg(
        'Sent qubee-fidel-mobile-reader.html to your Downloads folder and saved a copy below.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to generate mobile reader file.'
      );
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        schema?: string;
        projects?: DocumentProject[];
        books?: GeneratedBook[];
        settings?: ExportSettings;
      };
      if (
        !parsed ||
        parsed.schema !== 'qubee-fidel-studio-backup-v1' ||
        !Array.isArray(parsed.projects)
      ) {
        setErrorMsg('Selected file is not a valid Qubee & Fidel Studio backup JSON.');
        return;
      }
      onRestoreBackup({
        projects: parsed.projects,
        books: Array.isArray(parsed.books) ? parsed.books : [],
        settings: parsed.settings,
      });
      setStatusMsg(
        `Restored ${parsed.projects.length} documents and ${parsed.books?.length ?? 0} books into local storage.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not parse backup file.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Local Storage &amp; Saved Downloads
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every exported document (PDF, DOCX, DOC, EPUB, ODT, RTF, HTML, Markdown, TXT, LaTeX, FB2, CSV, JSON, ZIP), Cover PNG, WAV audio, and WebM video is automatically persisted in your device&apos;s local browser storage (IndexedDB) upon download.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleDownloadMobileFile()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Send Mobile App (.html)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadFullBackup()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <FileJson className="h-3.5 w-3.5" />
            <span>Export Full Data (.json)</span>
          </button>

          <input
            id="restore-backup-input"
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreFile}
            className="sr-only"
          />
          <label
            htmlFor="restore-backup-input"
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import Backup (.json)</span>
          </label>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Storage Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Saved Export Files</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {records.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Local Storage Used</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatBytes(totalBytes)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Workspace Library</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {books.length} books · {projects.length} scripts
          </div>
        </div>
      </div>

      {/* Active Inline Speaker Player for Saved Audio / Video */}
      {activeMedia && (
        <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-900 dark:bg-teal-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {activeMedia.record.kind === 'video' ? (
                <Film className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              ) : (
                <Volume2 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              )}
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeMedia.record.fileName}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const el = activePlayerRef.current;
                  if (!el) return;
                  void playMediaElementOnSpeaker(el, activeMedia.record.fileName).catch(() => undefined);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Play on Speaker</span>
              </button>
              <button
                type="button"
                aria-label="Close media player"
                onClick={() => setActiveMedia(null)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {activeMedia.record.kind === 'audio' ? (
            <audio
              key={activeMedia.url}
              ref={(el) => {
                activePlayerRef.current = el;
              }}
              controls
              autoPlay
              playsInline
              preload="metadata"
              src={activeMedia.url}
              onPlay={() => activatePhoneSpeakerSession(activeMedia.record.fileName)}
              className="w-full h-11"
            />
          ) : (
            <video
              key={activeMedia.url}
              ref={(el) => {
                activePlayerRef.current = el;
              }}
              controls
              autoPlay
              playsInline
              preload="metadata"
              src={activeMedia.url}
              onPlay={() => activatePhoneSpeakerSession(activeMedia.record.fileName)}
              className="w-full max-h-[360px] rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800"
            />
          )}
        </div>
      )}

      {/* Saved Files Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <HardDrive className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Persisted Device Downloads</span>
          </div>
          {records.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
            >
              Clear All
            </button>
          )}
        </div>

        {records.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No files exported yet. Whenever you download a Word document, PDF, Cover PNG, WAV audio, or WebM video, a copy is saved here in local browser storage automatically.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rec.fileName}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatKindLabel(rec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(rec.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(rec.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(rec.kind === 'audio' || rec.kind === 'video') && (
                    <button
                      type="button"
                      onClick={() => void handleListenOrWatch(rec)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                    >
                      {rec.kind === 'video' ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>{rec.kind === 'video' ? 'Watch' : 'Listen'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRedownload(rec)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Again</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${rec.fileName}`}
                    onClick={() => void handleDelete(rec.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:text-red-600 dark:border-slate-700 dark:hover:border-red-900 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
