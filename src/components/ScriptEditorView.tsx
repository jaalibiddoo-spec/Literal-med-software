import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Volume2,
  Square,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  FileText,
  FileDown,
  BookOpenCheck,
  Printer,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BookPaperStockId,
  BookPrintConfig,
  BookPrintLayoutMode,
  DocumentProject,
  ExportSettings,
  SegmentItem,
  SupportedLanguage,
} from '../types/studio';
import {
  LANGUAGE_LABELS,
  buildPhoneticText,
  countWords,
  detectLanguage,
  estimateDurationSeconds,
} from '../utils/languageEngine';
import { speakSegmentsWithBrowserTts } from '../utils/audioEngine';
import { documentProjectToGeneratedBook } from '../utils/docxParser';
import { paginateBookToPages } from '../utils/bookGenerator';
import {
  BOOK_PAPER_STOCKS,
  BOOK_PRINT_LAYOUT_OPTIONS,
  DEFAULT_BOOK_PRINT_CONFIG,
  computeBookPrintSummary,
  ensureVectorPrintFontsLoaded,
  exportAllDocumentFormatsZip,
  exportBookInFormat,
  exportBookToDocxBlob,
  exportBookToPdfBlob,
  exportWrapCoverToPdfBlob,
  loadSavedBookPrintConfig,
  saveBookPrintConfig,
  type DocumentExportFormatId,
} from '../utils/documentExporters';
import {
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';
import { DocumentFormatMenu } from './DocumentFormatMenu';

interface ScriptEditorViewProps {
  project: DocumentProject;
  settings: ExportSettings;
  preferredVoices: Record<SupportedLanguage, string>;
  onUpdateProject: (updated: DocumentProject) => void;
  onProceedToExport: () => void;
  onOpenOromoReader?: (project: DocumentProject) => void;
  onSavedToLocalStore?: () => void;
}

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = ({
  project,
  settings,
  preferredVoices,
  onUpdateProject,
  onProceedToExport,
  onOpenOromoReader,
  onSavedToLocalStore,
}) => {
  const [speakingSegmentId, setSpeakingSegmentId] = useState<string | null>(null);
  const [stopFn, setStopFn] = useState<(() => void) | null>(null);
  const [filterLang, setFilterLang] = useState<'all' | SupportedLanguage>('all');
  const [docExporting, setDocExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showPrintSetup, setShowPrintSetup] = useState(false);
  const [vectorFontsReady, setVectorFontsReady] = useState(false);
  const [printConfig, setPrintConfig] = useState<BookPrintConfig>(() =>
    loadSavedBookPrintConfig()
  );

  useEffect(() => {
    saveBookPrintConfig(printConfig);
  }, [printConfig]);

  useEffect(() => {
    let cancelled = false;
    void ensureVectorPrintFontsLoaded().then((ready) => {
      if (!cancelled && ready) setVectorFontsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const deferredProject = useDeferredValue(project);
  const deferredPrintConfig = useDeferredValue(printConfig);
  const docBook = useMemo(
    () => documentProjectToGeneratedBook(deferredProject),
    [deferredProject]
  );
  const docPages = useMemo(() => paginateBookToPages(docBook), [docBook]);
  const printSummary = useMemo(() => {
    void vectorFontsReady;
    return computeBookPrintSummary(docBook, deferredPrintConfig);
  }, [docBook, deferredPrintConfig, vectorFontsReady]);

  const handleExportAsDocx = async () => {
    setExportError(null);
    setDocExporting('docx');
    try {
      const liveBook = documentProjectToGeneratedBook(project);
      const blob = await exportBookToDocxBlob(liveBook, printConfig);
      const base =
        project.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'document';
      const fileName = `${base}.docx`;
      await saveExportedFileToLocalStore({
        title: project.title,
        fileName,
        kind: 'docx',
        mimeType:
          blob.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export Word (.docx) file.'
      );
    } finally {
      setDocExporting(null);
    }
  };

  const handleExportAsPdf = async () => {
    setExportError(null);
    setDocExporting('pdf');
    try {
      const liveBook = documentProjectToGeneratedBook(project);
      const livePages = paginateBookToPages(liveBook);
      const blob = await exportBookToPdfBlob(liveBook, livePages, undefined, printConfig);
      const base =
        project.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'document';
      const fileName = `${base}.pdf`;
      await saveExportedFileToLocalStore({
        title: project.title,
        fileName,
        kind: 'pdf',
        mimeType: 'application/pdf',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export PDF (.pdf) file.'
      );
    } finally {
      setDocExporting(null);
    }
  };

  const handleExportWrapCoverPdf = async () => {
    setExportError(null);
    setDocExporting('cover');
    try {
      const liveBook = documentProjectToGeneratedBook(project);
      const { blob, spineWidthMm } = await exportWrapCoverToPdfBlob(liveBook, printConfig);
      const base =
        project.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
        'document';
      const fileName = `${base}-wrap-cover-${spineWidthMm}mm.pdf`;
      await saveExportedFileToLocalStore({
        title: `${project.title} (Wrap Cover)`,
        fileName,
        kind: 'pdf',
        mimeType: 'application/pdf',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export wrap cover PDF.'
      );
    } finally {
      setDocExporting(null);
    }
  };

  const handleExportAnyFormat = async (formatId: DocumentExportFormatId) => {
    setExportError(null);
    setDocExporting(formatId);
    try {
      const liveBook = documentProjectToGeneratedBook(project);
      const livePages = paginateBookToPages(liveBook);
      const { blob, fileName, meta } = await exportBookInFormat(
        liveBook,
        formatId,
        livePages,
        printConfig
      );
      await saveExportedFileToLocalStore({
        title:
          formatId === 'wrap-cover-pdf'
            ? `${project.title} (Wrap Cover)`
            : project.title,
        fileName,
        kind: meta.kind,
        mimeType: meta.mimeType,
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : `Failed to export ${formatId.toUpperCase()} document.`
      );
    } finally {
      setDocExporting(null);
    }
  };

  const handleExportAllFormatsZip = async () => {
    setExportError(null);
    setDocExporting('zip');
    try {
      const liveBook = documentProjectToGeneratedBook(project);
      const livePages = paginateBookToPages(liveBook);
      const { blob, fileName } = await exportAllDocumentFormatsZip(
        liveBook,
        livePages,
        printConfig
      );
      await saveExportedFileToLocalStore({
        title: `${project.title} (All Document Formats ZIP)`,
        fileName,
        kind: 'zip',
        mimeType: 'application/zip',
        blob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to bundle all document formats.'
      );
    } finally {
      setDocExporting(null);
    }
  };

  const stopSpeaking = () => {
    stopFn?.();
    setStopFn(null);
    setSpeakingSegmentId(null);
  };

  const handlePreviewSegment = (seg: SegmentItem) => {
    if (speakingSegmentId === seg.id) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    setSpeakingSegmentId(seg.id);
    const cancel = speakSegmentsWithBrowserTts(
      [seg],
      settings,
      preferredVoices,
      {
        onComplete: () => {
          setSpeakingSegmentId(null);
          setStopFn(null);
        },
        onError: (msg) => {
          setSpeakingSegmentId(null);
          setStopFn(null);
          setExportError(msg);
        },
      },
      project.characterCast
    );
    setStopFn(() => cancel);
  };

  const reindexAndSave = (nextSegments: SegmentItem[], nextTitle = project.title) => {
    const normalized = nextSegments.map((seg, idx) => ({
      ...seg,
      index: idx + 1,
    }));
    onUpdateProject({
      ...project,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
      segments: normalized,
    });
  };

  const handleSegmentChange = (
    segId: string,
    patch: Partial<Pick<SegmentItem, 'heading' | 'text' | 'language'>>
  ) => {
    const next = project.segments.map((seg) => {
      if (seg.id !== segId) return seg;
      const nextText = patch.text ?? seg.text;
      const nextLang = patch.language ?? seg.language;
      return {
        ...seg,
        heading: patch.heading !== undefined ? patch.heading : seg.heading,
        text: nextText,
        language: nextLang,
        phoneticText: buildPhoneticText(nextText, nextLang),
        wordCount: countWords(nextText),
        estimatedDurationSec: estimateDurationSeconds(
          nextText,
          nextLang,
          settings.speechRate
        ),
      };
    });
    reindexAndSave(next);
  };

  const handleRedetectAll = () => {
    const next = project.segments.map((seg) => {
      const det = detectLanguage(seg.text);
      return {
        ...seg,
        language: det.language,
        confidence: det.confidence,
        phoneticText: buildPhoneticText(seg.text, det.language),
        estimatedDurationSec: estimateDurationSeconds(
          seg.text,
          det.language,
          settings.speechRate
        ),
      };
    });
    reindexAndSave(next);
  };

  const handleAddSegment = () => {
    const newSeg: SegmentItem = {
      id: `seg_${Date.now().toString(36)}`,
      index: project.segments.length + 1,
      heading: 'New Slide',
      text: 'Barreeffama haaraa asitti galchaa.',
      language: 'om',
      confidence: 1,
      phoneticText: buildPhoneticText('Barreeffama haaraa asitti galchaa.', 'om'),
      wordCount: 4,
      estimatedDurationSec: 2.5,
    };
    reindexAndSave([...project.segments, newSeg]);
  };

  const handleMoveSegment = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= project.segments.length) return;
    const copy = [...project.segments];
    const [removed] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, removed);
    reindexAndSave(copy);
  };

  const handleDeleteSegment = (segId: string) => {
    if (project.segments.length <= 1) return;
    reindexAndSave(project.segments.filter((s) => s.id !== segId));
  };

  const visibleSegments =
    filterLang === 'all'
      ? project.segments
      : project.segments.filter((s) => s.language === filterLang);

  const totalWords = project.segments.reduce((acc, s) => acc + s.wordCount, 0);
  const totalSec = project.segments.reduce(
    (acc, s) => acc + s.estimatedDurationSec + settings.pauseBetweenSegmentsMs / 1000,
    settings.includeTitleCard ? 2.2 : 0
  );

  return (
    <div className="space-y-6">
      {/* Header & Metrics Row */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 flex-1 max-w-2xl">
          <label
            htmlFor="project-title-edit"
            className="block text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            Project Title
          </label>
          <input
            id="project-title-edit"
            type="text"
            value={project.title}
            onChange={(e) => reindexAndSave(project.segments, e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-lg font-bold text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
          />
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{project.sourceFileName}</span>
            <span aria-hidden="true">·</span>
            <span>{project.segments.length} slides</span>
            <span aria-hidden="true">·</span>
            <span>{totalWords} words</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {printSummary.logicalPages} book pages · {printSummary.physicalSheets} A4 sheets · {printSummary.insideMarginMm}mm gutter
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">~{Math.round(totalSec)}s total</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowPrintSetup((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showPrintSetup
                ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>A4 Book Setup</span>
          </button>
          <button
            type="button"
            disabled={docExporting !== null}
            onClick={() => void handleExportAsDocx()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{docExporting === 'docx' ? 'Exporting...' : 'Save Word (.docx)'}</span>
          </button>
          <button
            type="button"
            disabled={docExporting !== null}
            onClick={() => void handleExportAsPdf()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{docExporting === 'pdf' ? 'Exporting...' : 'Save PDF (.pdf)'}</span>
          </button>
          <DocumentFormatMenu
            disabled={docExporting !== null}
            busyLabel={
              docExporting && docExporting !== 'docx' && docExporting !== 'pdf'
                ? `Exporting ${docExporting.toUpperCase()}...`
                : null
            }
            onSelectFormat={handleExportAnyFormat}
            onExportAllFormatsZip={handleExportAllFormatsZip}
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print A4</span>
          </button>
          <button
            type="button"
            onClick={handleRedetectAll}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            Re-detect Languages
          </button>
          <button
            type="button"
            onClick={handleAddSegment}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Slide</span>
          </button>
          {onOpenOromoReader && (
            <button
              type="button"
              onClick={() => onOpenOromoReader(project)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200 whitespace-nowrap shrink-0"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              <span>Afaan Oromoo Reader</span>
            </button>
          )}
          <button
            type="button"
            onClick={onProceedToExport}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
          >
            <span>Open Audio &amp; Video Studio</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {exportError}
        </div>
      )}

      {showPrintSetup && (
        <div className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-1 border-b border-slate-100 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Modify A4 Document for Book Printing
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Re-paginate this A4 file with spine binding gutter, mirrored duplex margins, recto chapter starts, copyright page, or 2-up booklet imposition.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              {printSummary.logicalPages} pages · {printSummary.physicalSheets} A4 sheets · Spine {printSummary.spineWidthMm} mm
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
            <div className="md:col-span-2">
              <label
                htmlFor="script-print-layout-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                A4 Book Imposition Format
              </label>
              <select
                id="script-print-layout-select"
                value={printConfig.layoutMode}
                onChange={(e) =>
                  setPrintConfig((prev) => ({
                    ...prev,
                    layoutMode: e.target.value as BookPrintLayoutMode,
                  }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {BOOK_PRINT_LAYOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="script-print-gutter"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Spine Binding Gutter (mm)
              </label>
              <input
                id="script-print-gutter"
                type="number"
                min={0}
                max={24}
                step={1}
                value={printConfig.bindingGutterMm}
                onChange={(e) =>
                  setPrintConfig((prev) => ({
                    ...prev,
                    bindingGutterMm: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {printConfig.layoutMode === 'a4-booklet-2up' ? (
              <div>
                <label
                  htmlFor="script-print-signatures"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Folding Signatures
                </label>
                <select
                  id="script-print-signatures"
                  value={printConfig.signaturePages}
                  onChange={(e) =>
                    setPrintConfig((prev) => ({
                      ...prev,
                      signaturePages: Number(e.target.value) as 0 | 16 | 32,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value={0}>Whole Booklet (Saddle-Stitch)</option>
                  <option value={16}>16-Page Signatures</option>
                  <option value={32}>32-Page Signatures</option>
                </select>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="script-print-font"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Book Font Size
                </label>
                <select
                  id="script-print-font"
                  value={printConfig.fontSizePt}
                  onChange={(e) =>
                    setPrintConfig((prev) => ({
                      ...prev,
                      fontSizePt: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value={10}>10 pt</option>
                  <option value={11}>11 pt</option>
                  <option value={12}>12 pt</option>
                  <option value={13}>13 pt</option>
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="script-print-imprint"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Publisher / Imprint
              </label>
              <input
                id="script-print-imprint"
                type="text"
                value={printConfig.publisherImprint}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, publisherImprint: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="script-print-edition"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Edition Notice
              </label>
              <input
                id="script-print-edition"
                type="text"
                value={printConfig.editionNotice}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, editionNotice: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="script-print-outer"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Outer Margin (mm)
              </label>
              <input
                id="script-print-outer"
                type="number"
                min={10}
                max={28}
                step={1}
                value={printConfig.outerMarginMm}
                onChange={(e) =>
                  setPrintConfig((prev) => ({
                    ...prev,
                    outerMarginMm: Math.max(10, Math.min(28, Number(e.target.value) || 16)),
                  }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="script-print-isbn"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                ISBN / Ref (Optional)
              </label>
              <input
                id="script-print-isbn"
                type="text"
                value={printConfig.isbnOrCatalog}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, isbnOrCatalog: e.target.value }))
                }
                placeholder="ISBN 978-..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="md:col-span-2 lg:col-span-4 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label
                    htmlFor="script-print-paper-stock"
                    className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Paper Stock (Spine Calculation)
                  </label>
                  <select
                    id="script-print-paper-stock"
                    value={printConfig.paperStock ?? '80gsm-white'}
                    onChange={(e) =>
                      setPrintConfig((prev) => ({
                        ...prev,
                        paperStock: e.target.value as BookPaperStockId,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {BOOK_PAPER_STOCKS.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {printSummary.bindingRecommendation} · {printSummary.spineWidthMm} mm spine
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Wrap cover (3mm bleed): {printSummary.wrapTotalWidthMm} × {printSummary.wrapTotalHeightMm} mm
                    {vectorFontsReady ? ' · Vector Noto Serif + Ethiopic ready' : ''}
                  </div>
                </div>
              </div>
              {Math.abs(printSummary.recommendedGutterMm - printConfig.bindingGutterMm) >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintConfig((prev) => ({
                      ...prev,
                      bindingGutterMm: printSummary.recommendedGutterMm,
                    }))
                  }
                  className="rounded-lg border border-teal-600/40 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap shrink-0"
                >
                  Use Recommended {printSummary.recommendedGutterMm} mm Gutter
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.mirrorMargins}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, mirrorMargins: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Mirror margins for duplex binding</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.rectoChapterStart}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, rectoChapterStart: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Start sections on right-hand page</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.includeRunningHeaders}
                onChange={(e) =>
                  setPrintConfig((prev) => ({
                    ...prev,
                    includeRunningHeaders: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Alternating running headers</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.includeCropMarks}
                onChange={(e) =>
                  setPrintConfig((prev) => ({ ...prev, includeCropMarks: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Trim &amp; fold crop marks</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.includeCopyrightPage}
                onChange={(e) =>
                  setPrintConfig((prev) => ({
                    ...prev,
                    includeCopyrightPage: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Copyright &amp; colophon page</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={docExporting !== null}
              onClick={() => void handleExportAsPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Export Print-Ready Book (.pdf)</span>
            </button>
            <button
              type="button"
              disabled={docExporting !== null}
              onClick={() => void handleExportWrapCoverPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Wrap Cover PDF ({printSummary.spineWidthMm} mm spine)</span>
            </button>
            <button
              type="button"
              disabled={docExporting !== null}
              onClick={() => void handleExportAsDocx()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Export Bound Word (.docx)</span>
            </button>
            <DocumentFormatMenu
              disabled={docExporting !== null}
              onSelectFormat={handleExportAnyFormat}
              onExportAllFormatsZip={handleExportAllFormatsZip}
              buttonLabel="More Formats (EPUB/ODT/RTF/DOC/HTML/MD/TEX)"
              align="left"
            />
            <button
              type="button"
              onClick={() => setPrintConfig(DEFAULT_BOOK_PRINT_CONFIG)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              Reset Defaults
            </button>
          </div>
        </div>
      )}

      {/* Language Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setFilterLang('all')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              filterLang === 'all'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            All Slides ({project.segments.length})
          </button>
          {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[])
            .filter(
              (code) =>
                code === 'om' ||
                code === 'am' ||
                code === 'en' ||
                project.segments.some((s) => s.language === code)
            )
            .map((code) => {
              const count = project.segments.filter((s) => s.language === code).length;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setFilterLang(code)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    filterLang === code
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {LANGUAGE_LABELS[code]} ({count})
                </button>
              );
            })}
        </div>
      </div>

      {/* Segment Rows */}
      <div className="space-y-4">
        {visibleSegments.map((seg) => {
          const realIndex = project.segments.findIndex((s) => s.id === seg.id);
          const isSpeaking = speakingSegmentId === seg.id;

          return (
            <div
              key={seg.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              {/* Segment Top Control Row */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    Slide {String(seg.index).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    /
                  </span>
                  <select
                    aria-label={`Language for slide ${seg.index}`}
                    value={seg.language}
                    onChange={(e) =>
                      handleSegmentChange(seg.id, {
                        language: e.target.value as SupportedLanguage,
                      })
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                      <option key={code} value={code}>
                        {LANGUAGE_LABELS[code]}
                      </option>
                    ))}
                  </select>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {seg.wordCount} words · {seg.estimatedDurationSec}s
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePreviewSegment(seg)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSpeaking
                        ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop Voice</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Speak Slide</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label="Move slide up"
                    disabled={realIndex === 0}
                    onClick={() => handleMoveSegment(realIndex, -1)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move slide down"
                    disabled={realIndex === project.segments.length - 1}
                    onClick={() => handleMoveSegment(realIndex, 1)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete slide"
                    disabled={project.segments.length <= 1}
                    onClick={() => handleDeleteSegment(seg.id)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-35 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Editable Heading & Slide Body */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-8">
                  <input
                    type="text"
                    value={seg.heading ?? ''}
                    onChange={(e) =>
                      handleSegmentChange(seg.id, { heading: e.target.value })
                    }
                    placeholder="Optional section heading"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
                  />
                  <textarea
                    rows={3}
                    value={seg.text}
                    onChange={(e) =>
                      handleSegmentChange(seg.id, { text: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-100"
                  />
                </div>

                {/* Phonetic & Syllable Guide */}
                <div className="flex flex-col justify-between rounded-lg border border-slate-100 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40 lg:col-span-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {seg.language === 'am' || seg.language === 'ti'
                        ? 'Fidel Phonetic Romanization'
                        : seg.language === 'en'
                          ? 'English Speech Text'
                          : `${LANGUAGE_LABELS[seg.language]} Syllable Cadence`}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {seg.phoneticText || '—'}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-slate-200/70 text-xs text-slate-500 dark:border-slate-700/70 dark:text-slate-400 tabular-nums">
                    Detection confidence: {Math.round(seg.confidence * 100)}%
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hidden Print-Only Full A4 Book Output for Browser Native Print-to-PDF */}
      <div
        className="hidden print-only-book"
        style={{
          fontSize: `${printConfig.fontSizePt}pt`,
          lineHeight: String(printConfig.lineHeight),
        }}
      >
        {printConfig.includeCopyrightPage && (
          <div className="print-page-break flex min-h-[245mm] flex-col justify-end py-8 text-xs text-slate-700 space-y-2">
            <p className="font-semibold text-slate-900">{docBook.title}</p>
            {docBook.subtitle && <p>{docBook.subtitle}</p>}
            <p>
              {printConfig.publisherImprint || 'Qubee & Fidel Press'} · Copyright ©{' '}
              {new Date().getFullYear()}
            </p>
            {printConfig.editionNotice && <p>{printConfig.editionNotice}</p>}
            {printConfig.isbnOrCatalog && <p>{printConfig.isbnOrCatalog}</p>}
            <p className="pt-2 text-slate-500">
              Prepared on A4 Paper for Book Printing · Gutter {printConfig.bindingGutterMm}mm · Outer Margin {printConfig.outerMarginMm}mm
            </p>
          </div>
        )}
        {docPages.map((p, pageIdx) => (
          <div key={`${p.pageNumber}-${pageIdx}`} className="print-page-break py-4">
            {printConfig.includeRunningHeaders && p.pageNumber > 1 && (
              <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-1.5 text-[9pt] text-slate-500">
                <span>{docBook.title}</span>
                <span>{p.chapterNumber ? `Section ${p.chapterNumber}` : docBook.genre}</span>
              </div>
            )}
            <div className="space-y-4">
              {p.blocks.map((block, idx) => {
                if (block.type === 'title') {
                  return (
                    <h1 key={idx} className="text-3xl font-bold">
                      {block.text}
                    </h1>
                  );
                }
                if (block.type === 'subtitle') {
                  return (
                    <p key={idx} className="text-lg text-slate-600">
                      {block.text}
                    </p>
                  );
                }
                if (block.type === 'chapter-heading') {
                  return (
                    <h2 key={idx} className="text-2xl font-bold">
                      {block.text}
                    </h2>
                  );
                }
                return (
                  <p key={idx} className="leading-relaxed">
                    {block.text}
                  </p>
                );
              })}
            </div>
            <div className="mt-8 text-center text-xs text-slate-500">
              Page {p.pageNumber} of {docPages.length}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
