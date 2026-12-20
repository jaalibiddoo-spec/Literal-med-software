import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Cloud,
  Download,
  FastForward,
  FileDown,
  FileText,
  Film,
  Headphones,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  CheckCircle2,
  ArrowRight,
  CalendarClock,
  GitBranch,
  Layers,
  Mic,
} from 'lucide-react';
import type {
  DramaEpisode,
  DramaSeries,
  ExportSettings,
  SupportedLanguage,
} from '../types/studio';
import {
  CURATED_DRAMA_STARTERS,
  DRAMA_BACKDROPS,
  applyEpisodeToSeries,
  clearSeriesCheckpoint,
  createNewDramaSeries,
  deleteSeriesFromDb,
  formatEpisodeAsFountain,
  formatEpisodeAsMarkdown,
  formatEpisodeAsPlainText,
  formatSeriesAsJson,
  generateDramaEpisode,
  getEpisodeAudioBlob,
  getEpisodeVideoBlob,
  getNextEpisodeNumber,
  loadDailySeriesSchedule,
  loadSeriesCheckpoint,
  renderAndSaveEpisodeAudio,
  renderAndSaveEpisodeVideo,
  saveDailySeriesSchedule,
  saveSeriesCheckpoint,
  saveSeriesToDb,
  shouldTriggerDailySeriesBatch,
  type DailySeriesSchedule,
  type SeriesAutoCheckpoint,
} from '../utils/dramaSeriesEngine';
import { deleteCloudDramaSeries, syncDramaSeriesToCloud } from '../utils/firebaseSync';
import { canShareBlobFile, triggerLocalFileDownload } from '../utils/localArchive';
import { LANGUAGE_LABELS } from '../utils/languageEngine';
import { NativeSpeakerPicker } from './NativeSpeakerPicker';
import {
  getDefaultNativeSpeaker,
  type NativeSpeakerProfile,
} from '../utils/nativeSpeakers';
import {
  deleteAllPdfsForSeries,
  generateDramaSeriesPresentationPdf,
  listEpisodePdfsForSeries,
} from '../utils/dramaSeriesPdf';

const AUTO_PDF_PREF_KEY = 'qubee_series_auto_pdf_v1';

interface ReadyPdfMeta {
  seriesId: string;
  url: string;
  blob: Blob;
  fileName: string;
  pageCount: number;
  episodeCount: number;
  sizeBytes: number;
  scope: 'series' | 'episode';
  generatedAt: string;
}

interface EpisodePdfEntry {
  seriesId: string;
  episodeId: string;
  url: string;
  blob: Blob;
  fileName: string;
  pageCount: number;
  totalMinutes: number;
  sizeBytes: number;
  generatedAt: string;
}

interface SeriesDramaStudioViewProps {
  seriesList: DramaSeries[];
  seriesLoaded?: boolean;
  settings: ExportSettings;
  cloudUser: User | null;
  onRefreshSeries: () => Promise<void>;
  onSavedToLocalStore: () => void;
}

const GENRE_OPTIONS = [
  'Historical & Family Drama',
  'Romantic Literary Drama',
  'Mystery & Investigative Thriller',
  'Contemporary Social Drama',
  'Sci-Fi & Afrofuturism Epic',
  'Courtroom & Political Drama',
];

const TONE_OPTIONS = [
  'Cinematic Prestige Drama',
  'Poetic, Intimate & Emotional',
  'Atmospheric Noir Suspense',
  'Sweeping Historical Epic',
  'Warm Humorous Family Saga',
];

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function downloadTextBlob(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  triggerLocalFileDownload(blob, fileName);
}

