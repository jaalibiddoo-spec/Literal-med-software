import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  History,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildLabInterpretationPdfBlob,
  type LabAnalyteFlag,
  type LabInterpretationReport,
} from '../utils/labReportPdf';

interface SavedLabHistoryItem {
  id: string;
  fileName: string;
  analyzedAt: string;
  language: string;
  clinicalContext: string;
  report: LabInterpretationReport;
}

const HISTORY_STORAGE_KEY = 'qubee_fidel_lab_interpreter_history_v1';
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function loadHistory(): SavedLabHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is SavedLabHistoryItem =>
            Boolean(x) &&
            typeof x === 'object' &&
            typeof x.id === 'string' &&
            Boolean(x.report) &&
            typeof x.report === 'object'
        )
      : [];
  } catch {
    return [];
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function flagBadgeClass(flag: LabAnalyteFlag): string {
  if (flag === 'Critical Low' || flag === 'Critical High') {
    return 'bg-red-600 text-white';
  }
  if (flag === 'Low' || flag === 'High' || flag === 'Abnormal') {
    return 'bg-amber-500/20 text-amber-800 border border-amber-400/50 dark:text-amber-300';
  }
  if (flag === 'Normal') {
    return 'bg-teal-600/15 text-teal-800 border border-teal-500/30 dark:text-teal-300';
  }
  return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

function statusBannerClass(status: LabInterpretationReport['overallStatus']): string {
  if (status.startsWith('Critical')) {
    return 'border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200';
  }
  if (status.startsWith('Abnormal')) {
    return 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200';
  }
  if (status.startsWith('Borderline')) {
    return 'border-yellow-300 bg-yellow-50 text-yellow-950 dark:border-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-200';
  }
  return 'border-teal-300 bg-teal-50 text-teal-950 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200';
}

export function LabInterpreterPanel() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [clinicalContext, setClinicalContext] = useState('');
  const [outputLanguage, setOutputLanguage] = useState('English');
  const [isDragging, setIsDragging] = useState(false);

  const [isInterpreting, setIsInterpreting] = useState(false);
  const [isBuildingPdf, setIsBuildingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeItem, setActiveItem] = useState<SavedLabHistoryItem | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState('lab-interpretation.pdf');
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [viewMode, setViewMode] = useState<'evidence' | 'pdf'>('pdf');
  const [history, setHistory] = useState<SavedLabHistoryItem[]>(loadHistory);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    return () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    };
  }, [filePreviewUrl]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const handleFilePicked = (file: File) => {
    setErrorMsg(null);
    const mime = file.type.toLowerCase();
    const isPdfByExt = file.name.toLowerCase().endsWith('.pdf');
    if (!ALLOWED_TYPES.has(mime) && !isPdfByExt) {
      setErrorMsg('Please upload a PNG, JPG, WebP image or a PDF laboratory report.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('File exceeds the 15 MB limit. Please upload a smaller scan or PDF.');
      return;
    }
    setSelectedFile(file);
    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    if (mime.startsWith('image/')) {
      setFilePreviewUrl(URL.createObjectURL(file));
    } else {
      setFilePreviewUrl(null);
    }
  };

  const buildAndPresentPdf = async (item: SavedLabHistoryItem) => {
    setIsBuildingPdf(true);
    try {
      const built = await buildLabInterpretationPdfBlob(item.report, {
        fileName: item.fileName,
        analyzedAt: item.analyzedAt,
        language: item.language,
        clinicalContext: item.clinicalContext,
      });
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(built.blob);
      });
      setPdfFileName(built.fileName);
      setPdfPageCount(built.pageCount);
      setViewMode('pdf');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `Could not generate PDF: ${err.message}` : 'Could not generate PDF.'
      );
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const handleInterpret = async () => {
    if (!selectedFile) {
      setErrorMsg('Select a laboratory result image or PDF first.');
      return;
    }
    setErrorMsg(null);
    setIsInterpreting(true);
    try {
      const dataUrl = await fileToDataUrl(selectedFile);
      const mimeType =
        selectedFile.type && ALLOWED_TYPES.has(selectedFile.type.toLowerCase())
          ? selectedFile.type.toLowerCase()
          : 'application/pdf';

      const resp = await fetch('/api/medical/interpret-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType,
          base64Data: dataUrl,
          fileName: selectedFile.name,
          clinicalContext: clinicalContext.trim(),
          language: outputLanguage,
        }),
      });

      const json = (await resp.json()) as {
        ok?: boolean;
        analyzedAt?: string;
        fileName?: string;
        interpretation?: LabInterpretationReport;
        error?: string;
      };

      if (!resp.ok || !json.ok || !json.interpretation) {
        throw new Error(json.error || 'Could not interpret the uploaded laboratory result.');
      }

      const item: SavedLabHistoryItem = {
        id: `lab_${Date.now().toString(36)}`,
        fileName: json.fileName || selectedFile.name,
        analyzedAt: json.analyzedAt || new Date().toISOString(),
        language: outputLanguage,
        clinicalContext: clinicalContext.trim(),
        report: json.interpretation,
      };

      setActiveItem(item);
      setHistory((prev) => [item, ...prev.slice(0, 19)]);
      await buildAndPresentPdf(item);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Interpretation failed.');
    } finally {
      setIsInterpreting(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!pdfUrl) return;
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = pdfFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6">
      {/* Upload & Context Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileText className="h-4 w-4 text-teal-600" />
            <span>Laboratory Result Interpreter (Image / PDF → Evidence-Based PDF Report)</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Upload a photo, scan, or PDF of any lab report (CBC, BMP/CMP, LFT, lipid, thyroid,
            HbA1c, urinalysis, coagulation, microbiology). Values are transcribed accurately,
            interpreted using established clinical guidelines, and presented immediately as a
            downloadable multi-page PDF.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFilePicked(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`flex min-h-[170px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed p-5 text-center transition ${
              isDragging
                ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/20'
                : 'border-slate-300 bg-slate-50/70 hover:border-teal-500 dark:border-slate-700 dark:bg-slate-950/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFilePicked(picked);
                e.target.value = '';
              }}
            />
            {selectedFile ? (
              <div className="flex w-full flex-col items-center gap-2">
                {filePreviewUrl ? (
                  <img
                    src={filePreviewUrl}
                    alt="Uploaded lab report preview"
                    className="max-h-36 rounded-lg border border-slate-200 object-contain dark:border-slate-700"
                  />
                ) : (
                  <div className="flex items-center gap-2 rounded-xl bg-teal-700/10 px-4 py-3 text-teal-800 dark:text-teal-300">
                    <FileText className="h-6 w-6" />
                    <span className="font-mono text-xs font-semibold">PDF Document</span>
                  </div>
                )}
                <div className="text-xs font-semibold text-slate-900 dark:text-white break-all">
                  {selectedFile.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {(selectedFile.size / 1024).toFixed(0)} KB · Click or drop another file to replace
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
                  <FileImage className="h-7 w-7" />
                  <Upload className="h-5 w-5" />
                  <FileText className="h-7 w-7" />
                </div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Drop laboratory report Image or PDF here, or click to browse
                </div>
                <div className="text-[11px] text-slate-500">
                  Supports PNG, JPG, WebP, and PDF up to 15 MB · Not stored on server
                </div>
              </>
            )}
          </div>

          {/* Optional Clinical Context */}
          <div className="flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Optional De-Identified Clinical Context
                </span>
                <textarea
                  value={clinicalContext}
                  onChange={(e) => setClinicalContext(e.target.value)}
                  rows={4}
                  placeholder="e.g. 32F, 24 weeks pregnant, fasting sample, mild fatigue, taking iron & prenatal vitamins. (Avoid entering full name or national ID.)"
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Report &amp; PDF Output Language
                </span>
                <select
                  value={outputLanguage}
                  onChange={(e) => setOutputLanguage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="English">English</option>
                  <option value="Afaan Oromoo">Afaan Oromoo</option>
                  <option value="Amharic (አማርኛ)">Amharic (አማርኛ)</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              disabled={!selectedFile || isInterpreting || isBuildingPdf}
              onClick={() => void handleInterpret()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:opacity-50"
            >
              {isInterpreting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Interpreting Lab Report...</span>
                </>
              ) : isBuildingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating Presentation PDF...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Interpret &amp; Present as PDF</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Active Interpretation & Presented PDF */}
      {activeItem && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="space-y-0.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                {activeItem.fileName} · {new Date(activeItem.analyzedAt).toLocaleString()}
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {activeItem.report.reportTitle}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'pdf'
                    ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                PDF Presentation {pdfPageCount ? `(${pdfPageCount}p)` : ''}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('evidence')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'evidence'
                    ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                Interactive View
              </button>
              <button
                type="button"
                disabled={!pdfUrl || isBuildingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>

          {/* Triage Banner */}
          <div className={`rounded-xl border px-4 py-3 text-xs ${statusBannerClass(activeItem.report.overallStatus)}`}>
            <div className="font-bold uppercase tracking-wider">
              Overall Status: {activeItem.report.overallStatus}
            </div>
            <div className="mt-0.5">{activeItem.report.specimenAndDate}</div>
          </div>

          {activeItem.report.criticalAlerts.length > 0 && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200 space-y-1">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
                <ShieldAlert className="h-4 w-4" />
                <span>Critical / Urgent Alerts</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 font-medium">
                {activeItem.report.criticalAlerts.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {viewMode === 'pdf' ? (
            pdfUrl ? (
              <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-950">
                <iframe
                  title="Evidence-based laboratory report PDF presentation"
                  src={pdfUrl}
                  className="h-[680px] w-full"
                />
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                <span>Preparing PDF presentation...</span>
              </div>
            )
          ) : (
            <div className="space-y-5">
              {/* Executive Summary */}
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Executive Clinical Summary
                </h4>
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {activeItem.report.executiveSummary}
                </p>
              </div>

              {/* Analytes Table */}
              {activeItem.report.analytes.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Extracted Analytes ({activeItem.report.analytes.length})
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-white">
                        <tr>
                          <th className="px-3 py-2">Test / Panel</th>
                          <th className="px-3 py-2">Result</th>
                          <th className="px-3 py-2">Ref. Range</th>
                          <th className="px-3 py-2">Flag</th>
                          <th className="px-3 py-2">Clinical Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {activeItem.report.analytes.map((row, i) => (
                          <tr key={`${row.name}-${i}`} className="bg-white dark:bg-slate-950/30">
                            <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                              <div>{row.name}</div>
                              {row.panel && (
                                <div className="text-[10px] font-normal text-slate-500">{row.panel}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap">
                              {row.value} {row.unit}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {row.referenceRange || 'Not shown'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${flagBadgeClass(row.flag)}`}>
                                {row.flag}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                              {row.clinicalMeaning}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* System Interpretations */}
              {activeItem.report.systemInterpretations.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Evidence-Based System Interpretation
                  </h4>
                  <div className="grid gap-3 md:grid-cols-2">
                    {activeItem.report.systemInterpretations.map((sys) => (
                      <div
                        key={sys.system}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 space-y-1.5"
                      >
                        <div className="text-xs font-bold text-teal-700 dark:text-teal-400">
                          {sys.system}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {sys.patternSummary}
                        </p>
                        {sys.differentialConsiderations.length > 0 && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            <strong>Differentials:</strong> {sys.differentialConsiderations.join(' · ')}
                          </div>
                        )}
                        <div className="text-[11px] italic text-amber-700 dark:text-amber-400">
                          Guideline Basis: {sys.guidelineBasis}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Next Steps, Limitations, References */}
              <div className="grid gap-4 md:grid-cols-2">
                {activeItem.report.recommendedNextSteps.length > 0 && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-800 dark:bg-teal-950/20 space-y-1.5">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Recommended Follow-Up</span>
                    </h4>
                    <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {activeItem.report.recommendedNextSteps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {activeItem.report.preAnalyticalAndLimitations.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-800 dark:bg-amber-950/20 space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      Pre-Analytical Factors &amp; Limitations
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {activeItem.report.preAnalyticalAndLimitations.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {activeItem.report.references.length > 0 && (
                <div className="space-y-1">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Guideline &amp; Reference Basis
                  </h4>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] italic text-slate-600 dark:text-slate-400">
                    {activeItem.report.references.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Saved Local History */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <History className="h-3.5 w-3.5 text-teal-600" />
            <span>Saved Lab Interpretation Reports ({history.length})</span>
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-xl border p-3.5 text-xs ${
                  activeItem?.id === item.id
                    ? 'border-amber-500 bg-amber-50/50 dark:border-amber-400 dark:bg-amber-950/20'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                    {item.report.reportTitle}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {item.fileName} · {new Date(item.analyzedAt).toLocaleDateString()}
                  </div>
                  <div className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-400">
                    {item.report.overallStatus}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveItem(item);
                      void buildAndPresentPdf(item);
                    }}
                    className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    Open PDF Report
                  </button>
                  <button
                    type="button"
                    aria-label="Delete saved lab report"
                    onClick={() => {
                      setHistory((prev) => prev.filter((x) => x.id !== item.id));
                      if (activeItem?.id === item.id) {
                        setActiveItem(null);
                        setPdfUrl((prev) => {
                          if (prev) URL.revokeObjectURL(prev);
                          return null;
                        });
                      }
                    }}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
