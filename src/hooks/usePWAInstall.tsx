import React, { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileCode2,
  Loader2,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { DocumentProject, GeneratedBook } from '../types/studio';
import {
  buildMobilePwaZipBlob,
  buildStandaloneMobileAppHtml,
} from '../utils/mobilePackageBuilder';
import {
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

interface PWAInstallButtonProps {
  books?: GeneratedBook[];
  projects?: DocumentProject[];
  onSavedToLocalStore?: () => void;
  variant?: 'sidebar' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  books = [],
  projects = [],
  onSavedToLocalStore,
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState<'html' | 'zip' | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

  if (isInstalled && !modalOpen) {
    return null;
  }

  const liveUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-pre-y656nznhc4c5w5wq4dorto-955023450528.europe-west2.run.app';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(liveUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setDownloadStatus(`Copy this link into your phone browser: ${liveUrl}`);
    }
  };

  const handleDownloadOfflineHtml = async () => {
    setDownloadBusy('html');
    setDownloadStatus(null);
    try {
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
      onSavedToLocalStore?.();
      triggerLocalFileDownload(blob, fileName);
      setDownloadStatus(
        'Sent qubee-fidel-mobile-reader.html to your Downloads folder. Tap it on your phone to open anytime.'
      );
    } catch (err) {
      setDownloadStatus(
        err instanceof Error ? err.message : 'Could not build offline mobile file.'
      );
    } finally {
      setDownloadBusy(null);
    }
  };

  const handleDownloadPwaZip = async () => {
    setDownloadBusy('zip');
    setDownloadStatus(null);
    try {
      const zipBlob = await buildMobilePwaZipBlob(books, projects, liveUrl);
      const fileName = 'qubee-fidel-mobile-pwa-package.zip';
      await saveExportedFileToLocalStore({
        title: 'Complete Mobile PWA Bundle (.zip)',
        fileName,
        kind: 'mobile-app',
        mimeType: 'application/zip',
        blob: zipBlob,
      });
      onSavedToLocalStore?.();
      triggerLocalFileDownload(zipBlob, fileName);
      setDownloadStatus(
        'Sent qubee-fidel-mobile-pwa-package.zip to your Downloads folder.'
      );
    } catch (err) {
      setDownloadStatus(
        err instanceof Error ? err.message : 'Could not package mobile PWA ZIP.'
      );
    } finally {
      setDownloadBusy(null);
    }
  };

  const handlePrimaryTrigger = () => {
    if (isInstallable) {
      void install().then((accepted) => {
        if (!accepted) setModalOpen(true);
      });
      return;
    }
    setModalOpen(true);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-teal-600/30 bg-teal-50/80 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-200 dark:hover:bg-teal-900/60"
        >
          <span className="inline-flex items-center gap-2">
            <Smartphone className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>Install / Send Mobile File</span>
          </span>
          <Download className="h-3.5 w-3.5 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handlePrimaryTrigger}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <Smartphone className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
          <span className="hidden sm:inline">
            {isInstallable ? 'Install App' : 'Mobile App File'}
          </span>
          <span className="sm:hidden">Install</span>
        </button>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-install-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
              <div>
                <h2
                  id="mobile-install-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Install on Mobile Phone &amp; Download Portable App
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add Qubee &amp; Fidel Studio to your phone home screen or download an offline mobile reader file.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close mobile install dialog"
                onClick={() => setModalOpen(false)}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Download className="h-4 w-4" />
                  <span>Install Home Screen App Now</span>
                </button>
              )}

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  1. Download Installable Files to Phone
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Resend or download a self-contained mobile app file directly to your device&apos;s Downloads folder.
                </p>
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={downloadBusy !== null}
                    onClick={() => void handleDownloadOfflineHtml()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                  >
                    {downloadBusy === 'html' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileCode2 className="h-4 w-4" />
                    )}
                    <span>Download Offline App (.html)</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadBusy !== null}
                    onClick={() => void handleDownloadPwaZip()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {downloadBusy === 'zip' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                    <span>Download PWA Bundle (.zip)</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    2. Direct Mobile Browser Install
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy App Link</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {isIOS ? (
                    <p>
                      <strong>iPhone / iPad Safari:</strong> Tap the <strong>Share</strong> icon in Safari, then choose <strong>Add to Home Screen</strong>.
                    </p>
                  ) : isAndroid ? (
                    <p>
                      <strong>Android Chrome / Edge:</strong> Open this URL directly in Chrome, tap the <strong>3-dot menu</strong>, and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </p>
                  ) : (
                    <>
                      <p>
                        <strong>Android Chrome:</strong> Open the copied link in Chrome, tap Menu (3 dots) -&gt; <strong>Install app</strong>.
                      </p>
                      <p>
                        <strong>iPhone / iPad Safari:</strong> Open the copied link in Safari, tap Share -&gt; <strong>Add to Home Screen</strong>.
                      </p>
                    </>
                  )}
                </div>
              </div>

              {downloadStatus && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {downloadStatus}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-600 bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode · Local library, cached audio, and OS voices stay ready.</span>
    </div>
  );
};
