import React, { useState } from 'react';
import {
  FileText,
  Smartphone,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
} from 'lucide-react';
import type { DocumentProject, LanguageFilter } from '../types/studio';
import {
  SAMPLE_DOCUMENTS,
  createProjectFromRawText,
  parseLocalFileToProject,
} from '../utils/docxParser';
import { LANGUAGE_LABELS } from '../utils/languageEngine';

export type IntakeTargetMode = 'audio' | 'video' | 'script' | 'om-reader' | 'book-edit';

interface DocumentIntakeViewProps {
  onProjectLoaded: (project: DocumentProject, target?: IntakeTargetMode) => void;
  speechRate: number;
}

const SUPPORTED_EXTENSIONS = ['.docx', '.doc', '.pdf', '.rtf', '.txt', '.md'];

export const DocumentIntakeView: React.FC<DocumentIntakeViewProps> = ({
  onProjectLoaded,
  speechRate,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('auto');
  const [targetMode, setTargetMode] = useState<IntakeTargetMode>('audio');
  const [manualTitle, setManualTitle] = useState('');
  const [manualText, setManualText] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [selectedFileInfo, setSelectedFileInfo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    const lower = file.name.toLowerCase();
    const hasSupportedExt = SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    const isExplicitlyUnsupportedBinary =
      file.type.startsWith('image/') ||
      file.type.startsWith('audio/') ||
      file.type.startsWith('video/');

    if (!hasSupportedExt && isExplicitlyUnsupportedBinary) {
      setErrorMsg(
        `Unsupported media file "${file.name}". Please choose a .docx, .doc, .pdf, .rtf, .txt, or .md document from your device.`
      );
      return;
    }

    setSelectedFileInfo(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
    setIsParsing(true);
    try {
      const effectiveLanguageFilter: LanguageFilter =
        targetMode === 'om-reader' ? 'om' : languageFilter;
      const project = await parseLocalFileToProject(
        file,
        effectiveLanguageFilter,
        speechRate
      );
      if (project.segments.length === 0) {
        setErrorMsg(
          'No readable text paragraphs were found inside this document. If this is a scanned image-only PDF, try pasting the text or using a text-based .docx/.pdf.'
        );
        return;
      }
      onProjectLoaded(project, targetMode);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Failed to read document: ${err.message}`
          : 'Could not parse the selected document.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleManualConvert = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!manualText.trim()) {
      setErrorMsg('Enter or paste Afaan Oromoo, Amharic, or English text to convert.');
      return;
    }
    const effectiveLanguageFilter: LanguageFilter =
      targetMode === 'om-reader' ? 'om' : languageFilter;
    const project = createProjectFromRawText(
      manualTitle || (effectiveLanguageFilter === 'om' ? 'Barreeffama Afaan Oromoo' : 'Local Developer Script'),
      manualText,
      effectiveLanguageFilter,
      speechRate
    );
    onProjectLoaded(project, targetMode);
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_DOCUMENTS.find((s) => s.id === sampleId);
    if (!sample) return;
    const effectiveLanguageFilter: LanguageFilter =
      targetMode === 'om-reader' ? 'om' : 'auto';
    const project = createProjectFromRawText(
      sample.title,
      sample.rawText,
      effectiveLanguageFilter,
      speechRate
    );
    onProjectLoaded(project, targetMode);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Document Upload &amp; Local Intake
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Select Word (.docx / .doc), PDF (.pdf), RTF, or text (.txt / .md) files directly from your phone&apos;s File Manager or computer and convert them to Audio or Video locally inside browser memory.
        </p>
      </div>

      {/* Conversion Target & Language Detection Selectors */}
      <div className="grid grid-cols-1 gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 lg:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Convert Upload To
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            {(
              [
                { id: 'audio', label: 'Audio (.wav)' },
                { id: 'video', label: 'Video (.webm)' },
                { id: 'om-reader', label: 'Afaan Oromoo Reader' },
                { id: 'book-edit', label: 'Auto-Edit as Book' },
                { id: 'script', label: 'Edit Script First' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTargetMode(opt.id);
                  if (opt.id === 'om-reader') {
                    setLanguageFilter('om');
                  }
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                  targetMode === opt.id
                    ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Parsing Language
          </div>
          {targetMode === 'om-reader' ? (
            <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
              Afaan Oromoo (Qubee) · Verbatim, zero translation
            </div>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
              {(
                [
                  { id: 'auto', label: 'Auto-Detect' },
                  { id: 'om', label: 'Afaan Oromoo' },
                  { id: 'am', label: 'Amharic (አማርኛ)' },
                  { id: 'en', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguageFilter(opt.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                    languageFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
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

      {/* Two-Column Intake Split: Phone / Desktop File Picker + Direct Script Paste */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col justify-between rounded-xl border p-6 transition-colors ${
            dragActive
              ? 'border-teal-600 bg-teal-50/40 dark:border-teal-400 dark:bg-teal-950/20'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="space-y-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-teal-700 dark:border-slate-800 dark:bg-slate-800 dark:text-teal-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Upload from Phone File Manager or PC
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Tap below to open Android Files, Samsung My Files, iOS Files, or your desktop file browser for{' '}
                <span className="font-mono text-xs">.docx</span>,{' '}
                <span className="font-mono text-xs">.doc</span>,{' '}
                <span className="font-mono text-xs">.pdf</span>,{' '}
                <span className="font-mono text-xs">.rtf</span>,{' '}
                <span className="font-mono text-xs">.txt</span>, or{' '}
                <span className="font-mono text-xs">.md</span> documents.
              </p>
            </div>

            {selectedFileInfo && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                Selected: {selectedFileInfo}
              </div>
            )}

            <div className="space-y-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Works with Android Files, iOS Files, Google Drive &amp; Downloads</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Extracts Amharic Fidel, Afaan Oromoo Qubee &amp; English text</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Zero remote file upload — processed directly on your device</span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            {/* Native label-triggered input ensures reliable opening across Android & iOS WebViews */}
            <input
              id="phone-document-picker"
              type="file"
              accept=".docx,.doc,.pdf,.rtf,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,application/pdf,application/rtf,text/plain,text/markdown,application/octet-stream"
              onChange={handleFileInputChange}
              className="sr-only"
            />
            <label
              htmlFor="phone-document-picker"
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span>
                {isParsing
                  ? 'Reading Document...'
                  : targetMode === 'audio'
                    ? 'Upload Document & Convert to Audio'
                  : targetMode === 'video'
                    ? 'Upload Document & Convert to Video'
                    : targetMode === 'om-reader'
                      ? 'Upload & Open Afaan Oromoo Reader'
                      : targetMode === 'book-edit'
                        ? 'Upload Book & Open Auto-Editor'
                        : 'Choose Word or PDF (.docx / .doc / .pdf)'}
              </span>
            </label>

            {/* Broad wildcard-MIME fallback for mobile file managers that misclassify .docx MIME types */}
            <input
              id="phone-all-files-picker"
              type="file"
              accept="*/*"
              onChange={handleFileInputChange}
              className="sr-only"
            />
            <label
              htmlFor="phone-all-files-picker"
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span>Browse All Phone Folders (if file appears greyed out)</span>
            </label>
          </div>
        </div>

        {/* Paste / Direct Text Input */}
        <form
          onSubmit={handleManualConvert}
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Paste Multilingual Text
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Paste paragraphs in Afaan Oromoo, Amharic, or English separated by blank lines.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="manual-doc-title"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Document Title
                </label>
                <input
                  id="manual-doc-title"
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g., Barnoota Afaan Oromoo / የአማርኛ መመሪያ"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-teal-400"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-doc-body"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Script Content
                </label>
                <textarea
                  id="manual-doc-body"
                  rows={6}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Baga nagaan dhuftan... / ሰላም ለሁላችሁ... / Welcome..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-teal-400"
                />
              </div>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <span>
                {targetMode === 'audio'
                  ? 'Convert Pasted Text to Audio'
                  : targetMode === 'video'
                    ? 'Convert Pasted Text to Video'
                    : targetMode === 'om-reader'
                      ? 'Open Pasted Text in Afaan Oromoo Reader'
                      : targetMode === 'book-edit'
                        ? 'Load Pasted Book into Auto-Editor'
                        : 'Load Pasted Text into Studio'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>

      {/* Starter Samples for Immediate Testing */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Starter Scripts (Built-in Local Templates)
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Click any template to inspect phonetics and export media
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {(targetMode === 'om-reader'
            ? SAMPLE_DOCUMENTS.filter(
                (s) => s.language === 'om' && s.id !== 'sample-trilingual' && s.id !== 'sample-ethiopia'
              )
            : SAMPLE_DOCUMENTS
          ).map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleLoadSample(sample.id)}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-500"
            >
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  {sample.id === 'sample-trilingual' || sample.id === 'sample-ethiopia'
                    ? 'Afaan Oromoo · Amharic · English'
                    : LANGUAGE_LABELS[sample.language]}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                  {sample.label}
                </div>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">
                  {sample.title}
                </p>
              </div>
              <div className="mt-3 flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Open Template</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
