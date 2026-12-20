import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileStack, FolderArchive } from 'lucide-react';
import {
  DOCUMENT_EXPORT_FORMATS,
  type DocumentExportFormatId,
  type DocumentExportFormatMeta,
} from '../utils/documentExporters';

interface DocumentFormatMenuProps {
  disabled?: boolean;
  busyLabel?: string | null;
  onSelectFormat: (formatId: DocumentExportFormatId) => void | Promise<void>;
  onExportAllFormatsZip?: () => void | Promise<void>;
  buttonLabel?: string;
  align?: 'left' | 'right';
}

const CATEGORIES: Array<DocumentExportFormatMeta['category']> = [
  'Print & Office',
  'E-Book & Web',
  'Text & Academic',
];

export const DocumentFormatMenu: React.FC<DocumentFormatMenuProps> = ({
  disabled = false,
  busyLabel = null,
  onSelectFormat,
  onExportAllFormatsZip,
  buttonLabel = 'All Formats (14)',
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 transition-colors hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 dark:hover:bg-teal-950/70 whitespace-nowrap shrink-0"
      >
        <FileStack className="h-3.5 w-3.5" />
        <span>{busyLabel || buttonLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-75" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-40 mt-2 w-[330px] sm:w-[420px] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Export Document Format
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {DOCUMENT_EXPORT_FORMATS.length} formats
            </span>
          </div>

          <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
            {CATEGORIES.map((category) => {
              const items = DOCUMENT_EXPORT_FORMATS.filter((f) => f.category === category);
              return (
                <div key={category}>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    {category}
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {items.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        role="menuitem"
                        disabled={disabled}
                        onClick={() => {
                          setOpen(false);
                          void onSelectFormat(fmt.id);
                        }}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-left transition-colors hover:border-teal-500/50 hover:bg-teal-50/60 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-teal-500/40 dark:hover:bg-teal-950/30"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {fmt.label}
                          </div>
                          <div className="line-clamp-1 text-[10px] text-slate-500 dark:text-slate-400">
                            {fmt.description}
                          </div>
                        </div>
                        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {onExportAllFormatsZip && (
            <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  void onExportAllFormatsZip();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <FolderArchive className="h-3.5 w-3.5" />
                <span>Download All {DOCUMENT_EXPORT_FORMATS.length} Formats (.zip Bundle)</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