export function SeriesDramaStudioView({
  seriesList,
  seriesLoaded = true,
  settings,
  cloudUser,
  onRefreshSeries,
  onSavedToLocalStore,
}: SeriesDramaStudioViewProps) {
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(
    () => seriesList[0]?.id ?? null
  );
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState<boolean>(() => seriesList.length === 0);
  const [showBible, setShowBible] = useState(true);

  // New Series form state
  const [premise, setPremise] = useState(CURATED_DRAMA_STARTERS[0].premise);
  const [genre, setGenre] = useState(CURATED_DRAMA_STARTERS[0].genre);
  const [tone, setTone] = useState(CURATED_DRAMA_STARTERS[0].tone);
  const [eraSetting, setEraSetting] = useState(CURATED_DRAMA_STARTERS[0].eraSetting);
  const [language, setLanguage] = useState<SupportedLanguage>('om');
  const [targetEpisodes, setTargetEpisodes] = useState(6);
  const [targetScenes, setTargetScenes] = useState(12);
  const [initialAutoBatch, setInitialAutoBatch] = useState(2);

  // Continuation & Generation state
  const [directorNotes, setDirectorNotes] = useState('');
  const [autoResumeEnabled, setAutoResumeEnabled] = useState(true);
  const [autoRenderFilm, setAutoRenderFilm] = useState(true);
  const [autoGeneratePdf, setAutoGeneratePdf] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_PDF_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [readyPdf, setReadyPdf] = useState<ReadyPdfMeta | null>(null);
  const readyPdfUrlRef = useRef<string | null>(null);
  const [autoResumeCountdown, setAutoResumeCountdown] = useState<number | null>(null);
  const autoResumeTriggeredRef = useRef(false);
  const [dailySchedule, setDailySchedule] = useState<DailySeriesSchedule>(() =>
    loadDailySeriesSchedule()
  );
  const [dailyCountdown, setDailyCountdown] = useState<number | null>(null);
  const dailyAutoAttemptedDateRef = useRef<string | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState('');
  const [genProgressPct, setGenProgressPct] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [pendingCheckpoint, setPendingCheckpoint] = useState<SeriesAutoCheckpoint | null>(() =>
    loadSeriesCheckpoint()
  );
  const abortRef = useRef<AbortController | null>(null);

  // Video screening & rendering state
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [preferOfflineVoice, setPreferOfflineVoice] = useState(false);
  const [enableAmbientSound, setEnableAmbientSound] = useState(true);
  const [enableAnimatedActors, setEnableAnimatedActors] = useState(true);
  const [nativeSpeaker, setNativeSpeaker] = useState<NativeSpeakerProfile>(() =>
    getDefaultNativeSpeaker('om')
  );
  const [isRenderingVideo, setIsRenderingVideo] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [renderLabel, setRenderLabel] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [activeVideoBlob, setActiveVideoBlob] = useState<Blob | null>(null);
  const [activeVideoFileName, setActiveVideoFileName] = useState<string>('');
  const [activeVideoMime, setActiveVideoMime] = useState<string>('video/mp4');
  const [isRenderingAudio, setIsRenderingAudio] = useState(false);
  const [audioRenderPct, setAudioRenderPct] = useState(0);
  const [audioRenderLabel, setAudioRenderLabel] = useState('');
  const [audioRenderError, setAudioRenderError] = useState<string | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const [activeAudioBlob, setActiveAudioBlob] = useState<Blob | null>(null);
  const [activeAudioFileName, setActiveAudioFileName] = useState<string>('');
  const [activeAudioMime, setActiveAudioMime] = useState<string>('audio/mpeg');
  const [activeSrt, setActiveSrt] = useState<string>('');
  const [activeVtt, setActiveVtt] = useState<string>('');
  const [episodeVideoUrls, setEpisodeVideoUrls] = useState<
    Record<string, { url: string; fileName: string; mimeType: string; sizeBytes: number }>
  >({});
  const [episodeAudioUrls, setEpisodeAudioUrls] = useState<
    Record<string, { url: string; fileName: string; mimeType: string; sizeBytes: number }>
  >({});
  const [episodePdfMap, setEpisodePdfMap] = useState<Record<string, EpisodePdfEntry>>({});
  const episodePdfUrlsRef = useRef<Record<string, string>>({});
  const episodePdfBuildActiveRef = useRef<string | null>(null);
  const [autoPdfStatus, setAutoPdfStatus] = useState<string>('');
  const [isRebuildingAllPdfs, setIsRebuildingAllPdfs] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  const activeSeries = useMemo(() => {
    if (!seriesList.length) return null;
    return seriesList.find((s) => s.id === selectedSeriesId) ?? seriesList[0];
  }, [seriesList, selectedSeriesId]);

  const activeEpisode: DramaEpisode | null = useMemo(() => {
    if (!activeSeries || !activeSeries.episodes.length) return null;
    return (
      activeSeries.episodes.find((e) => e.id === selectedEpisodeId) ??
      activeSeries.episodes[activeSeries.episodes.length - 1]
    );
  }, [activeSeries, selectedEpisodeId]);

  useEffect(() => {
    if (seriesList.length === 0) {
      setShowCreator(true);
      setSelectedSeriesId(null);
    } else if (!selectedSeriesId || !seriesList.some((s) => s.id === selectedSeriesId)) {
      setSelectedSeriesId(seriesList[0].id);
    }
  }, [seriesList, selectedSeriesId]);

  // Keep native speaker matched to the active series language
  useEffect(() => {
    if (activeSeries?.language && nativeSpeaker.language !== activeSeries.language) {
      setNativeSpeaker(getDefaultNativeSpeaker(activeSeries.language));
    }
  }, [activeSeries?.language, nativeSpeaker.language]);

  const lastLoadedVideoKeyRef = useRef<string | null>(null);

  // Load local episode video blob when selected episode changes or auto-render finishes
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;
    const epKey = activeSeries && activeEpisode ? `${activeSeries.id}:${activeEpisode.id}` : null;
    const keyChanged = lastLoadedVideoKeyRef.current !== epKey;
    if (keyChanged) {
      lastLoadedVideoKeyRef.current = epKey;
      setActiveVideoBlob(null);
      setActiveVideoUrl(null);
      setActiveVideoFileName('');
      setRenderError(null);
    }
    if (!activeSeries || !activeEpisode) return;

    (async () => {
      const stored = await getEpisodeVideoBlob(activeSeries.id, activeEpisode.id);
      if (cancelled || !stored) return;
      const url = URL.createObjectURL(stored.blob);
      revokedUrl = url;
      setActiveVideoBlob(stored.blob);
      setActiveVideoUrl(url);
      setActiveVideoFileName(stored.fileName);
      setActiveVideoMime(stored.mimeType);
    })();

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [activeSeries?.id, activeEpisode?.id, activeEpisode?.hasLocalVideo, activeEpisode?.videoFileName]);

  // Cache local video object URLs for every rendered episode so the rail offers one-tap downloads
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    if (!activeSeries) {
      setEpisodeVideoUrls({});
      return;
    }

    (async () => {
      const nextMap: Record<
        string,
        { url: string; fileName: string; mimeType: string; sizeBytes: number }
      > = {};
      for (const ep of activeSeries.episodes) {
        if (!ep.hasLocalVideo) continue;
        const stored = await getEpisodeVideoBlob(activeSeries.id, ep.id);
        if (cancelled) {
          createdUrls.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        if (stored) {
          const url = URL.createObjectURL(stored.blob);
          createdUrls.push(url);
          nextMap[ep.id] = {
            url,
            fileName: stored.fileName,
            mimeType: stored.mimeType,
            sizeBytes: stored.blob.size,
          };
        }
      }
      if (!cancelled) {
        setEpisodeVideoUrls(nextMap);
      }
    })();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeSeries]);

  // Load local episode audio blob when selected episode changes or audio render finishes
  const lastLoadedAudioKeyRef = useRef<string | null>(null);
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;
    const epKey = activeSeries && activeEpisode ? `${activeSeries.id}:${activeEpisode.id}` : null;
    const keyChanged = lastLoadedAudioKeyRef.current !== epKey;
    if (keyChanged) {
      lastLoadedAudioKeyRef.current = epKey;
      setActiveAudioBlob(null);
      setActiveAudioUrl(null);
      setActiveAudioFileName('');
      setAudioRenderError(null);
    }
    if (!activeSeries || !activeEpisode) return;

    (async () => {
      const stored = await getEpisodeAudioBlob(activeSeries.id, activeEpisode.id);
      if (cancelled || !stored) return;
      const url = URL.createObjectURL(stored.blob);
      revokedUrl = url;
      setActiveAudioBlob(stored.blob);
      setActiveAudioUrl(url);
      setActiveAudioFileName(stored.fileName);
      setActiveAudioMime(stored.mimeType);
    })();

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [activeSeries?.id, activeEpisode?.id, activeEpisode?.hasLocalAudio, activeEpisode?.audioFileName]);

  // Cache local audio object URLs for every rendered episode so cards & rail offer one-tap MP3 downloads
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    if (!activeSeries) {
      setEpisodeAudioUrls({});
      return;
    }

    (async () => {
      const nextMap: Record<
        string,
        { url: string; fileName: string; mimeType: string; sizeBytes: number }
      > = {};
      for (const ep of activeSeries.episodes) {
        if (!ep.hasLocalAudio) continue;
        const stored = await getEpisodeAudioBlob(activeSeries.id, ep.id);
        if (cancelled) {
          createdUrls.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        if (stored) {
          const url = URL.createObjectURL(stored.blob);
          createdUrls.push(url);
          nextMap[ep.id] = {
            url,
            fileName: stored.fileName,
            mimeType: stored.mimeType,
            sizeBytes: stored.blob.size,
          };
        }
      }
      if (!cancelled) {
        setEpisodeAudioUrls(nextMap);
      }
    })();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeSeries]);

  // Auto-cleanup abort controllers and PDF object URLs on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      videoAbortRef.current?.abort();
      audioAbortRef.current?.abort();
      if (readyPdfUrlRef.current) {
        URL.revokeObjectURL(readyPdfUrlRef.current);
        readyPdfUrlRef.current = null;
      }
      Object.values(episodePdfUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      episodePdfUrlsRef.current = {};
    };
  }, []);

  // Load persisted per-episode PDFs and automatically build any missing separate episode PDFs
  useEffect(() => {
    let cancelled = false;

    const revokeAll = () => {
      Object.values(episodePdfUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      episodePdfUrlsRef.current = {};
    };

    if (!activeSeries) {
      revokeAll();
      setEpisodePdfMap({});
      setAutoPdfStatus('');
      return;
    }

    const currentSeriesId = activeSeries.id;
    const episodesSnapshot = [...activeSeries.episodes].sort((a, b) =>
      a.seasonNumber !== b.seasonNumber
        ? a.seasonNumber - b.seasonNumber
        : a.episodeNumber - b.episodeNumber
    );

    (async () => {
      const storedRecords = await listEpisodePdfsForSeries(currentSeriesId);
      if (cancelled) return;

      revokeAll();
      const loadedMap: Record<string, EpisodePdfEntry> = {};
      for (const rec of storedRecords) {
        const url = URL.createObjectURL(rec.blob);
        episodePdfUrlsRef.current[rec.episodeId] = url;
        loadedMap[rec.episodeId] = {
          seriesId: rec.seriesId,
          episodeId: rec.episodeId,
          url,
          blob: rec.blob,
          fileName: rec.fileName,
          pageCount: rec.pageCount,
          totalMinutes: rec.totalMinutes,
          sizeBytes: rec.sizeBytes,
          generatedAt: rec.generatedAt,
        };
      }
      setEpisodePdfMap(loadedMap);

      if (
        !autoGeneratePdf ||
        isGenerating ||
        episodesSnapshot.length === 0 ||
        episodePdfBuildActiveRef.current === currentSeriesId
      ) {
        return;
      }

      const missing = episodesSnapshot.filter((ep) => !loadedMap[ep.id]);
      if (missing.length === 0) {
        setAutoPdfStatus('');
        return;
      }

      episodePdfBuildActiveRef.current = currentSeriesId;
      try {
        for (let i = 0; i < missing.length; i++) {
          if (cancelled) break;
          const ep = missing[i];
          const code = `S${ep.seasonNumber}E${String(ep.episodeNumber).padStart(2, '0')}`;
          setAutoPdfStatus(
            `Preparing separate PDF ${i + 1}/${missing.length} (${code})...`
          );
          const result = await generateDramaSeriesPresentationPdf(activeSeries, {
            episodeId: ep.id,
            saveToLocalStore: true,
            saveToEpisodePdfStore: true,
          });
          if (cancelled) break;
          const prevUrl = episodePdfUrlsRef.current[ep.id];
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          const url = URL.createObjectURL(result.blob);
          episodePdfUrlsRef.current[ep.id] = url;
          setEpisodePdfMap((prev) => ({
            ...prev,
            [ep.id]: {
              seriesId: currentSeriesId,
              episodeId: ep.id,
              url,
              blob: result.blob,
              fileName: result.fileName,
              pageCount: result.pageCount,
              totalMinutes: result.totalMinutes,
              sizeBytes: result.blob.size,
              generatedAt: result.generatedAt,
            },
          }));
          onSavedToLocalStore();
        }
      } catch {
        // Non-fatal: manual buttons stay available
      } finally {
        if (episodePdfBuildActiveRef.current === currentSeriesId) {
          episodePdfBuildActiveRef.current = null;
        }
        if (!cancelled) {
          setAutoPdfStatus('');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSeries?.id, activeSeries?.episodes.length, autoGeneratePdf, isGenerating, onSavedToLocalStore]);

  const toggleAutoGeneratePdf = useCallback((enabled: boolean) => {
    setAutoGeneratePdf(enabled);
    try {
      localStorage.setItem(AUTO_PDF_PREF_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
  }, []);

  const buildPresentationPdf = useCallback(
    async (
      targetSeries: DramaSeries,
      opts: { episodeId?: string; autoDownload?: boolean } = {}
    ): Promise<ReadyPdfMeta | null> => {
      setIsGeneratingPdf(true);
      setPdfError(null);
      try {
        const result = await generateDramaSeriesPresentationPdf(targetSeries, {
          episodeId: opts.episodeId,
          saveToLocalStore: true,
        });
        onSavedToLocalStore();
        if (readyPdfUrlRef.current) {
          URL.revokeObjectURL(readyPdfUrlRef.current);
        }
        const url = URL.createObjectURL(result.blob);
        readyPdfUrlRef.current = url;
        const meta: ReadyPdfMeta = {
          seriesId: targetSeries.id,
          url,
          blob: result.blob,
          fileName: result.fileName,
          pageCount: result.pageCount,
          episodeCount: result.episodeCount,
          sizeBytes: result.blob.size,
          scope: opts.episodeId ? 'episode' : 'series',
          generatedAt: result.generatedAt,
        };
        setReadyPdf(meta);
        if (opts.episodeId) {
          const epId = opts.episodeId;
          const prevEpUrl = episodePdfUrlsRef.current[epId];
          if (prevEpUrl) URL.revokeObjectURL(prevEpUrl);
          const epUrl = URL.createObjectURL(result.blob);
          episodePdfUrlsRef.current[epId] = epUrl;
          setEpisodePdfMap((prev) => ({
            ...prev,
            [epId]: {
              seriesId: targetSeries.id,
              episodeId: epId,
              url: epUrl,
              blob: result.blob,
              fileName: result.fileName,
              pageCount: result.pageCount,
              totalMinutes: result.totalMinutes,
              sizeBytes: result.blob.size,
              generatedAt: result.generatedAt,
            },
          }));
        }
        if (opts.autoDownload) {
          triggerLocalFileDownload(result.blob, result.fileName);
        }
        return meta;
      } catch (err) {
        setPdfError(
          err instanceof Error
            ? err.message
            : 'Could not generate the presentation PDF.'
        );
        return null;
      } finally {
        setIsGeneratingPdf(false);
      }
    },
    [onSavedToLocalStore]
  );

  const handleRebuildAllEpisodePdfs = useCallback(
    async (targetSeries: DramaSeries) => {
      if (isRebuildingAllPdfs || !targetSeries.episodes.length) return;
      setIsRebuildingAllPdfs(true);
      setPdfError(null);
      try {
        const ordered = [...targetSeries.episodes].sort((a, b) =>
          a.seasonNumber !== b.seasonNumber
            ? a.seasonNumber - b.seasonNumber
            : a.episodeNumber - b.episodeNumber
        );
        for (let i = 0; i < ordered.length; i++) {
          const ep = ordered[i];
          const code = `S${ep.seasonNumber}E${String(ep.episodeNumber).padStart(2, '0')}`;
          setAutoPdfStatus(`Building PDF ${i + 1}/${ordered.length} (${code})...`);
          const result = await generateDramaSeriesPresentationPdf(targetSeries, {
            episodeId: ep.id,
            saveToLocalStore: true,
            saveToEpisodePdfStore: true,
          });
          const prevUrl = episodePdfUrlsRef.current[ep.id];
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          const url = URL.createObjectURL(result.blob);
          episodePdfUrlsRef.current[ep.id] = url;
          setEpisodePdfMap((prev) => ({
            ...prev,
            [ep.id]: {
              seriesId: targetSeries.id,
              episodeId: ep.id,
              url,
              blob: result.blob,
              fileName: result.fileName,
              pageCount: result.pageCount,
              totalMinutes: result.totalMinutes,
              sizeBytes: result.blob.size,
              generatedAt: result.generatedAt,
            },
          }));
          onSavedToLocalStore();
        }
        setAutoPdfStatus('');
      } catch (err) {
        setPdfError(
          err instanceof Error
            ? err.message
            : 'Could not rebuild all separate episode PDFs.'
        );
        setAutoPdfStatus('');
      } finally {
        setIsRebuildingAllPdfs(false);
      }
    },
    [isRebuildingAllPdfs, onSavedToLocalStore]
  );

  const handleSharePdf = async () => {
    if (!readyPdf) return;
    try {
      const file = new File([readyPdf.blob], readyPdf.fileName, {
        type: 'application/pdf',
      });
      await navigator.share({
        title: activeSeries?.title
          ? `${activeSeries.title} Presentation PDF`
          : 'Drama Series Presentation PDF',
        files: [file],
      });
    } catch {
      // user canceled share sheet
    }
  };

  const handleShareEpisodePdf = async (entry: EpisodePdfEntry, epTitle: string) => {
    try {
      const file = new File([entry.blob], entry.fileName, {
        type: 'application/pdf',
      });
      await navigator.share({
        title: epTitle,
        files: [file],
      });
    } catch {
      // user canceled share sheet
    }
  };

  const syncIfSignedIn = useCallback(
    async (series: DramaSeries) => {
      if (!cloudUser) return;
      try {
        await syncDramaSeriesToCloud(cloudUser.uid, series);
      } catch {
        // Non-fatal: local IndexedDB already holds the complete series
      }
    },
    [cloudUser]
  );

  const runEpisodeBatch = useCallback(
    async (
      startingSeries: DramaSeries,
      seasonNumber: number,
      startEp: number,
      endEp: number,
      scenesPerEp: number,
      notes: string
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);
      setGenError(null);
      setGenProgressPct(4);

      let workingSeries = startingSeries;
      const completedNums: number[] = workingSeries.episodes
        .filter((e) => e.seasonNumber === seasonNumber)
        .map((e) => e.episodeNumber);
      const totalToWrite = Math.max(1, endEp - startEp + 1);

      try {
        for (let epNum = startEp; epNum <= endEp; epNum++) {
          if (controller.signal.aborted) break;
          const idxDone = epNum - startEp;
          setGenProgressPct(Math.round((idxDone / totalToWrite) * 90) + 5);
          setGenStatus(
            `Writing S${seasonNumber}E${String(epNum).padStart(2, '0')} with seamless story continuation...`
          );

          const cp: SeriesAutoCheckpoint = {
            seriesId: workingSeries.id,
            seriesTitle: workingSeries.title,
            seasonNumber,
            targetEndEpisode: endEp,
            completedEpisodeNumbers: completedNums,
            targetScenes: scenesPerEp,
            directorNotes: notes,
            autoResume: autoResumeEnabled,
            updatedAt: new Date().toISOString(),
          };
          saveSeriesCheckpoint(cp);
          setPendingCheckpoint(cp);

          const episode = await generateDramaEpisode(
            {
              series: workingSeries,
              seasonNumber,
              episodeNumber: epNum,
              targetScenes: scenesPerEp,
              targetMinutes: dailySchedule.minEpisodeMinutes,
              directorNotes: epNum === startEp ? notes : '',
              quotaMode: settings.dataUsageMode === 'low' ? 'max-daily' : 'balanced',
              onProgress: (label, actPct) => {
                setGenStatus(label);
                setGenProgressPct(
                  Math.round(((idxDone + actPct / 100) / totalToWrite) * 90) + 5
                );
              },
            },
            controller.signal
          );

          workingSeries = applyEpisodeToSeries(workingSeries, episode);
          await saveSeriesToDb(workingSeries);
          completedNums.push(epNum);

          await onRefreshSeries();
          setSelectedSeriesId(workingSeries.id);
          setSelectedEpisodeId(episode.id);
          void syncIfSignedIn(workingSeries);

          setGenProgressPct(Math.round(((idxDone + 1) / totalToWrite) * 95));

          if (autoRenderFilm && !controller.signal.aborted) {
            setGenStatus(
              `Rendering downloadable film for S${seasonNumber}E${String(epNum).padStart(2, '0')}...`
            );
            try {
              const rendered = await renderAndSaveEpisodeVideo({
                series: workingSeries,
                episode,
                aspectRatio,
                preferOfflineVoice,
                enableAmbientSound,
                enableAnimatedActors,
                nativeSpeaker,
                baseSettings: settings,
                abortSignal: controller.signal,
              });
              workingSeries = applyEpisodeToSeries(workingSeries, rendered.updatedEpisode);
              await saveSeriesToDb(workingSeries);
              await onRefreshSeries();
              onSavedToLocalStore();
              if (activeEpisode?.id === episode.id || epNum === endEp) {
                setActiveSrt(rendered.srtText);
                setActiveVtt(rendered.vttText);
              }
            } catch (renderErr) {
              if (!controller.signal.aborted) {
                setRenderError(
                  `Script S${seasonNumber}E${String(epNum).padStart(2, '0')} saved safely, but auto-rendering hit an issue: ${
                    renderErr instanceof Error ? renderErr.message : 'Please try rendering manually.'
                  }`
                );
              }
            }
          }
          if (autoGeneratePdf && !controller.signal.aborted) {
            setGenStatus(
              `Preparing standalone presentation PDF for S${seasonNumber}E${String(epNum).padStart(2, '0')}...`
            );
            await buildPresentationPdf(workingSeries, {
              episodeId: episode.id,
              autoDownload: false,
            });
          }
        }

        if (autoGeneratePdf && !controller.signal.aborted) {
          setGenStatus('Compiling Complete Series Presentation PDF dossier...');
          await buildPresentationPdf(workingSeries, { autoDownload: false });
        }

        clearSeriesCheckpoint();
        setPendingCheckpoint(null);
        setAutoResumeCountdown(null);
        setDirectorNotes('');
        setGenStatus(`Completed through S${seasonNumber}E${String(endEp).padStart(2, '0')}!`);
        setGenProgressPct(100);
      } catch (err) {
        if (controller.signal.aborted) {
          setGenStatus('Paused — progress saved automatically. Resume anytime.');
        } else {
          setGenError(
            err instanceof Error ? err.message : 'Episode generation paused unexpectedly.'
          );
          setGenStatus('Progress saved at the last completed episode.');
        }
      } finally {
        setIsGenerating(false);
        abortRef.current = null;
      }
    },
    [
      activeEpisode?.id,
      aspectRatio,
      autoGeneratePdf,
      autoRenderFilm,
      autoResumeEnabled,
      buildPresentationPdf,
      dailySchedule.minEpisodeMinutes,
      enableAmbientSound,
      enableAnimatedActors,
      nativeSpeaker,
      onRefreshSeries,
      onSavedToLocalStore,
      preferOfflineVoice,
      settings,
      syncIfSignedIn,
    ]
  );

  const handleCreateSeries = async () => {
    if (!premise.trim()) {
      setGenError('Please describe your series concept or select a starter drama.');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setGenError(null);
    setGenProgressPct(8);
    setGenStatus('Designing Series Bible, cast voices, season arc & episode roadmap...');

    try {
      const created = await createNewDramaSeries(
        {
          premise,
          language,
          genre,
          tone,
          eraSetting,
          targetEpisodes,
          seasonNumber: 1,
          quotaMode: 'balanced',
        },
        controller.signal
      );

      await onRefreshSeries();
      setSelectedSeriesId(created.id);
      setShowCreator(false);
      setShowBible(true);
      void syncIfSignedIn(created);

      const batchCount = Math.max(0, Math.min(targetEpisodes, initialAutoBatch));
      if (batchCount > 0 && !controller.signal.aborted) {
        await runEpisodeBatch(created, 1, 1, batchCount, targetScenes, '');
      } else {
        if (autoGeneratePdf && !controller.signal.aborted) {
          setGenStatus('Compiling Series Bible Presentation PDF...');
          await buildPresentationPdf(created, { autoDownload: false });
        }
        setIsGenerating(false);
        setGenProgressPct(100);
        setGenStatus(`Created "${created.title}"! Click Continue Next Episode to write S1E01.`);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setGenError(err instanceof Error ? err.message : 'Could not create series bible.');
      }
      setIsGenerating(false);
    }
  };

  const handleContinueNext = async (count: number) => {
    if (!activeSeries || isGenerating) return;
    const nextEp = getNextEpisodeNumber(activeSeries, activeSeries.currentSeason);
    const endEp = nextEp + count - 1;
    await runEpisodeBatch(
      activeSeries,
      activeSeries.currentSeason,
      nextEp,
      endEp,
      targetScenes,
      directorNotes.trim()
    );
  };

  const handleStartNewSeason = async () => {
    if (!activeSeries || isGenerating) return;
    const newSeasonNum = activeSeries.currentSeason + 1;
    const updated: DramaSeries = {
      ...activeSeries,
      currentSeason: newSeasonNum,
      updatedAt: new Date().toISOString(),
    };
    await saveSeriesToDb(updated);
    await onRefreshSeries();
    await runEpisodeBatch(
      updated,
      newSeasonNum,
      1,
      1,
      targetScenes,
      directorNotes.trim() || `Launch Season ${newSeasonNum} building elegantly on the previous season finale.`
    );
  };

  const handleResumeCheckpoint = useCallback(async () => {
    setAutoResumeCountdown(null);
    if (!pendingCheckpoint || isGenerating) return;
    const targetSeries = seriesList.find((s) => s.id === pendingCheckpoint.seriesId);
    if (!targetSeries) {
      clearSeriesCheckpoint();
      setPendingCheckpoint(null);
      return;
    }
    const nextEp = getNextEpisodeNumber(targetSeries, pendingCheckpoint.seasonNumber);
    if (nextEp > pendingCheckpoint.targetEndEpisode) {
      clearSeriesCheckpoint();
      setPendingCheckpoint(null);
      return;
    }
    await runEpisodeBatch(
      targetSeries,
      pendingCheckpoint.seasonNumber,
      nextEp,
      pendingCheckpoint.targetEndEpisode,
      pendingCheckpoint.targetScenes || 4,
      pendingCheckpoint.directorNotes || ''
    );
  }, [isGenerating, pendingCheckpoint, runEpisodeBatch, seriesList]);

  // Automatic 4-second reload countdown when a saved checkpoint has autoResume enabled
  useEffect(() => {
    if (
      !seriesLoaded ||
      !pendingCheckpoint ||
      !pendingCheckpoint.autoResume ||
      isGenerating ||
      autoResumeTriggeredRef.current
    ) {
      return;
    }
    const matchingSeries = seriesList.find((s) => s.id === pendingCheckpoint.seriesId);
    if (!matchingSeries) return;
    autoResumeTriggeredRef.current = true;
    setAutoResumeCountdown(4);
  }, [seriesLoaded, pendingCheckpoint, isGenerating, seriesList]);

  useEffect(() => {
    if (autoResumeCountdown === null) return;
    if (autoResumeCountdown <= 0) {
      void handleResumeCheckpoint();
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoResumeCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoResumeCountdown, handleResumeCheckpoint]);

  // Daily Auto-Release status computed live from persisted episode timestamps
  const dailyStatus = useMemo(() => {
    void clockTick;
    return shouldTriggerDailySeriesBatch(dailySchedule, seriesList, new Date());
  }, [dailySchedule, seriesList, clockTick]);

  const updateDailySchedule = useCallback((patch: Partial<DailySeriesSchedule>) => {
    setDailySchedule((prev) => {
      const next: DailySeriesSchedule = { ...prev, ...patch };
      saveDailySeriesSchedule(next);
      return next;
    });
  }, []);

  const handleRunDailyBatch = useCallback(async () => {
    setDailyCountdown(null);
    if (isGenerating) return;
    const status = shouldTriggerDailySeriesBatch(dailySchedule, seriesList, new Date());
    const remainingToWrite = Math.max(0, dailySchedule.episodesPerDay - status.doneToday);
    if (remainingToWrite <= 0) {
      updateDailySchedule({ lastCompletedDateKey: status.dateKey });
      return;
    }

    // Mark attempt date so we don't spin endlessly on a transient API failure
    dailyAutoAttemptedDateRef.current = status.dateKey;
    updateDailySchedule({ lastAttemptedDateKey: status.dateKey, pausedDateKey: null });

    let workingSeries: DramaSeries | null = status.targetSeries ?? activeSeries;

    // If user has no series yet, automatically launch the first curated prestige series
    if (!workingSeries) {
      const starter = CURATED_DRAMA_STARTERS[0];
      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);
      setGenError(null);
      setGenProgressPct(6);
      setGenStatus('Auto-creating your daily starter drama series & bible...');
      try {
        workingSeries = await createNewDramaSeries(
          {
            premise: starter.premise,
            language: starter.language,
            genre: starter.genre,
            tone: starter.tone,
            eraSetting: starter.eraSetting,
            targetEpisodes: Math.max(6, dailySchedule.episodesPerDay * 2),
            seasonNumber: 1,
            quotaMode: 'balanced',
          },
          controller.signal
        );
        await onRefreshSeries();
        setSelectedSeriesId(workingSeries.id);
        setShowCreator(false);
        setShowBible(true);
        void syncIfSignedIn(workingSeries);
      } catch (err) {
        if (!controller.signal.aborted) {
          setGenError(
            err instanceof Error ? err.message : 'Could not start daily drama series automatically.'
          );
        }
        setIsGenerating(false);
        abortRef.current = null;
        return;
      }
      setIsGenerating(false);
      abortRef.current = null;
    }

    // Write today's remaining episodes sequentially, seamlessly rolling into a new season when full
    let seasonNum = workingSeries.currentSeason;
    let written = 0;
    const targetCount = remainingToWrite;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setGenError(null);
    setGenProgressPct(5);

    try {
      while (written < targetCount && !controller.signal.aborted) {
        let nextEp = getNextEpisodeNumber(workingSeries, seasonNum);
        if (
          dailySchedule.autoRollNextSeason &&
          nextEp > workingSeries.targetEpisodesPerSeason
        ) {
          seasonNum += 1;
          nextEp = 1;
          workingSeries = {
            ...workingSeries,
            currentSeason: seasonNum,
            updatedAt: new Date().toISOString(),
          };
          await saveSeriesToDb(workingSeries);
        }

        const epCode = `S${seasonNum}E${String(nextEp).padStart(2, '0')}`;
        setGenProgressPct(Math.round((written / targetCount) * 90) + 5);
        setGenStatus(
          `Daily Auto-Release (${written + 1}/${targetCount}): writing ${epCode} with seamless continuation...`
        );

        const cp: SeriesAutoCheckpoint = {
          seriesId: workingSeries.id,
          seriesTitle: workingSeries.title,
          seasonNumber: seasonNum,
          targetEndEpisode: dailySchedule.autoRollNextSeason
            ? Math.min(
                workingSeries.targetEpisodesPerSeason,
                nextEp + (targetCount - written - 1)
              )
            : nextEp + (targetCount - written - 1),
          completedEpisodeNumbers: workingSeries.episodes
            .filter((e) => e.seasonNumber === seasonNum)
            .map((e) => e.episodeNumber),
          targetScenes,
          directorNotes: '',
          autoResume: autoResumeEnabled,
          updatedAt: new Date().toISOString(),
        };
        saveSeriesCheckpoint(cp);
        setPendingCheckpoint(cp);

        const episode = await generateDramaEpisode(
          {
            series: workingSeries,
            seasonNumber: seasonNum,
            episodeNumber: nextEp,
            targetScenes: Math.max(12, targetScenes),
            targetMinutes: dailySchedule.minEpisodeMinutes,
            directorNotes:
              nextEp === 1 && seasonNum > 1
                ? `Launch Season ${seasonNum} building elegantly on the previous season finale.`
                : '',
            quotaMode: settings.dataUsageMode === 'low' ? 'max-daily' : 'balanced',
            onProgress: (label, actPct) => {
              setGenStatus(`Daily (${written + 1}/${targetCount}) · ${label}`);
              setGenProgressPct(
                Math.round(((written + actPct / 100) / targetCount) * 90) + 5
              );
            },
          },
          controller.signal
        );

        workingSeries = applyEpisodeToSeries(workingSeries, episode);
        await saveSeriesToDb(workingSeries);
        await onRefreshSeries();
        setSelectedSeriesId(workingSeries.id);
        setSelectedEpisodeId(episode.id);
        void syncIfSignedIn(workingSeries);

        if (autoRenderFilm && !controller.signal.aborted) {
          setGenStatus(
            `Daily Auto-Release (${written + 1}/${targetCount}): rendering animated film for ${epCode}...`
          );
          try {
            const rendered = await renderAndSaveEpisodeVideo({
              series: workingSeries,
              episode,
              aspectRatio,
              preferOfflineVoice,
              enableAmbientSound,
              enableAnimatedActors,
              nativeSpeaker,
              baseSettings: settings,
              abortSignal: controller.signal,
            });
            workingSeries = applyEpisodeToSeries(workingSeries, rendered.updatedEpisode);
            await saveSeriesToDb(workingSeries);
            await onRefreshSeries();
            onSavedToLocalStore();
            setActiveSrt(rendered.srtText);
            setActiveVtt(rendered.vttText);
          } catch (renderErr) {
            if (!controller.signal.aborted) {
              setRenderError(
                `Daily script ${epCode} saved safely, but auto-rendering hit an issue: ${
                  renderErr instanceof Error ? renderErr.message : 'Please try rendering manually.'
                }`
              );
            }
          }
        }

        if (autoGeneratePdf && !controller.signal.aborted) {
          setGenStatus(
            `Daily Auto-Release (${written + 1}/${targetCount}): preparing standalone PDF for ${epCode}...`
          );
          await buildPresentationPdf(workingSeries, {
            episodeId: episode.id,
            autoDownload: false,
          });
        }

        written++;
        setGenProgressPct(Math.round((written / targetCount) * 95));
      }

      if (!controller.signal.aborted) {
        if (autoGeneratePdf) {
          setGenStatus('Compiling updated Complete Series Presentation PDF...');
          await buildPresentationPdf(workingSeries, { autoDownload: false });
        }
        clearSeriesCheckpoint();
        setPendingCheckpoint(null);
        updateDailySchedule({ lastCompletedDateKey: status.dateKey });
        setGenStatus(
          `Daily release complete! Generated ${written} connected episode${written === 1 ? '' : 's'} for ${status.dateKey}.`
        );
        setGenProgressPct(100);
      } else {
        setGenStatus('Daily release paused — progress saved automatically.');
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setGenStatus('Daily release paused — progress saved automatically.');
      } else {
        setGenError(
          err instanceof Error ? err.message : 'Daily episode generation paused unexpectedly.'
        );
        setGenStatus('Saved progress at the last completed daily episode.');
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
      setClockTick(Date.now());
    }
  }, [
    activeSeries,
    aspectRatio,
    autoGeneratePdf,
    autoRenderFilm,
    autoResumeEnabled,
    buildPresentationPdf,
    dailySchedule,
    enableAmbientSound,
    enableAnimatedActors,
    isGenerating,
    nativeSpeaker,
    onRefreshSeries,
    onSavedToLocalStore,
    preferOfflineVoice,
    seriesList,
    settings,
    syncIfSignedIn,
    targetScenes,
    updateDailySchedule,
  ]);

  // Live 60s watcher so crossing midnight or the release hour automatically kicks off daily episodes
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Automatically trigger 5-second cancellable countdown when today's daily quota is due
  useEffect(() => {
    if (
      !seriesLoaded ||
      isGenerating ||
      pendingCheckpoint ||
      dailyCountdown !== null ||
      autoResumeCountdown !== null
    ) {
      return;
    }
    if (!dailyStatus.due) return;
    if (dailyAutoAttemptedDateRef.current === dailyStatus.dateKey) return;
    dailyAutoAttemptedDateRef.current = dailyStatus.dateKey;
    setDailyCountdown(5);
  }, [
    autoResumeCountdown,
    dailyCountdown,
    dailyStatus.dateKey,
    dailyStatus.due,
    isGenerating,
    pendingCheckpoint,
    seriesLoaded,
  ]);

  useEffect(() => {
    if (dailyCountdown === null) return;
    if (dailyCountdown <= 0) {
      void handleRunDailyBatch();
      return;
    }
    const timer = window.setTimeout(() => {
      setDailyCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [dailyCountdown, handleRunDailyBatch]);

  const handleAutoWriteFullSeason = async () => {
    if (!activeSeries || isGenerating) return;
    const nextEp = getNextEpisodeNumber(activeSeries, activeSeries.currentSeason);
    const endEp = Math.max(nextEp, activeSeries.targetEpisodesPerSeason);
    await runEpisodeBatch(
      activeSeries,
      activeSeries.currentSeason,
      nextEp,
      endEp,
      targetScenes,
      directorNotes.trim()
    );
  };

  const handleDeleteSeries = async (series: DramaSeries) => {
    await deleteSeriesFromDb(series.id);
    await deleteAllPdfsForSeries(series.id);
    if (cloudUser) {
      try {
        await deleteCloudDramaSeries(cloudUser.uid, series.id);
      } catch {
        // ignore cloud delete failure
      }
    }
    if (readyPdf?.seriesId === series.id) {
      if (readyPdfUrlRef.current) {
        URL.revokeObjectURL(readyPdfUrlRef.current);
        readyPdfUrlRef.current = null;
      }
      setReadyPdf(null);
    }
    if (pendingCheckpoint?.seriesId === series.id) {
      clearSeriesCheckpoint();
      setPendingCheckpoint(null);
    }
    dailyAutoAttemptedDateRef.current = null;
    await onRefreshSeries();
  };

  const handleManualCloudSync = async () => {
    if (!activeSeries || !cloudUser) return;
    setIsSyncingCloud(true);
    setCloudNotice(null);
    try {
      await syncDramaSeriesToCloud(cloudUser.uid, activeSeries);
      const updated = { ...activeSeries, cloudSynced: true };
      await saveSeriesToDb(updated);
      await onRefreshSeries();
      setCloudNotice('Synced series bible & episode scripts to your private Cloud Library.');
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleRenderVideo = async () => {
    if (!activeSeries || !activeEpisode || isRenderingVideo) return;
    const controller = new AbortController();
    videoAbortRef.current = controller;
    setIsRenderingVideo(true);
    setRenderError(null);
    setRenderPct(4);
    setRenderLabel('Preparing cinema episode render...');

    try {
      const result = await renderAndSaveEpisodeVideo({
        series: activeSeries,
        episode: activeEpisode,
        aspectRatio,
        preferOfflineVoice,
        enableAmbientSound,
        enableAnimatedActors,
        nativeSpeaker,
        baseSettings: settings,
        onProgress: (pct, lbl) => {
          setRenderPct(pct);
          setRenderLabel(lbl);
        },
        abortSignal: controller.signal,
      });

      const updatedSeries = applyEpisodeToSeries(activeSeries, result.updatedEpisode);
      await saveSeriesToDb(updatedSeries);
      await onRefreshSeries();
      onSavedToLocalStore();

      if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl);
      const newUrl = URL.createObjectURL(result.videoBlob);
      setActiveVideoBlob(result.videoBlob);
      setActiveVideoUrl(newUrl);
      setActiveVideoFileName(result.fileName);
      setActiveVideoMime(result.mimeType);
      if (result.audioBlob && result.audioBlob.size > 0) {
        if (activeAudioUrl) URL.revokeObjectURL(activeAudioUrl);
        const newAudioUrl = URL.createObjectURL(result.audioBlob);
        setActiveAudioBlob(result.audioBlob);
        setActiveAudioUrl(newAudioUrl);
        setActiveAudioFileName(result.audioFileName);
        setActiveAudioMime(result.audioMimeType);
      }
      setActiveSrt(result.srtText);
      setActiveVtt(result.vttText);
    } catch (err) {
      if (!controller.signal.aborted) {
        setRenderError(err instanceof Error ? err.message : 'Could not render episode video.');
      }
    } finally {
      setIsRenderingVideo(false);
      videoAbortRef.current = null;
    }
  };

  const handleRenderAudio = async () => {
    if (!activeSeries || !activeEpisode || isRenderingAudio || isRenderingVideo) return;
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setIsRenderingAudio(true);
    setAudioRenderError(null);
    setAudioRenderPct(5);
    setAudioRenderLabel('Preparing MP3 episode audio...');

    try {
      const result = await renderAndSaveEpisodeAudio({
        series: activeSeries,
        episode: activeEpisode,
        preferOfflineVoice,
        enableAmbientSound,
        nativeSpeaker,
        baseSettings: settings,
        onProgress: (pct, lbl) => {
          setAudioRenderPct(pct);
          setAudioRenderLabel(lbl);
        },
        abortSignal: controller.signal,
      });

      const updatedSeries = applyEpisodeToSeries(activeSeries, result.updatedEpisode);
      await saveSeriesToDb(updatedSeries);
      await onRefreshSeries();
      onSavedToLocalStore();

      if (activeAudioUrl) URL.revokeObjectURL(activeAudioUrl);
      const newAudioUrl = URL.createObjectURL(result.audioBlob);
      setActiveAudioBlob(result.audioBlob);
      setActiveAudioUrl(newAudioUrl);
      setActiveAudioFileName(result.fileName);
      setActiveAudioMime(result.mimeType);
      setActiveSrt(result.srtText);
      setActiveVtt(result.vttText);
    } catch (err) {
      if (!controller.signal.aborted) {
        setAudioRenderError(
          err instanceof Error ? err.message : 'Could not render episode MP3 audio.'
        );
      }
    } finally {
      setIsRenderingAudio(false);
      audioAbortRef.current = null;
    }
  };

  const handleShareVideo = async () => {
    if (!activeVideoBlob || !activeVideoFileName) return;
    try {
      const file = new File([activeVideoBlob], activeVideoFileName, { type: activeVideoMime });
      await navigator.share({
        title: activeEpisode
          ? `${activeSeries?.title} S${activeEpisode.seasonNumber}E${activeEpisode.episodeNumber}`
          : 'Drama Episode',
        files: [file],
      });
    } catch {
      // user canceled share sheet
    }
  };

  const handleShareAudio = async () => {
    if (!activeAudioBlob || !activeAudioFileName) return;
    try {
      const file = new File([activeAudioBlob], activeAudioFileName, { type: activeAudioMime });
      await navigator.share({
        title: activeEpisode
          ? `${activeSeries?.title} S${activeEpisode.seasonNumber}E${activeEpisode.episodeNumber} (Audio)`
          : 'Drama Episode Audio',
        files: [file],
      });
    } catch {
      // user canceled share sheet
    }
  };

  const nextEpNumber = activeSeries
    ? getNextEpisodeNumber(activeSeries, activeSeries.currentSeason)
    : 1;
  const shareSupported =
    Boolean(activeVideoBlob && activeVideoFileName) &&
    canShareBlobFile(activeVideoFileName, activeVideoMime);
  const audioShareSupported =
    Boolean(activeAudioBlob && activeAudioFileName) &&
    canShareBlobFile(activeAudioFileName, activeAudioMime);

  return (
    <div className="space-y-6">
      {/* Cinematic Studio Header */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-500/20 bg-slate-950 text-white shadow-xl">
        <img
          src={DRAMA_BACKDROPS.highlands}
          alt="Oromia highlands cinema backdrop"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/88 to-slate-900/55" />
        <div className="relative z-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between lg:p-8">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
              <Film className="h-3.5 w-3.5" />
              <span>Series Film &amp; Drama Studio</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Autonomous Series Creation &amp; Elegant Continuation
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Design a complete series bible with distinct character voices, auto-generate connected
              episodes with recaps and cliffhangers, and automatically render animated film videos
              with humanized native narration, atmospheric cinema sound, and one-tap downloads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreator((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              <span>{showCreator && activeSeries ? 'Back to Active Series' : 'New Series'}</span>
            </button>
            {activeSeries && cloudUser && (
              <button
                type="button"
                disabled={isSyncingCloud}
                onClick={() => void handleManualCloudSync()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-medium text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-60"
              >
                {isSyncingCloud ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cloud className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span>Sync Scripts</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {cloudNotice && (
        <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          <span>{cloudNotice}</span>
          <button
            type="button"
            onClick={() => setCloudNotice(null)}
            className="text-teal-700 hover:underline dark:text-teal-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Daily Auto-Release Schedule Engine */}
      <section className="rounded-2xl border border-amber-500/25 bg-slate-950/95 p-4 text-white shadow-lg space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                Daily Auto-Release
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                {Math.min(dailyStatus.doneToday, dailySchedule.episodesPerDay)} /{' '}
                {dailySchedule.episodesPerDay} episodes today · {dailySchedule.minEpisodeMinutes}+ min each
              </span>
              {dailyStatus.doneToday >= dailySchedule.episodesPerDay && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2 py-0.5 text-[11px] font-semibold text-teal-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Complete
                </span>
              )}
              {dailySchedule.pausedDateKey === dailyStatus.dateKey && (
                <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] text-slate-300">
                  Paused today
                </span>
              )}
              {dailyCountdown !== null && !isGenerating && (
                <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                  Auto-starting in {dailyCountdown}s...
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Automatically writes &amp; renders {dailySchedule.episodesPerDay} full-length connected
              episode{dailySchedule.episodesPerDay === 1 ? '' : 's'} ({dailySchedule.minEpisodeMinutes}+ min
              multi-act script) daily whenever the studio is open, catching up at midnight or on your
              next visit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dailyCountdown !== null && !isGenerating && (
              <button
                type="button"
                onClick={() => {
                  setDailyCountdown(null);
                  updateDailySchedule({ pausedDateKey: dailyStatus.dateKey });
                }}
                className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/15"
              >
                Skip Today
              </button>
            )}
            {dailySchedule.pausedDateKey === dailyStatus.dateKey && !isGenerating && (
              <button
                type="button"
                onClick={() => {
                  updateDailySchedule({ pausedDateKey: null });
                  dailyAutoAttemptedDateRef.current = null;
                }}
                className="rounded-lg border border-teal-400/50 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-500/15"
              >
                Resume Today
              </button>
            )}
            <button
              type="button"
              disabled={isGenerating || dailyStatus.remaining === 0}
              onClick={() => void handleRunDailyBatch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {dailyStatus.remaining > 0
                  ? `Run Today's ${dailyStatus.remaining} Now`
                  : 'All Done Today'}
              </span>
            </button>
          </div>
        </div>

        {/* Daily Slot Progress Bar */}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: dailySchedule.episodesPerDay }).map((_, idx) => {
            const filled = idx < dailyStatus.doneToday;
            return (
              <div
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  filled ? 'bg-gradient-to-r from-amber-400 to-teal-400' : 'bg-white/10'
                }`}
              />
            );
          })}
        </div>

        {/* Daily Controls */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dailySchedule.enabled}
              onChange={(e) => {
                updateDailySchedule({ enabled: e.target.checked, pausedDateKey: null });
                if (e.target.checked) dailyAutoAttemptedDateRef.current = null;
                else setDailyCountdown(null);
              }}
              className="accent-amber-400"
            />
            <span>Auto-generate daily</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-400">Episodes/day:</span>
            <select
              aria-label="Daily episode target"
              value={dailySchedule.episodesPerDay}
              onChange={(e) => {
                updateDailySchedule({ episodesPerDay: Number(e.target.value) });
                dailyAutoAttemptedDateRef.current = null;
              }}
              className="rounded border border-white/15 bg-slate-900 px-2 py-0.5 text-[11px] text-white"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-400">Min length:</span>
            <select
              aria-label="Minimum episode length"
              value={dailySchedule.minEpisodeMinutes}
              onChange={(e) => {
                updateDailySchedule({ minEpisodeMinutes: Number(e.target.value) });
              }}
              className="rounded border border-white/15 bg-slate-900 px-2 py-0.5 text-[11px] text-white"
            >
              <option value={22}>22+ min (Feature)</option>
              <option value={25}>25+ min (Extended)</option>
              <option value={30}>30+ min (Half-Hour)</option>
              <option value={40}>40+ min (Prestige)</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-400">Start after:</span>
            <select
              aria-label="Daily release hour"
              value={dailySchedule.releaseHour}
              onChange={(e) => {
                updateDailySchedule({ releaseHour: Number(e.target.value) });
                dailyAutoAttemptedDateRef.current = null;
              }}
              className="rounded border border-white/15 bg-slate-900 px-2 py-0.5 text-[11px] text-white"
            >
              <option value={0}>Anytime (12:00 AM)</option>
              <option value={6}>6:00 AM</option>
              <option value={8}>8:00 AM</option>
              <option value={12}>12:00 PM</option>
              <option value={18}>6:00 PM</option>
              <option value={21}>9:00 PM</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dailySchedule.autoRollNextSeason}
              onChange={(e) => updateDailySchedule({ autoRollNextSeason: e.target.checked })}
              className="accent-teal-400"
            />
            <span>Auto-start next season when current ends</span>
          </label>
        </div>
      </section>

      {/* Auto-Resume Checkpoint Banner */}
      {pendingCheckpoint && !isGenerating && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-950/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              Saved Series Progress Ready to Resume
            </div>
            <p className="text-sm text-amber-950 dark:text-amber-100">
              <strong>{pendingCheckpoint.seriesTitle}</strong> — Season{' '}
              {pendingCheckpoint.seasonNumber}, target Episode{' '}
              {pendingCheckpoint.targetEndEpisode} (saved{' '}
              {pendingCheckpoint.completedEpisodeNumbers.length} episode
              {pendingCheckpoint.completedEpisodeNumbers.length === 1 ? '' : 's'}).
              {autoResumeCountdown !== null && (
                <span className="ml-2 font-semibold text-amber-700 dark:text-amber-300">
                  Auto-resuming in {autoResumeCountdown}s...
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {autoResumeCountdown !== null && (
              <button
                type="button"
                onClick={() => setAutoResumeCountdown(null)}
                className="rounded-lg border border-amber-400/70 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40"
              >
                Pause Auto-Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleResumeCheckpoint()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Resume Now</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoResumeCountdown(null);
                clearSeriesCheckpoint();
                setPendingCheckpoint(null);
              }}
              className="rounded-lg border border-amber-400/60 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Live Generation Progress Bar */}
      {isGenerating && (
        <div className="space-y-2 rounded-xl border border-amber-400/40 bg-slate-900 p-4 text-white shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              <span>{genStatus || 'Generating series episodes...'}</span>
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20"
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Pause &amp; Save</span>
            </button>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-teal-400 transition-all duration-500"
              style={{ width: `${Math.max(4, genProgressPct)}%` }}
            />
          </div>
        </div>
      )}

      {genError && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          {genError}
        </div>
      )}

      {/* New Series Creator Panel */}
      {showCreator && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Launch a New Film or Drama Series
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose an Afaan Oromoo prestige starter or write your own story concept. The studio
              builds the Series Bible automatically and begins writing connected episodes.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {CURATED_DRAMA_STARTERS.map((starter) => (
              <button
                key={starter.id}
                type="button"
                onClick={() => {
                  setPremise(starter.premise);
                  setGenre(starter.genre);
                  setTone(starter.tone);
                  setEraSetting(starter.eraSetting);
                  setLanguage(starter.language);
                }}
                className={`rounded-xl border p-3.5 text-left transition ${
                  premise === starter.premise
                    ? 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-slate-50 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-800/50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {starter.label}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {starter.genre}
                </div>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Series Premise &amp; Central Conflict
            </label>
            <textarea
              rows={3}
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="Describe the family, romance, mystery, or historical world of your series..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Genre
              </label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {GENRE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tone &amp; Visual Feel
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Era &amp; Setting
              </label>
              <input
                type="text"
                value={eraSetting}
                onChange={(e) => setEraSetting(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Episodes per Season: {targetEpisodes}
              </label>
              <input
                type="range"
                min={2}
                max={12}
                value={targetEpisodes}
                onChange={(e) => setTargetEpisodes(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Scenes per Episode: {targetScenes} (~{dailySchedule.minEpisodeMinutes}+ min)
              </label>
              <input
                type="range"
                min={9}
                max={14}
                value={Math.max(9, Math.min(14, targetScenes))}
                onChange={(e) => setTargetScenes(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Auto-Write Opening Episodes: {initialAutoBatch}
              </label>
              <input
                type="range"
                min={0}
                max={Math.min(6, targetEpisodes)}
                value={Math.min(initialAutoBatch, targetEpisodes)}
                onChange={(e) => setInitialAutoBatch(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={autoResumeEnabled}
                onChange={(e) => setAutoResumeEnabled(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Auto-checkpoint progress after every completed episode</span>
            </label>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void handleCreateSeries()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-500 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>Create Series &amp; Auto-Generate</span>
            </button>
          </div>
        </section>
      )}

      {/* Active Series Workspace */}
      {activeSeries && !showCreator && (
        <div className="space-y-5">
          {/* Series Library Switcher */}
          {seriesList.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {seriesList.map((ser) => (
                <button
                  key={ser.id}
                  type="button"
                  onClick={() => {
                    setSelectedSeriesId(ser.id);
                    setSelectedEpisodeId(ser.episodes[ser.episodes.length - 1]?.id ?? null);
                  }}
                  className={`shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    ser.id === activeSeries.id
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {ser.title} · S{ser.currentSeason} ({ser.episodes.length} ep)
                </button>
              ))}
            </div>
          )}

          {/* Series Bible & Cast Panel */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowBible((v) => !v)}
                className="flex flex-1 items-center gap-3 text-left"
              >
                <Clapperboard className="h-5 w-5 text-amber-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activeSeries.title}
                  </h2>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {activeSeries.bible.tagline || activeSeries.genre} ·{' '}
                    {LANGUAGE_LABELS[activeSeries.language]} · Season {activeSeries.currentSeason}
                  </p>
                </div>
                {showBible ? (
                  <ChevronUp className="ml-auto h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="ml-auto h-4 w-4 text-slate-400" />
                )}
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={() => void buildPresentationPdf(activeSeries, { autoDownload: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileDown className="h-3.5 w-3.5" />
                  )}
                  <span>{isGeneratingPdf ? 'Building PDF...' : 'Presentation PDF'}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${activeSeries.title}`}
                  onClick={() => void handleDeleteSeries(activeSeries)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {pdfError && (
              <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {pdfError}
              </div>
            )}

            {readyPdf && readyPdf.seriesId === activeSeries.id && (
              <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/70 bg-amber-50/80 px-3.5 py-2.5 text-xs dark:border-amber-700/60 dark:bg-amber-950/30">
                <div className="flex items-center gap-2 text-amber-950 dark:text-amber-100">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    <strong>
                      {readyPdf.scope === 'episode'
                        ? 'Episode Presentation PDF ready:'
                        : 'Complete Series Presentation PDF ready:'}
                    </strong>{' '}
                    {readyPdf.pageCount} pages · {readyPdf.episodeCount} ep ·{' '}
                    {formatBytes(readyPdf.sizeBytes)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={readyPdf.url}
                    download={readyPdf.fileName}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF</span>
                  </a>
                  {canShareBlobFile(readyPdf.fileName, 'application/pdf') && (
                    <button
                      type="button"
                      onClick={() => void handleSharePdf()}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/60 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {showBible && (
              <div className="space-y-5 p-5">
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="lg:col-span-2 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Logline &amp; Season Arc
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {activeSeries.bible.logline}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {activeSeries.bible.seasonArc}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Open Continuation Threads ({activeSeries.unresolvedThreads.length})</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {activeSeries.unresolvedThreads.slice(0, 6).map((t, i) => (
                        <li key={i} className="leading-snug">
                          • {t}
                        </li>
                      ))}
                      {activeSeries.unresolvedThreads.length === 0 && (
                        <li className="italic text-slate-400">All major threads resolved!</li>
                      )}
                    </ul>
                    {activeSeries.resolvedThreads.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                        Resolved so far: {activeSeries.resolvedThreads.length}
                      </div>
                    )}
                  </div>
                </div>

                {activeSeries.bible.characters.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Users className="h-3.5 w-3.5" />
                      <span>Ensemble Cast &amp; Character Voices</span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {activeSeries.bible.characters.map((ch, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs text-slate-900 dark:text-white">
                              {ch.name}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-700 dark:bg-slate-800 dark:text-amber-300">
                              <Mic className="h-2.5 w-2.5" />
                              {ch.voiceName}
                            </span>
                          </div>
                          <div className="text-[11px] text-amber-700 dark:text-amber-400">
                            {ch.role} · {ch.ageGroup}
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {ch.currentState || ch.arcSummary}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Elegant Continuation Control Bar */}
          <section className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-slate-900 to-slate-950 p-4 text-white shadow-lg space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="flex-1 space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Director’s Continuation Guidance (Optional)
                </label>
                <input
                  type="text"
                  value={directorNotes}
                  onChange={(e) => setDirectorNotes(e.target.value)}
                  placeholder="Guide the next twist, romance, revelation, or confrontation..."
                  className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pt-4">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void handleContinueNext(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>
                    Continue S{activeSeries.currentSeason}E
                    {String(nextEpNumber).padStart(2, '0')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void handleContinueNext(3)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-60"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  <span>Auto-Write Next 3</span>
                </button>
                {nextEpNumber <= activeSeries.targetEpisodesPerSeason && (
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleAutoWriteFullSeason()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/50 bg-teal-500/20 px-3.5 py-2 text-xs font-semibold text-teal-200 transition hover:bg-teal-500/30 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Auto-Write Full Season</span>
                  </button>
                )}
                {activeSeries.episodes.length >= activeSeries.targetEpisodesPerSeason && (
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleStartNewSeason()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/50 bg-teal-500/20 px-3.5 py-2 text-xs font-semibold text-teal-200 transition hover:bg-teal-500/30 disabled:opacity-60"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Start Season {activeSeries.currentSeason + 1}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoResumeEnabled}
                  onChange={(e) => setAutoResumeEnabled(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Auto-resume interrupted episode batches on reload</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRenderFilm}
                  onChange={(e) => setAutoRenderFilm(e.target.checked)}
                  className="accent-teal-400"
                />
                <span>
                  Auto-render animated film video with natural sound after writing each episode
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoGeneratePdf}
                  onChange={(e) => toggleAutoGeneratePdf(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>
                  Auto-present every episode as its own separate PDF (+ complete series dossier)
                </span>
              </label>
            </div>
          </section>

          {/* Per-Episode Standalone Presentations */}
          {activeSeries.episodes.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    <FileText className="h-3.5 w-3.5" />
                    <span>
                      Episode Presentations ({Object.keys(episodePdfMap).filter((id) =>
                        activeSeries.episodes.some((e) => e.id === id)
                      ).length}
                      /{activeSeries.episodes.length} Separate PDFs Ready)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Every episode is automatically presented separately with its own cover, table of
                    contents, screenplay, and continuity notes.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {autoPdfStatus && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {autoPdfStatus}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isRebuildingAllPdfs || isGenerating}
                    onClick={() => void handleRebuildAllEpisodePdfs(activeSeries)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isRebuildingAllPdfs ? 'animate-spin' : ''}`}
                    />
                    <span>Rebuild All Episode PDFs</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {[...activeSeries.episodes]
                  .sort((a, b) =>
                    a.seasonNumber !== b.seasonNumber
                      ? a.seasonNumber - b.seasonNumber
                      : a.episodeNumber - b.episodeNumber
                  )
                  .map((ep) => {
                    const code = `S${String(ep.seasonNumber).padStart(2, '0')}E${String(
                      ep.episodeNumber
                    ).padStart(2, '0')}`;
                    const pdfEntry = episodePdfMap[ep.id];
                    const cachedVideo = episodeVideoUrls[ep.id];
                    const cachedAudio = episodeAudioUrls[ep.id];
                    const isSelected = activeEpisode?.id === ep.id;
                    return (
                      <div
                        key={ep.id}
                        className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                          isSelected
                            ? 'border-amber-500 bg-amber-50/50 dark:border-amber-400/80 dark:bg-amber-950/20'
                            : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-amber-700 dark:text-amber-400">
                              {code}
                            </span>
                            <span
                              className={`text-[10px] font-mono ${
                                ep.estimatedMinutes >= 20
                                  ? 'font-semibold text-teal-700 dark:text-teal-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ep.estimatedMinutes} min · {ep.scenes.length} sc
                            </span>
                          </div>
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                            {ep.title}
                          </h3>
                          <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                            {ep.logline}
                          </p>
                        </div>

                        <div className="mt-3 space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {pdfEntry ? (
                              <>
                                <a
                                  href={pdfEntry.url}
                                  download={pdfEntry.fileName}
                                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400"
                                >
                                  <FileDown className="h-3 w-3" />
                                  <span>
                                    PDF ({pdfEntry.pageCount}p · {formatBytes(pdfEntry.sizeBytes)})
                                  </span>
                                </a>
                                {canShareBlobFile(pdfEntry.fileName, 'application/pdf') && (
                                  <button
                                    type="button"
                                    aria-label={`Share ${code} PDF`}
                                    onClick={() =>
                                      void handleShareEpisodePdf(
                                        pdfEntry,
                                        `${activeSeries.title} ${code} — ${ep.title}`
                                      )
                                    }
                                    className="rounded-lg border border-amber-300 bg-white p-1.5 text-amber-900 hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                                  >
                                    <Share2 className="h-3 w-3" />
                                  </button>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isGeneratingPdf}
                                onClick={() =>
                                  void buildPresentationPdf(activeSeries, {
                                    episodeId: ep.id,
                                    autoDownload: true,
                                  })
                                }
                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-60"
                              >
                                <FileDown className="h-3 w-3" />
                                <span>Generate {code} PDF</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedEpisodeId(ep.id)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              Present
                            </button>
                          </div>
                          {(cachedAudio || cachedVideo) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {cachedAudio && (
                                <a
                                  href={cachedAudio.url}
                                  download={cachedAudio.fileName}
                                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-teal-300 transition hover:bg-slate-800"
                                >
                                  <Headphones className="h-3 w-3" />
                                  <span>MP3 ({formatBytes(cachedAudio.sizeBytes)})</span>
                                </a>
                              )}
                              {cachedVideo && (
                                <a
                                  href={cachedVideo.url}
                                  download={cachedVideo.fileName}
                                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-teal-600"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>
                                    {cachedVideo.mimeType.includes('webm') ? 'WebM' : 'MP4'} (
                                    {formatBytes(cachedVideo.sizeBytes)})
                                  </span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          {/* Episode Rail + Reader / Screening Room */}
          <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
            {/* Episode Rail */}
            <aside className="space-y-2">
              <div className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Episodes ({activeSeries.episodes.length})
              </div>
              {activeSeries.episodes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  No episodes written yet. Click <strong>Continue S1E01</strong> above to begin!
                </div>
              ) : (
                <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                  {activeSeries.episodes.map((ep) => {
                    const selected = activeEpisode?.id === ep.id;
                    const code = `S${ep.seasonNumber}E${String(ep.episodeNumber).padStart(2, '0')}`;
                    const cachedVideo = episodeVideoUrls[ep.id];
                    const cachedAudio = episodeAudioUrls[ep.id];
                    return (
                      <div
                        key={ep.id}
                        className={`rounded-xl border transition ${
                          selected
                            ? 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-950/30'
                            : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedEpisodeId(ep.id)}
                          className="w-full p-3 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-amber-700 dark:text-amber-400">
                              {code}
                            </span>
                            <span
                              className={`flex items-center gap-1 text-[10px] ${
                                ep.estimatedMinutes >= 20
                                  ? 'font-semibold text-teal-700 dark:text-teal-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ep.hasLocalVideo && (
                                <CheckCircle2 className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                              )}
                              {ep.estimatedMinutes} min
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                            {ep.title}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {ep.logline}
                          </div>
                        </button>
                        {(cachedVideo || cachedAudio || episodePdfMap[ep.id]) && (
                          <div className="space-y-1.5 border-t border-slate-200/70 px-3 py-2 dark:border-slate-800">
                            {episodePdfMap[ep.id] && (
                              <a
                                href={episodePdfMap[ep.id].url}
                                download={episodePdfMap[ep.id].fileName}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400"
                              >
                                <FileDown className="h-3 w-3" />
                                <span>
                                  {code} PDF ({episodePdfMap[ep.id].pageCount}p ·{' '}
                                  {formatBytes(episodePdfMap[ep.id].sizeBytes)})
                                </span>
                              </a>
                            )}
                            {cachedAudio && (
                              <a
                                href={cachedAudio.url}
                                download={cachedAudio.fileName}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-teal-300 transition hover:bg-slate-800"
                              >
                                <Headphones className="h-3 w-3" />
                                <span>
                                  Download MP3 ({formatBytes(cachedAudio.sizeBytes)})
                                </span>
                              </a>
                            )}
                            {cachedVideo && (
                              <a
                                href={cachedVideo.url}
                                download={cachedVideo.fileName}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-teal-600"
                              >
                                <Download className="h-3 w-3" />
                                <span>
                                  Download {cachedVideo.mimeType.includes('webm') ? 'WebM' : 'MP4'} (
                                  {formatBytes(cachedVideo.sizeBytes)})
                                </span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* Screening Room + Screenplay Reader */}
            {activeEpisode ? (
              <div className="space-y-5 min-w-0">
                {/* Episode Film Screening Card */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="relative bg-slate-950">
                    {activeVideoUrl ? (
                      <video
                        key={activeVideoUrl}
                        src={activeVideoUrl}
                        poster={activeEpisode.videoPosterDataUrl}
                        controls
                        playsInline
                        className="aspect-video w-full bg-black object-contain"
                      />
                    ) : (
                      <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-slate-950">
                        <img
                          src={
                            activeEpisode.scenes[0]?.backdropHint === 'evening'
                              ? DRAMA_BACKDROPS.evening
                              : DRAMA_BACKDROPS.highlands
                          }
                          alt="Episode preview backdrop"
                          className="absolute inset-0 h-full w-full object-cover opacity-40"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/30" />
                        <div className="relative z-10 px-6 text-center space-y-2 max-w-lg">
                          <div className="font-mono text-xs uppercase tracking-[0.2em] text-amber-300">
                            Season {activeEpisode.seasonNumber} · Episode{' '}
                            {activeEpisode.episodeNumber}
                          </div>
                          <h3 className="font-display text-2xl font-bold text-white">
                            {activeEpisode.title}
                          </h3>
                          <p className="text-xs text-slate-300">{activeEpisode.logline}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 p-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <NativeSpeakerPicker
                        language={activeSeries.language}
                        selectedSpeakerId={nativeSpeaker.id}
                        onSelectSpeaker={setNativeSpeaker}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Film video aspect ratio"
                          value={aspectRatio}
                          onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="16:9">16:9 Cinema Widescreen</option>
                          <option value="9:16">9:16 Mobile Vertical</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enableAnimatedActors}
                            onChange={(e) => setEnableAnimatedActors(e.target.checked)}
                            className="accent-teal-500"
                          />
                          <span>Animated Talking Portraits</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enableAmbientSound}
                            onChange={(e) => setEnableAmbientSound(e.target.checked)}
                            className="accent-teal-500"
                          />
                          <span>Ambient Cinema Sound</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={preferOfflineVoice}
                            onChange={(e) => setPreferOfflineVoice(e.target.checked)}
                            className="accent-amber-500"
                          />
                          {preferOfflineVoice ? (
                            <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5 text-amber-500" />
                          )}
                          <span>Instant Offline Voice</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isRenderingAudio ? (
                          <button
                            type="button"
                            onClick={() => audioAbortRef.current?.abort()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            Cancel Audio ({audioRenderPct}%)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isRenderingVideo}
                            onClick={() => void handleRenderAudio()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-teal-300 transition hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Headphones className="h-3.5 w-3.5" />
                            <span>
                              {activeAudioUrl ? 'Re-Render Audio (MP3)' : 'Render Audio Only (MP3)'}
                            </span>
                          </button>
                        )}
                        {isRenderingVideo ? (
                          <button
                            type="button"
                            onClick={() => videoAbortRef.current?.abort()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            Cancel Render ({renderPct}%)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isRenderingAudio}
                            onClick={() => void handleRenderVideo()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-600 disabled:opacity-50"
                          >
                            {activeVideoUrl ? (
                              <RefreshCw className="h-3.5 w-3.5" />
                            ) : (
                              <Film className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {activeVideoUrl ? 'Re-Render Video + Audio' : 'Render Video + Audio'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isRenderingAudio && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                          <span>{audioRenderLabel}</span>
                          <span className="font-mono">{audioRenderPct}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-amber-500 transition-all"
                            style={{ width: `${Math.max(4, audioRenderPct)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {audioRenderError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                        {audioRenderError}
                      </div>
                    )}

                    {isRenderingVideo && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                          <span>{renderLabel}</span>
                          <span className="font-mono">{renderPct}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${Math.max(4, renderPct)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {renderError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                        {renderError}
                      </div>
                    )}

                    {activeVideoUrl && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800/60 dark:bg-teal-950/30">
                        <div className="text-xs text-teal-900 dark:text-teal-200">
                          <strong>Ready to download:</strong> {activeVideoFileName} (
                          {formatBytes(activeVideoBlob?.size)})
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={activeVideoUrl}
                            download={activeVideoFileName}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>
                              Download {activeVideoMime.includes('webm') ? 'WebM' : 'MP4'}
                            </span>
                          </a>
                          {activeSrt && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadTextBlob(
                                  activeSrt,
                                  `${activeVideoFileName.replace(/\.(mp4|webm)$/i, '')}.srt`,
                                  'text/plain;charset=utf-8'
                                )
                              }
                              className="rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200"
                            >
                              .SRT
                            </button>
                          )}
                          {activeVtt && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadTextBlob(
                                  activeVtt,
                                  `${activeVideoFileName.replace(/\.(mp4|webm)$/i, '')}.vtt`,
                                  'text/vtt;charset=utf-8'
                                )
                              }
                              className="rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200"
                            >
                              .VTT
                            </button>
                          )}
                          {shareSupported && (
                            <button
                              type="button"
                              onClick={() => void handleShareVideo()}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              <span>Save / Share</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {activeAudioUrl && (
                      <div className="space-y-2.5 rounded-xl border border-slate-300 bg-slate-950 p-3 text-white dark:border-slate-700">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-200">
                            <Headphones className="h-4 w-4 text-teal-400 shrink-0" />
                            <span>
                              <strong>Audio ready to download:</strong> {activeAudioFileName} (
                              {formatBytes(activeAudioBlob?.size)})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={activeAudioUrl}
                              download={activeAudioFileName}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Download MP3 Audio</span>
                            </a>
                            {audioShareSupported && (
                              <button
                                type="button"
                                onClick={() => void handleShareAudio()}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                                <span>Share Audio</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <audio
                          key={activeAudioUrl}
                          src={activeAudioUrl}
                          controls
                          className="h-9 w-full"
                        />
                      </div>
                    )}
                  </div>
                </section>

                {/* Prestige Screenplay Reader */}
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                    <div>
                      <div className="font-mono text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                        {activeSeries.title} · S{activeEpisode.seasonNumber}E
                        {String(activeEpisode.episodeNumber).padStart(2, '0')}
                      </div>
                      <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                        {activeEpisode.title}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {activeEpisode.logline}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isGeneratingPdf}
                        onClick={() =>
                          void buildPresentationPdf(activeSeries, {
                            episodeId: activeEpisode.id,
                            autoDownload: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                      >
                        <FileDown className="h-3 w-3" />
                        <span>Episode PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextBlob(
                            formatEpisodeAsFountain(activeSeries, activeEpisode),
                            `${activeEpisode.id}.fountain`,
                            'text/plain;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <FileText className="h-3 w-3" />
                        .FOUNTAIN
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextBlob(
                            formatEpisodeAsMarkdown(activeSeries, activeEpisode),
                            `${activeEpisode.id}.md`,
                            'text/markdown;charset=utf-8'
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        .MD
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextBlob(
                            formatEpisodeAsPlainText(activeSeries, activeEpisode),
                            `${activeEpisode.id}.txt`,
                            'text/plain;charset=utf-8'
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        .TXT
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextBlob(
                            formatSeriesAsJson(activeSeries),
                            `${activeSeries.id}-bible.json`,
                            'application/json;charset=utf-8'
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Series .JSON
                      </button>
                    </div>
                  </div>

                  {/* Previously On Recap */}
                  {activeEpisode.previouslyOn && (
                    <div className="rounded-xl border border-amber-300/70 bg-amber-50/80 p-4 dark:border-amber-700/60 dark:bg-amber-950/30">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-amber-800 dark:text-amber-300">
                        Previously on {activeSeries.title}...
                      </div>
                      <p className="mt-1.5 text-sm italic leading-relaxed text-amber-950 dark:text-amber-100">
                        {activeEpisode.previouslyOn}
                      </p>
                    </div>
                  )}

                  {/* Episode Continuity Ledger */}
                  {(activeEpisode.resolvedThreads.length > 0 ||
                    activeEpisode.newThreads.length > 0 ||
                    activeEpisode.updatedCharacterArcs.length > 0) && (
                    <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-3">
                      <div className="space-y-1">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                          Threads Resolved ({activeEpisode.resolvedThreads.length})
                        </div>
                        {activeEpisode.resolvedThreads.length > 0 ? (
                          <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                            {activeEpisode.resolvedThreads.slice(0, 4).map((t, i) => (
                              <li key={i}>✓ {t}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="italic text-slate-400">Carries open mysteries forward</p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                          New Threads Opened ({activeEpisode.newThreads.length})
                        </div>
                        {activeEpisode.newThreads.length > 0 ? (
                          <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                            {activeEpisode.newThreads.slice(0, 4).map((t, i) => (
                              <li key={i}>→ {t}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="italic text-slate-400">No new mysteries planted</p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                          Character Arc Shifts
                        </div>
                        {activeEpisode.updatedCharacterArcs.length > 0 ? (
                          <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                            {activeEpisode.updatedCharacterArcs.slice(0, 3).map((a, i) => (
                              <li key={i}>
                                <strong>{a.name}:</strong> {a.currentState}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="italic text-slate-400">Arcs held steady</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Cold Open */}
                  {activeEpisode.coldOpenHook && (
                    <div className="space-y-1">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Cold Open Hook
                      </div>
                      <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                        {activeEpisode.coldOpenHook}
                      </p>
                    </div>
                  )}

                  {/* Scenes */}
                  <div className="space-y-6">
                    {activeEpisode.scenes.map((scene) => (
                      <article
                        key={scene.sceneNumber}
                        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                          <h3 className="font-mono text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-amber-300">
                            Scene {scene.sceneNumber} · {scene.slugline}
                          </h3>
                          <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                            {scene.lightingMood}
                          </span>
                        </div>

                        {(scene.cameraDirection || scene.soundAndMusicCue) && (
                          <div className="grid gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 sm:grid-cols-2">
                            {scene.cameraDirection && (
                              <div className="flex items-start gap-1.5">
                                <Camera className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                                <span>{scene.cameraDirection}</span>
                              </div>
                            )}
                            {scene.soundAndMusicCue && (
                              <div className="flex items-start gap-1.5">
                                <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-500" />
                                <span>{scene.soundAndMusicCue}</span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="space-y-3 font-serif text-sm leading-relaxed">
                          {scene.beats.map((beat, bIdx) => {
                            if (beat.type === 'dialogue') {
                              return (
                                <div key={bIdx} className="mx-auto max-w-xl text-center space-y-0.5">
                                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                                    {beat.speaker || 'CHARACTER'}
                                  </div>
                                  {beat.parenthetical && (
                                    <div className="text-xs italic text-slate-500">
                                      ({beat.parenthetical})
                                    </div>
                                  )}
                                  <p className="text-slate-800 dark:text-slate-100">{beat.text}</p>
                                </div>
                              );
                            }
                            if (beat.type === 'voiceover') {
                              return (
                                <div
                                  key={bIdx}
                                  className="border-l-2 border-teal-500 pl-3 italic text-slate-700 dark:text-teal-200"
                                >
                                  <span className="mr-1.5 font-mono text-[10px] font-bold uppercase not-italic text-teal-700 dark:text-teal-400">
                                    {beat.speaker || 'Narrator'} (V.O.)
                                  </span>
                                  {beat.text}
                                </div>
                              );
                            }
                            if (beat.type === 'cue') {
                              return (
                                <div
                                  key={bIdx}
                                  className="font-mono text-[11px] uppercase tracking-wide text-amber-700 dark:text-amber-400"
                                >
                                  ▸ {beat.text}
                                </div>
                              );
                            }
                            return (
                              <p key={bIdx} className="text-slate-700 dark:text-slate-300">
                                {beat.text}
                              </p>
                            );
                          })}
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* Cliffhanger & Next Episode Bridge */}
                  <div className="rounded-xl border border-amber-500/40 bg-slate-950 p-5 text-white space-y-3">
                    <div className="space-y-1">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                        Cliffhanger Ending
                      </div>
                      <p className="text-sm leading-relaxed text-slate-100">
                        {activeEpisode.cliffhangerEnding}
                      </p>
                    </div>
                    {activeEpisode.nextEpisodeBridge && (
                      <div className="border-t border-white/10 pt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-0.5">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                            Next Episode Bridge
                          </div>
                          <p className="text-xs italic text-slate-300">
                            {activeEpisode.nextEpisodeBridge}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isGenerating}
                          onClick={() => void handleContinueNext(1)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                        >
                          <span>Continue Next Episode</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
