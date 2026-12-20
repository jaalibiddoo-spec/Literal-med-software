import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Download,
  Play,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Cloud,
  FileText,
  BookOpen,
  Sparkles,
  Square,
  HardDrive,
  Share2,
  RefreshCw,
} from 'lucide-react';
import type {
  ExportSettings,
  GeminiVoiceName,
  GeneratedBook,
  NarratorPersonaId,
  NarratorVideoMeta,
} from '../types/studio';
import {
  DEFAULT_OROMO_NARRATOR_SCRIPT,
  DEFAULT_OROMO_NARRATOR_TITLE,
  NARRATOR_PERSONAS,
  deleteNarratorVideoFromLibrary,
  ensureSafeVideoFileName,
  getNarratorVideoBlob,
  renderAndSaveOromoNarratorVideo,
} from '../utils/narratorVideoLibrary';
import { formatAudioClock } from '../utils/audioEngine';
import { canShareBlobFile, triggerLocalFileDownload } from '../utils/localArchive';
import {
  deleteCloudNarratorVideo,
  syncNarratorVideoMetaToCloud,
} from '../utils/firebaseSync';
import { NativeSpeakerPicker } from './NativeSpeakerPicker';
import {
  getDefaultNativeSpeaker,
  type NativeSpeakerProfile,
} from '../utils/nativeSpeakers';

export interface NarratorVideoSourcePreset {
  bookId: string;
  bookTitle: string;
  chapterNumber: number;
  title: string;
  scriptText: string;
  nonce: number;
}

interface NarratorVideoLibraryViewProps {
  books: GeneratedBook[];
  videos: NarratorVideoMeta[];
  settings: ExportSettings;
  cloudUser?: { uid: string; displayName?: string | null } | null;
  sourcePreset?: NarratorVideoSourcePreset | null;
  onClearSourcePreset?: () => void;
  onRefreshLibrary: () => Promise<void> | void;
  onSavedToLocalStore?: () => void;
}

const VOICE_OPTIONS: Array<{ id: GeminiVoiceName; label: string }> = [
  { id: 'Charon', label: 'Charon (Warm Deep Male)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Epic Male)' },
  { id: 'Puck', label: 'Puck (Youthful Expressive)' },
  { id: 'Kore', label: 'Kore (Clear Warm Female)' },
  { id: 'Zephyr', label: 'Zephyr (Gentle Literary Female)' },
];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const NarratorVideoLibraryView: React.FC<NarratorVideoLibraryViewProps> = ({
  books,
  videos,
  settings,
  cloudUser,
  sourcePreset,
  onClearSourcePreset,
  onRefreshLibrary,
  onSavedToLocalStore,
}) => {
  const [personaId, setPersonaId] = useState<NarratorPersonaId>('male-odaa');
  const [voiceName, setVoiceName] = useState<GeminiVoiceName>('Charon');
  const [nativeSpeaker, setNativeSpeaker] = useState<NativeSpeakerProfile>(() =>
    getDefaultNativeSpeaker('om')
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [preferOfflineVoice, setPreferOfflineVoice] = useState<boolean>(false);

  const [sourceMode, setSourceMode] = useState<'starter' | 'book' | 'custom'>('starter');
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [selectedChapterIdx, setSelectedChapterIdx] = useState<number>(0);

  const [title, setTitle] = useState<string>(DEFAULT_OROMO_NARRATOR_TITLE);
  const [scriptText, setScriptText] = useState<string>(DEFAULT_OROMO_NARRATOR_SCRIPT);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressLabel, setProgressLabel] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [featuredVideo, setFeaturedVideo] = useState<NarratorVideoMeta | null>(null);
  const [featuredUrl, setFeaturedUrl] = useState<string | null>(null);
  const [localBlobUrls, setLocalBlobUrls] = useState<Record<string, string>>({});
  const [busyDownloadId, setBusyDownloadId] = useState<string | null>(null);
  const [regeneratingCardId, setRegeneratingCardId] = useState<string | null>(null);
  const localBlobUrlsRef = useRef<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );

  // Sync preset when user jumps from AI Book Writer -> Narrator Video
  useEffect(() => {
    if (!sourcePreset) return;
    setSourceMode('book');
    setSelectedBookId(sourcePreset.bookId);
    setSelectedChapterIdx(Math.max(0, sourcePreset.chapterNumber - 1));
    setTitle(sourcePreset.title);
    setScriptText(sourcePreset.scriptText);
    setStatusMessage(
      `Loaded "${sourcePreset.title}" from your book. Click Generate & Save Narrator Video below.`
    );
    onClearSourcePreset?.();
  }, [sourcePreset, onClearSourcePreset]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
      for (const url of Object.values(localBlobUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      localBlobUrlsRef.current = {};
    };
  }, []);

  // Pre-build native download object URLs for all local videos so clicking Download keeps the browser user gesture intact
  useEffect(() => {
    let cancelled = false;
    const syncBlobUrls = async () => {
      const activeIds = new Set(videos.filter((v) => v.hasLocalBlob).map((v) => v.id));
      const next: Record<string, string> = { ...localBlobUrlsRef.current };
      let changed = false;

      // Revoke URLs for removed videos
      for (const id of Object.keys(next)) {
        if (!activeIds.has(id)) {
          URL.revokeObjectURL(next[id]);
          delete next[id];
          changed = true;
        }
      }

      // Create URLs for new local videos
      for (const v of videos) {
        if (!v.hasLocalBlob || next[v.id]) continue;
        const blob = await getNarratorVideoBlob(v.id);
        if (cancelled) return;
        if (blob && blob.size > 0) {
          next[v.id] = URL.createObjectURL(blob);
          changed = true;
        }
      }

      if (!cancelled && changed) {
        localBlobUrlsRef.current = next;
        setLocalBlobUrls(next);
      }
    };
    void syncBlobUrls();
    return () => {
      cancelled = true;
    };
  }, [videos]);

  // Automatically pick newest local video if none featured yet
  useEffect(() => {
    if (featuredVideo || videos.length === 0) return;
    const firstLocal = videos.find((v) => v.hasLocalBlob);
    if (firstLocal) {
      void loadVideoIntoPlayer(firstLocal);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos]);

  const loadVideoIntoPlayer = async (meta: NarratorVideoMeta) => {
    setErrorMessage(null);
    const blob = await getNarratorVideoBlob(meta.id);
    if (!blob) {
      setErrorMessage(
        'This video record is synced from another device. Generate it here to store a playable local file.'
      );
      return;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    const url = URL.createObjectURL(blob);
    activeUrlRef.current = url;
    setFeaturedUrl(url);
    setFeaturedVideo(meta);
  };

  const applyBookChapterScript = (book: GeneratedBook | null, chIdx: number) => {
    if (!book) return;
    const ch = book.chapters[chIdx] ?? book.chapters[0];
    if (!ch) return;
    const paragraphs = ch.sections.flatMap((s) => s.paragraphs).filter(Boolean);
    const excerpt = paragraphs.slice(0, 6).join('\n\n');
    setTitle(`${book.title} — Boqonnaa ${ch.chapterNumber}`);
    setScriptText(excerpt);
  };

  const handleSelectPersona = (nextId: NarratorPersonaId) => {
    setPersonaId(nextId);
    setVoiceName(NARRATOR_PERSONAS[nextId].defaultVoice);
  };

  const handleGenerate = async (overrideTitle?: string, overrideScript?: string) => {
    if (isGenerating) return;
    setErrorMessage(null);
    setStatusMessage(null);

    const targetTitle = (overrideTitle ?? title).trim() || DEFAULT_OROMO_NARRATOR_TITLE;
    const targetScript = (overrideScript ?? scriptText).trim();
    if (!targetScript) {
      setErrorMessage('Enter Afaan Oromoo script text before generating a narrator video.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setProgressPct(4);
    setProgressLabel('Starting Afaan Oromoo Narrator Studio...');

    try {
      const { meta, videoBlob } = await renderAndSaveOromoNarratorVideo({
        title: targetTitle,
        scriptText: targetScript,
        personaId,
        voiceName: nativeSpeaker.voiceName || voiceName,
        nativeSpeaker,
        aspectRatio,
        preferOfflineVoice,
        language: 'om',
        sourceBookId: sourceMode === 'book' && selectedBook ? selectedBook.id : undefined,
        sourceBookTitle: sourceMode === 'book' && selectedBook ? selectedBook.title : undefined,
        chapterNumber:
          sourceMode === 'book' && selectedBook
            ? selectedBook.chapters[selectedChapterIdx]?.chapterNumber ?? 1
            : undefined,
        baseSettings: settings,
        onProgress: (pct, lbl) => {
          setProgressPct(pct);
          setProgressLabel(lbl);
        },
        abortSignal: controller.signal,
      });

      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(videoBlob);
      activeUrlRef.current = nextUrl;
      setFeaturedUrl(nextUrl);
      setFeaturedVideo(meta);

      // Keep local download URL map fresh immediately
      const prevCardUrl = localBlobUrlsRef.current[meta.id];
      if (prevCardUrl) URL.revokeObjectURL(prevCardUrl);
      const nextMap = { ...localBlobUrlsRef.current, [meta.id]: URL.createObjectURL(videoBlob) };
      localBlobUrlsRef.current = nextMap;
      setLocalBlobUrls(nextMap);

      let cloudNote = '';
      if (cloudUser?.uid) {
        try {
          await syncNarratorVideoMetaToCloud(cloudUser.uid, meta);
          cloudNote = ' Metadata synced to Cloud Library.';
        } catch {
          cloudNote = ' Saved locally (cloud metadata sync unavailable).';
        }
      }

      onSavedToLocalStore?.();
      await onRefreshLibrary();
      setStatusMessage(
        `Saved "${meta.fileName}" (${formatFileSize(meta.sizeBytes)}) to your Narrator Video Library and Saved Exports — ready to download!${cloudNote}`
      );
    } catch (err) {
      if (controller.signal.aborted) {
        setStatusMessage('Narrator video generation cancelled.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to generate narrator video.'
        );
      }
    } finally {
      setIsGenerating(false);
      setProgressPct(0);
      setProgressLabel('');
      abortRef.current = null;
    }
  };

  const handleDownloadVideo = async (meta: NarratorVideoMeta) => {
    setBusyDownloadId(meta.id);
    setErrorMessage(null);
    try {
      const safeName = ensureSafeVideoFileName(meta.fileName, meta.mimeType);
      const blob = await getNarratorVideoBlob(meta.id);
      if (!blob || blob.size === 0) {
        setErrorMessage('Video file is not stored on this device yet. Use Render & Download to rebuild it here.');
        return;
      }
      triggerLocalFileDownload(blob, safeName);
      setStatusMessage(`Download started: ${safeName}`);
    } finally {
      setBusyDownloadId(null);
    }
  };

  const handleShareVideoFile = async (meta: NarratorVideoMeta) => {
    setErrorMessage(null);
    const safeName = ensureSafeVideoFileName(meta.fileName, meta.mimeType);
    const blob = await getNarratorVideoBlob(meta.id);
    if (!blob || blob.size === 0) {
      setErrorMessage('Video file is not stored on this device yet.');
      return;
    }
    const file = new File([blob], safeName, { type: blob.type || meta.mimeType || 'video/mp4' });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: meta.title, files: [file] });
        setStatusMessage(`Shared "${safeName}".`);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    triggerLocalFileDownload(blob, safeName);
    setStatusMessage(`Download started: ${safeName}`);
  };

  const handleRegenerateAndDownload = async (meta: NarratorVideoMeta) => {
    if (isGenerating || regeneratingCardId) return;
    setErrorMessage(null);
    setStatusMessage(null);
    const script = (meta.scriptPreview || '').trim();
    if (!script) {
      setErrorMessage('No saved script preview is available for this video record.');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setRegeneratingCardId(meta.id);
    setIsGenerating(true);
    setProgressPct(4);
    setProgressLabel(`Rebuilding "${meta.title}" for download...`);
    try {
      const { meta: savedMeta, videoBlob } = await renderAndSaveOromoNarratorVideo({
        overrideId: meta.id,
        title: meta.title,
        scriptText: script,
        personaId: meta.narratorPersona,
        voiceName: (meta.voiceName as GeminiVoiceName) || NARRATOR_PERSONAS[meta.narratorPersona].defaultVoice,
        aspectRatio: meta.aspectRatio,
        preferOfflineVoice,
        language: meta.language || 'om',
        sourceBookId: meta.sourceBookId,
        sourceBookTitle: meta.sourceBookTitle,
        chapterNumber: meta.chapterNumber,
        baseSettings: settings,
        onProgress: (pct, lbl) => {
          setProgressPct(pct);
          setProgressLabel(lbl);
        },
        abortSignal: controller.signal,
      });

      if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
      const nextUrl = URL.createObjectURL(videoBlob);
      activeUrlRef.current = nextUrl;
      setFeaturedUrl(nextUrl);
      setFeaturedVideo(savedMeta);

      const prevCardUrl = localBlobUrlsRef.current[savedMeta.id];
      if (prevCardUrl) URL.revokeObjectURL(prevCardUrl);
      const nextMap = { ...localBlobUrlsRef.current, [savedMeta.id]: URL.createObjectURL(videoBlob) };
      localBlobUrlsRef.current = nextMap;
      setLocalBlobUrls(nextMap);

      onSavedToLocalStore?.();
      await onRefreshLibrary();
      triggerLocalFileDownload(videoBlob, savedMeta.fileName);
      setStatusMessage(
        `Ready & download started: "${savedMeta.fileName}" (${formatFileSize(savedMeta.sizeBytes)}).`
      );
    } catch (err) {
      if (controller.signal.aborted) {
        setStatusMessage('Video rebuild cancelled.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to rebuild narrator video for download.'
        );
      }
    } finally {
      setRegeneratingCardId(null);
      setIsGenerating(false);
      setProgressPct(0);
      setProgressLabel('');
      abortRef.current = null;
    }
  };

  const handleDownloadSubtitle = (meta: NarratorVideoMeta, format: 'srt' | 'vtt') => {
    const text = format === 'srt' ? meta.srtText : meta.vttText;
    if (!text) return;
    const base = meta.fileName.replace(/\.[^.]+$/, '');
    const blob = new Blob([text], {
      type: format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8',
    });
    triggerLocalFileDownload(blob, `${base}.${format}`);
  };

  const handleDeleteVideo = async (meta: NarratorVideoMeta) => {
    setErrorMessage(null);
    try {
      if (meta.hasLocalBlob) {
        await deleteNarratorVideoFromLibrary(meta.id);
      }
      if (cloudUser?.uid && (meta.cloudSynced || meta.ownerId === cloudUser.uid)) {
        try {
          await deleteCloudNarratorVideo(cloudUser.uid, meta.id);
        } catch {
          // ignore if cloud metadata didn't exist
        }
      }
      if (featuredVideo?.id === meta.id) {
        if (activeUrlRef.current) {
          URL.revokeObjectURL(activeUrlRef.current);
          activeUrlRef.current = null;
        }
        setFeaturedVideo(null);
        setFeaturedUrl(null);
      }
      await onRefreshLibrary();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to remove narrator video.'
      );
    }
  };

  const localCount = videos.filter((v) => v.hasLocalBlob).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Afaan Oromoo Narrator Video Library
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Generate studio narrator videos spoken in Afaan Oromoo with synced Qubee subtitles, ready to download in MP4/WebM and automatically saved to this dedicated library.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium dark:border-slate-800 dark:bg-slate-900">
            <HardDrive className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>{localCount} Local Video{localCount === 1 ? '' : 's'}</span>
          </span>
          {cloudUser && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
              <Cloud className="h-3.5 w-3.5" />
              <span>Metadata Cloud Sync On</span>
            </span>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>{statusMessage}</span>
          </div>
          {featuredVideo && featuredUrl && (
            <a
              href={featuredUrl}
              download={ensureSafeVideoFileName(featuredVideo.fileName, featuredVideo.mimeType)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Video</span>
            </a>
          )}
        </div>
      )}

      {/* Top Grid: Studio Creator + Featured Download Player */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Creator Panel */}
        <section className="lg:col-span-7 space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Choose Studio Narrator
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['male-odaa', 'female-birraa'] as const).map((id) => {
                const persona = NARRATOR_PERSONAS[id];
                const active = personaId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectPersona(id)}
                    className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600/30 dark:border-teal-500 dark:bg-teal-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <img
                      src={persona.portraitUrl}
                      alt={`${persona.name} Afaan Oromoo studio narrator`}
                      className="h-16 w-20 rounded-lg object-cover object-top shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {persona.name}
                      </div>
                      <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                        {id === 'male-odaa' ? 'Odaa Studio' : 'Birraa Studio'}
                      </div>
                      <p className="line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {persona.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="pt-2">
              <NativeSpeakerPicker
                language="om"
                selectedSpeakerId={nativeSpeaker.id}
                onSelectSpeaker={(sp) => {
                  setNativeSpeaker(sp);
                  setVoiceName(sp.voiceName);
                }}
              />
            </div>
          </div>

          {/* Source Switcher */}
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Narration Source
              </span>
              <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(
                  [
                    { id: 'starter', label: 'Afaan Oromoo Starter' },
                    { id: 'book', label: 'From Book' },
                    { id: 'custom', label: 'Custom Script' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSourceMode(opt.id);
                      if (opt.id === 'starter') {
                        setTitle(DEFAULT_OROMO_NARRATOR_TITLE);
                        setScriptText(DEFAULT_OROMO_NARRATOR_SCRIPT);
                      } else if (opt.id === 'book' && selectedBook) {
                        applyBookChapterScript(selectedBook, selectedChapterIdx);
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      sourceMode === opt.id
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {sourceMode === 'book' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {books.length === 0 ? (
                  <p className="col-span-2 text-xs text-slate-500 dark:text-slate-400">
                    No generated or uploaded books yet. Use the Afaan Oromoo Starter or generate a book first.
                  </p>
                ) : (
                  <>
                    <select
                      aria-label="Choose book for narrator video"
                      value={selectedBook?.id ?? ''}
                      onChange={(e) => {
                        const bId = e.target.value;
                        setSelectedBookId(bId);
                        setSelectedChapterIdx(0);
                        const next = books.find((b) => b.id === bId) ?? null;
                        applyBookChapterScript(next, 0);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Choose chapter for narrator video"
                      value={selectedChapterIdx}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        setSelectedChapterIdx(idx);
                        applyBookChapterScript(selectedBook, idx);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {(selectedBook?.chapters ?? []).map((ch, idx) => (
                        <option key={ch.chapterNumber} value={idx}>
                          Chapter {ch.chapterNumber}: {ch.chapterTitle}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Video title (Afaan Oromoo)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <textarea
                rows={5}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder="Barreeffama Afaan Oromoo asitti barreessi..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Voice
                </span>
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as GeminiVoiceName)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Format / Frame
                </span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="16:9">16:9 YouTube / Desktop (1280×720)</option>
                  <option value="9:16">9:16 Shorts / Mobile (720×1280)</option>
                </select>
              </label>

              <label className="flex items-end pb-2">
                <span className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferOfflineVoice}
                    onChange={(e) => setPreferOfflineVoice(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Instant Offline Voice</span>
                </span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isGenerating ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
              >
                <Square className="h-4 w-4" />
                <span>Stop Rendering</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGenerate()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Video className="h-4 w-4" />
                <span>Generate &amp; Save Narrator Video</span>
              </button>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Automatically saved to your library with .srt &amp; .vtt subtitles
            </span>
          </div>

          {isGenerating && (
            <div className="space-y-1.5 rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-900 dark:bg-teal-950/30">
              <div className="flex items-center justify-between text-xs font-medium text-teal-900 dark:text-teal-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{progressLabel}</span>
                </span>
                <span className="font-mono tabular-nums">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-200/80 dark:bg-teal-900">
                <div
                  className="h-full bg-teal-700 transition-all duration-200 dark:bg-teal-400"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Featured Player */}
        <section className="lg:col-span-5 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="relative bg-slate-950 aspect-video w-full flex items-center justify-center">
            {featuredUrl ? (
              <video
                key={featuredUrl}
                src={featuredUrl}
                poster={featuredVideo?.posterDataUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="relative h-full w-full">
                <img
                  src={NARRATOR_PERSONAS[personaId].portraitUrl}
                  alt="Narrator preview"
                  className="h-full w-full object-cover object-top opacity-65"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/45 p-5 text-center text-white">
                  <Video className="h-9 w-9 text-teal-300" />
                  <p className="text-sm font-semibold">Ready to create your narrator video</p>
                  <p className="max-w-xs text-xs text-slate-200">
                    Click below to render an Afaan Oromoo studio narrator video and save it straight to your library.
                  </p>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      void handleGenerate(DEFAULT_OROMO_NARRATOR_TITLE, DEFAULT_OROMO_NARRATOR_SCRIPT)
                    }
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-500 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Create Welcome Afaan Oromoo Video</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {featuredVideo ? (
            <div className="flex flex-1 flex-col justify-between gap-4 p-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {featuredVideo.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>{NARRATOR_PERSONAS[featuredVideo.narratorPersona].name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatAudioClock(featuredVideo.durationSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredVideo.aspectRatio}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(featuredVideo.sizeBytes)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {featuredUrl ? (
                  <a
                    href={featuredUrl}
                    download={ensureSafeVideoFileName(featuredVideo.fileName, featuredVideo.mimeType)}
                    onClick={() =>
                      setStatusMessage(
                        `Download started: ${ensureSafeVideoFileName(featuredVideo.fileName, featuredVideo.mimeType)}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      Download {featuredVideo.fileName.toLowerCase().endsWith('.webm') ? 'WebM' : 'MP4'}
                    </span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={busyDownloadId === featuredVideo.id || isGenerating}
                    onClick={() =>
                      featuredVideo.hasLocalBlob
                        ? void handleDownloadVideo(featuredVideo)
                        : void handleRegenerateAndDownload(featuredVideo)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {featuredVideo.hasLocalBlob
                        ? `Download ${featuredVideo.fileName.toLowerCase().endsWith('.webm') ? 'WebM' : 'MP4'}`
                        : 'Render & Download'}
                    </span>
                  </button>
                )}
                {featuredVideo.hasLocalBlob &&
                  canShareBlobFile(featuredVideo.fileName, featuredVideo.mimeType) && (
                    <button
                      type="button"
                      onClick={() => void handleShareVideoFile(featuredVideo)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Save / Share</span>
                    </button>
                  )}
                {featuredVideo.srtText && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSubtitle(featuredVideo, 'srt')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>.SRT</span>
                  </button>
                )}
                {featuredVideo.vttText && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSubtitle(featuredVideo, 'vtt')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>.VTT</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
              Every generated video includes live Qubee karaoke subtitles, reactive voice waveform, and downloadable subtitle files.
            </div>
          )}
        </section>
      </div>

      {/* Saved Narrator Video Library Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Saved Narrator Videos ({videos.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Stored safely on this device inside your Narrator Video Library
          </span>
        </div>

        {videos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <Video className="h-8 w-8 text-teal-700 dark:text-teal-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Your Narrator Video Library is ready
              </p>
              <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
                Generate your first Afaan Oromoo studio narrator video above or click the quick starter button below to save one immediately.
              </p>
            </div>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() =>
                void handleGenerate(DEFAULT_OROMO_NARRATOR_TITLE, DEFAULT_OROMO_NARRATOR_SCRIPT)
              }
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Create Welcome Afaan Oromoo Narrator Video</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((v) => {
              const persona = NARRATOR_PERSONAS[v.narratorPersona] ?? NARRATOR_PERSONAS['male-odaa'];
              const isSelected = featuredVideo?.id === v.id;
              return (
                <article
                  key={v.id}
                  className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-all dark:bg-slate-900 ${
                    isSelected
                      ? 'border-teal-600 ring-1 ring-teal-600/30 dark:border-teal-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-950">
                    <img
                      src={v.posterDataUrl || persona.portraitUrl}
                      alt={v.title}
                      className="h-full w-full object-cover object-top"
                    />
                    <div className="absolute bottom-2 right-2 rounded bg-slate-950/80 px-2 py-0.5 font-mono text-[11px] text-white">
                      {formatAudioClock(v.durationSec)}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div className="space-y-1">
                      <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {v.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{persona.name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{v.aspectRatio}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatFileSize(v.sizeBytes)}</span>
                        {v.sourceBookTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400">
                              <BookOpen className="h-3 w-3" />
                              <span className="truncate max-w-[120px]">{v.sourceBookTitle}</span>
                            </span>
                          </>
                        )}
                      </div>
                      {!v.hasLocalBlob && (
                        <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <Cloud className="h-3 w-3" />
                          <span>Cloud metadata (render locally to download)</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!v.hasLocalBlob}
                        onClick={() => void loadVideoIntoPlayer(v)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Watch</span>
                      </button>
                      {v.hasLocalBlob && localBlobUrls[v.id] ? (
                        <a
                          href={localBlobUrls[v.id]}
                          download={ensureSafeVideoFileName(v.fileName, v.mimeType)}
                          onClick={() =>
                            setStatusMessage(
                              `Download started: ${ensureSafeVideoFileName(v.fileName, v.mimeType)}`
                            )
                          }
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download</span>
                        </a>
                      ) : v.hasLocalBlob ? (
                        <button
                          type="button"
                          disabled={busyDownloadId === v.id}
                          onClick={() => void handleDownloadVideo(v)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isGenerating || !v.scriptPreview}
                          onClick={() => void handleRegenerateAndDownload(v)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
                        >
                          {regeneratingCardId === v.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>{regeneratingCardId === v.id ? 'Rendering...' : 'Render & Download'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${v.title}`}
                        onClick={() => void handleDeleteVideo(v)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
