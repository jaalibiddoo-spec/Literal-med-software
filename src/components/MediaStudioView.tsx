import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Download,
  Film,
  Music,
  Volume2,
  AlertCircle,
  X,
  FileUp,
  Maximize2,
  BookOpenCheck,
  Subtitles,
  Loader2,
} from 'lucide-react';
import type {
  AudioEngineMode,
  CharacterAgeGroup,
  CharacterGender,
  CharacterVoiceProfile,
  DataUsageMode,
  DocumentProject,
  ExportSettings,
  GeminiVoiceName,
  GeneratedMediaArtifact,
  OromoTonePresetId,
  SupportedLanguage,
  VideoResolutionId,
  VideoThemeId,
  VoiceAvailability,
} from '../types/studio';
import {
  activatePhoneSpeakerSession,
  encodeAudioBufferToFixedSizeMp3,
  formatAudioClock,
  getVoiceKey,
  OROMO_OS_BUILTIN_FORMANT,
  OROMO_OS_BUILTIN_NEURAL,
  playMediaElementOnSpeaker,
  renderGeminiTtsAudio,
  renderLocalTtsServerAudio,
  renderOfflineFormantAudio,
  speakSegmentsWithBrowserTts,
  synthesizeAfaanOromooSampleAudio,
  type SegmentTiming,
} from '../utils/audioEngine';
import {
  assignVoiceForPersona,
  extractCharacterCastFromTexts,
  formatCharacterBadge,
} from '../utils/characterVoiceEngine';
import {
  VIDEO_THEMES,
  drawVideoFrame,
  generateSrtSubtitles,
  generateVttSubtitles,
  parseResolution,
  renderProjectToMp4Blob,
  renderProjectToVideoBlob,
} from '../utils/videoEngine';
import { LANGUAGE_LABELS } from '../utils/languageEngine';
import {
  DEFAULT_OROMO_TONE_PRESET,
  OROMO_READER_VOICES,
  OROMO_TONE_PRESETS,
} from '../utils/oromoReaderProfile';
import {
  clearSegmentAudioCache,
  getSegmentAudioCacheStats,
} from '../utils/segmentAudioCache';
import {
  saveExportedFileToLocalStore,
  triggerLocalFileDownload,
} from '../utils/localArchive';
import { parseLocalFileToProject } from '../utils/docxParser';

interface MediaStudioViewProps {
  project: DocumentProject;
  settings: ExportSettings;
  voices: VoiceAvailability;
  preferredVoices: Record<SupportedLanguage, string>;
  artifacts: GeneratedMediaArtifact[];
  autoExportIntent?: 'audio' | 'video' | null;
  onClearExportIntent?: () => void;
  onUploadDocument?: (project: DocumentProject, intent?: 'audio' | 'video') => void;
  onOpenOromoReader?: (project: DocumentProject) => void;
  onUpdateProject?: (updated: DocumentProject) => void;
  onChangeSettings: (next: ExportSettings) => void;
  onChangePreferredVoice: (lang: SupportedLanguage, voiceUri: string) => void;
  onArtifactCreated: (artifact: GeneratedMediaArtifact) => void;
  onSavedToLocalStore?: () => void;
}

const GEMINI_VOICES = OROMO_READER_VOICES;

function buildPreviewTimeline(
  project: DocumentProject,
  settings: ExportSettings
): { timings: SegmentTiming[]; totalSec: number } {
  const pauseSec = Math.max(0.2, settings.pauseBetweenSegmentsMs / 1000);
  let cursor = settings.includeTitleCard ? 2.2 : 0.3;
  const timings: SegmentTiming[] = [];

  for (const seg of project.segments) {
    const dur = Math.max(
      1.8,
      seg.estimatedDurationSec / Math.max(0.5, settings.speechRate)
    );
    const words = seg.text.split(/\s+/).filter(Boolean);
    const totalChars = Math.max(
      1,
      words.reduce((acc, w) => acc + Math.max(2, w.length), 0)
    );
    let wordCursor = cursor;
    const wordTimings = words.map((w) => {
      const wDur = dur * (Math.max(2, w.length) / totalChars);
      const item = { word: w, startSec: wordCursor, endSec: wordCursor + wDur };
      wordCursor += wDur;
      return item;
    });

    timings.push({
      segmentId: seg.id,
      startSec: cursor,
      endSec: cursor + dur,
      wordTimings,
    });
    cursor += dur + pauseSec;
  }

  return { timings, totalSec: Math.max(2.5, cursor + 0.4) };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(sec: number): string {
  return formatAudioClock(sec);
}

export const MediaStudioView: React.FC<MediaStudioViewProps> = ({
  project,
  settings,
  voices,
  preferredVoices,
  artifacts,
  autoExportIntent,
  onClearExportIntent,
  onUploadDocument,
  onOpenOromoReader,
  onUpdateProject,
  onChangeSettings,
  onChangePreferredVoice,
  onArtifactCreated,
  onSavedToLocalStore,
}) => {
  const [isParsingUpload, setIsParsingUpload] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewTime, setPreviewTime] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isTtsPlaying, setIsTtsPlaying] = useState(false);
  const [liveSpeakerLabel, setLiveSpeakerLabel] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState<{
    active: boolean;
    kind: 'audio' | 'video' | null;
    pct: number;
    label: string;
  }>({ active: false, kind: null, pct: 0, label: '' });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playingArtifactId, setPlayingArtifactId] = useState<string | null>(null);
  const [renderedTimings, setRenderedTimings] = useState<SegmentTiming[] | null>(null);
  const [showAllLangVoices, setShowAllLangVoices] = useState(false);
  const [samplePreviewState, setSamplePreviewState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [osOromoTesting, setOsOromoTesting] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const stopTtsRef = useRef<(() => void) | null>(null);
  const stopOsTestRef = useRef<(() => void) | null>(null);
  const sampleAbortRef = useRef<AbortController | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleAudioUrlRef = useRef<string | null>(null);
  const mediaRefs = useRef<Record<string, HTMLMediaElement | null>>({});

  const refreshCacheStats = useCallback(async () => {
    const stats = await getSegmentAudioCacheStats();
    setCacheStats(stats);
  }, []);

  useEffect(() => {
    void refreshCacheStats();
  }, [refreshCacheStats, artifacts.length]);

  useEffect(() => {
    setRenderedTimings(null);
  }, [project.id]);

  const resolvedCast = useMemo<CharacterVoiceProfile[]>(() => {
    return extractCharacterCastFromTexts(
      project.segments.map((s) => s.text),
      project.characterCast ?? [],
      settings.geminiVoiceName
    );
  }, [project.segments, project.characterCast, settings.geminiVoiceName]);

  const handleUpdateCharacterProfile = (
    charId: string,
    patch: Partial<Pick<CharacterVoiceProfile, 'gender' | 'ageGroup' | 'voiceName'>>
  ) => {
    const nextCast = resolvedCast.map((ch, idx) => {
      if (ch.id !== charId) return ch;
      const nextGender = patch.gender ?? ch.gender;
      const nextAge = patch.ageGroup ?? ch.ageGroup;
      const personaChanged =
        (patch.gender !== undefined && patch.gender !== ch.gender) ||
        (patch.ageGroup !== undefined && patch.ageGroup !== ch.ageGroup);
      const spec = assignVoiceForPersona(
        nextGender,
        nextAge,
        idx,
        settings.geminiVoiceName
      );
      return {
        ...ch,
        gender: nextGender,
        ageGroup: nextAge,
        voiceName: patch.voiceName ?? (personaChanged ? spec.voiceName : ch.voiceName),
        voiceStyle: personaChanged ? spec.voiceStyle : ch.voiceStyle,
      };
    });
    onUpdateProject?.({
      ...project,
      characterCast: nextCast,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleArtifactSpeaker = async (art: GeneratedMediaArtifact) => {
    setErrorMsg(null);
    const el = mediaRefs.current[art.id];
    if (!el) return;

    Object.entries(mediaRefs.current).forEach(([id, other]) => {
      if (id !== art.id && other && !other.paused) {
        other.pause();
      }
    });

    if (!el.paused) {
      el.pause();
      setPlayingArtifactId(null);
      return;
    }

    try {
      await playMediaElementOnSpeaker(el, art.fileName);
      setPlayingArtifactId(art.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not start speaker playback: ${err.message}`
          : 'Tap the player play button directly to start phone speaker audio.'
      );
    }
  };

  const previewTimeline = useMemo(
    () => buildPreviewTimeline(project, settings),
    [project, settings]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { width, height } = parseResolution(settings.videoResolution);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawVideoFrame(
      ctx,
      width,
      height,
      project,
      settings,
      previewTime,
      previewTimeline.totalSec,
      previewTimeline.timings
    );
  }, [project, settings, previewTime, previewTimeline]);

  useEffect(() => {
    if (!isPreviewPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setPreviewTime((prev) => {
        const next = prev + dt;
        if (next >= previewTimeline.totalSec) {
          setIsPreviewPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPreviewPlaying, previewTimeline.totalSec]);

  const stopOromoVoiceSample = useCallback(() => {
    sampleAbortRef.current?.abort();
    sampleAbortRef.current = null;
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current.src = '';
      sampleAudioRef.current = null;
    }
    if (sampleAudioUrlRef.current) {
      URL.revokeObjectURL(sampleAudioUrlRef.current);
      sampleAudioUrlRef.current = null;
    }
    setSamplePreviewState('idle');
  }, []);

  useEffect(() => {
    return () => {
      stopTtsRef.current?.();
      stopOsTestRef.current?.();
      abortControllerRef.current?.abort();
      stopOromoVoiceSample();
    };
  }, [stopOromoVoiceSample]);

  const handleToggleOsOromoTest = useCallback(() => {
    setErrorMsg(null);
    if (osOromoTesting) {
      stopOsTestRef.current?.();
      stopOsTestRef.current = null;
      setOsOromoTesting(false);
      return;
    }

    const testPhrase =
      'Baga nagaan dhuftan. Kun sagalee Afaan Oromoo Qubee addaa ti.';
    const testSeg: DocumentProject['segments'][number] = {
      id: `om_os_test_${Date.now()}`,
      index: 1,
      text: testPhrase,
      language: 'om',
      confidence: 1,
      phoneticText: testPhrase,
      wordCount: 10,
      estimatedDurationSec: 4,
    };

    setOsOromoTesting(true);
    const cancel = speakSegmentsWithBrowserTts(
      [testSeg],
      settings,
      preferredVoices,
      {
        onComplete: () => {
          setOsOromoTesting(false);
          stopOsTestRef.current = null;
        },
        onError: (msg) => {
          setOsOromoTesting(false);
          stopOsTestRef.current = null;
          setErrorMsg(msg);
        },
      },
      resolvedCast
    );
    stopOsTestRef.current = cancel;
  }, [osOromoTesting, preferredVoices, resolvedCast, settings]);

  const handleToggleOromoVoiceSample = useCallback(async () => {
    setErrorMsg(null);
    if (samplePreviewState !== 'idle') {
      stopOromoVoiceSample();
      return;
    }

    const omSeg = project.segments.find((s) => s.language === 'om' && s.text.trim().length > 0);
    const sampleText = omSeg
      ? omSeg.text.trim().slice(0, 170)
      : 'Baga nagaan dhuftan. Afaan Oromoo dubbisuu fi dhaggeeffachuun gammachuu guddaadha.';

    const controller = new AbortController();
    sampleAbortRef.current = controller;
    setSamplePreviewState('loading');

    try {
      const wavBlob = await synthesizeAfaanOromooSampleAudio(
        settings,
        sampleText,
        controller.signal
      );
      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(wavBlob);
      sampleAudioUrlRef.current = url;
      const audio = new Audio(url);
      sampleAudioRef.current = audio;
      audio.onended = () => {
        stopOromoVoiceSample();
      };
      audio.onerror = () => {
        stopOromoVoiceSample();
        setErrorMsg('Could not play the Afaan Oromoo voice sample on device audio.');
      };
      await playMediaElementOnSpeaker(audio, 'Afaan Oromoo Voice Sample');
      setSamplePreviewState('playing');
    } catch (err) {
      if (controller.signal.aborted) return;
      stopOromoVoiceSample();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not synthesize Afaan Oromoo voice sample.'
      );
    }
  }, [project.segments, samplePreviewState, settings, stopOromoVoiceSample]);

  const handleToggleLiveTts = () => {
    setErrorMsg(null);
    if (isTtsPlaying) {
      stopTtsRef.current?.();
      stopTtsRef.current = null;
      setIsTtsPlaying(false);
      setIsPreviewPlaying(false);
      setLiveSpeakerLabel(null);
      return;
    }

    setIsTtsPlaying(true);
    setIsPreviewPlaying(true);

    const cancel = speakSegmentsWithBrowserTts(
      project.segments,
      settings,
      preferredVoices,
      {
        onSegmentStart: (idx) => {
          const timing = previewTimeline.timings[idx];
          if (timing) {
            setPreviewTime(timing.startSec);
          }
        },
        onTurnStart: (_segIdx, turn) => {
          setLiveSpeakerLabel(
            turn.isNarrator
              ? 'Narrator'
              : `${turn.speakerName} (${formatCharacterBadge(turn.gender, turn.ageGroup)})`
          );
        },
        onComplete: () => {
          setIsTtsPlaying(false);
          setIsPreviewPlaying(false);
          setLiveSpeakerLabel(null);
          stopTtsRef.current = null;
        },
        onError: (msg) => {
          setErrorMsg(msg);
          setIsTtsPlaying(false);
          setIsPreviewPlaying(false);
          setLiveSpeakerLabel(null);
          stopTtsRef.current = null;
        },
      },
      resolvedCast
    );
    stopTtsRef.current = cancel;
  };

  const generateAudioInternal = useCallback(
    async (
      targetProject: DocumentProject,
      onProgress: (pct: number, label: string) => void,
      signal?: AbortSignal
    ) => {
      const castForProject =
        targetProject.id === project.id
          ? resolvedCast
          : extractCharacterCastFromTexts(
              targetProject.segments.map((s) => s.text),
              targetProject.characterCast ?? [],
              settings.geminiVoiceName
            );
      if (
        settings.audioMode === 'gemini-tts' ||
        settings.audioMode === 'afaan-oromoo-native'
      ) {
        return renderGeminiTtsAudio(
          targetProject.segments,
          settings,
          onProgress,
          signal,
          castForProject
        );
      }
      if (settings.audioMode === 'local-tts-server') {
        return renderLocalTtsServerAudio(targetProject.segments, settings, onProgress);
      }
      return renderOfflineFormantAudio(
        targetProject.segments,
        settings,
        onProgress,
        castForProject
      );
    },
    [project.id, resolvedCast, settings]
  );

  const handleExportAudio = useCallback(
    async (overrideProject?: DocumentProject, format: 'mp3' | 'wav' = 'wav') => {
      const targetProject = overrideProject ?? project;
      setErrorMsg(null);
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setRenderStatus({
        active: true,
        kind: 'audio',
        pct: 5,
        label: `Preparing ${format.toUpperCase()} narration renderer (supports up to 06:59:00)...`,
      });
      try {
        const rendered = await generateAudioInternal(
          targetProject,
          (pct, label) => setRenderStatus({ active: true, kind: 'audio', pct, label }),
          controller.signal
        );
        const safeName =
          targetProject.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-|-$/g, '') || 'document';
        let outBlob = rendered.wavBlob;
        let outMime = 'audio/wav';
        let fileName = `${safeName}.wav`;

        if (format === 'mp3') {
          setRenderStatus({
            active: true,
            kind: 'audio',
            pct: 90,
            label: `Encoding MP3 audio (${formatAudioClock(rendered.durationSec)})...`,
          });
          const mp3Res = await encodeAudioBufferToFixedSizeMp3(rendered);
          outBlob = mp3Res.mp3Blob;
          outMime = 'audio/mpeg';
          fileName = `${safeName}.mp3`;
        }

        await saveExportedFileToLocalStore({
          title: targetProject.title,
          fileName,
          kind: 'audio',
          mimeType: outMime,
          blob: outBlob,
          durationSec: rendered.durationSec,
        });
        setRenderedTimings(rendered.segmentTimings);
        void refreshCacheStats();
        onSavedToLocalStore?.();
        const url = URL.createObjectURL(outBlob);

        onArtifactCreated({
          id: `art_${Date.now().toString(36)}`,
          kind: 'audio',
          fileName,
          mimeType: outMime,
          blobUrl: url,
          sizeBytes: outBlob.size,
          durationSec: rendered.durationSec,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : `Failed to render ${format.toUpperCase()} audio.`
        );
      } finally {
        abortControllerRef.current = null;
        setRenderStatus({ active: false, kind: null, pct: 0, label: '' });
      }
    },
    [generateAudioInternal, onArtifactCreated, onSavedToLocalStore, project, refreshCacheStats]
  );

  const handleExportVideo = useCallback(
    async (overrideProject?: DocumentProject, format: 'mp4' | 'webm' = 'webm') => {
      const targetProject = overrideProject ?? project;
      setErrorMsg(null);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Unlock AudioContext immediately on user gesture before async TTS fetches
      let gestureAudioCtx: AudioContext | undefined;
      try {
        gestureAudioCtx = new AudioContext();
        if (gestureAudioCtx.state === 'suspended') {
          void gestureAudioCtx.resume().catch(() => undefined);
        }
      } catch {
        gestureAudioCtx = undefined;
      }

      setRenderStatus({
        active: true,
        kind: 'video',
        pct: 2,
        label: `Generating narration audio track for ${format.toUpperCase()} (up to 06:59:00)...`,
      });

      try {
        const renderedAudio = await generateAudioInternal(
          targetProject,
          (pct, label) =>
            setRenderStatus({
              active: true,
              kind: 'video',
              pct: Math.round(pct * 0.35),
              label,
            }),
          controller.signal
        );

        const videoResult =
          format === 'mp4'
            ? await renderProjectToMp4Blob(
                targetProject,
                settings,
                renderedAudio,
                (pct, label) => {
                  setRenderStatus({
                    active: true,
                    kind: 'video',
                    pct: 35 + Math.round(pct * 0.65),
                    label,
                  });
                },
                controller.signal,
                gestureAudioCtx
              )
            : await renderProjectToVideoBlob(
                targetProject,
                settings,
                renderedAudio,
                (pct, label) => {
                  setRenderStatus({
                    active: true,
                    kind: 'video',
                    pct: 35 + Math.round(pct * 0.65),
                    label,
                  });
                },
                controller.signal,
                gestureAudioCtx
              );

        const safeName =
          targetProject.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-|-$/g, '') || 'document';
        const videoExt = videoResult.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const fileName = `${safeName}.${videoExt}`;
        await saveExportedFileToLocalStore({
          title: targetProject.title,
          fileName,
          kind: 'video',
          mimeType: videoResult.mimeType,
          blob: videoResult.videoBlob,
          durationSec: videoResult.durationSec,
        });
        setRenderedTimings(renderedAudio.segmentTimings);
        void refreshCacheStats();
        onSavedToLocalStore?.();
        const url = URL.createObjectURL(videoResult.videoBlob);

        onArtifactCreated({
          id: `art_${Date.now().toString(36)}`,
          kind: 'video',
          fileName,
          mimeType: videoResult.mimeType,
          blobUrl: url,
          sizeBytes: videoResult.videoBlob.size,
          durationSec: videoResult.durationSec,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        if (err instanceof Error && err.message.toLowerCase().includes('cancel')) {
          setErrorMsg('Media export cancelled.');
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'Failed to encode video.'
          );
        }
      } finally {
        abortControllerRef.current = null;
        if (gestureAudioCtx && gestureAudioCtx.state !== 'closed') {
          void gestureAudioCtx.close().catch(() => undefined);
        }
        setRenderStatus({ active: false, kind: null, pct: 0, label: '' });
      }
    },
    [generateAudioInternal, onArtifactCreated, onSavedToLocalStore, project, refreshCacheStats, settings]
  );

  useEffect(() => {
    if (!autoExportIntent || renderStatus.active) return;
    onClearExportIntent?.();
    if (autoExportIntent === 'audio') {
      void handleExportAudio(project, 'mp3');
    } else if (autoExportIntent === 'video') {
      void handleExportVideo(project, 'mp4');
    }
  }, [
    autoExportIntent,
    handleExportAudio,
    handleExportVideo,
    onClearExportIntent,
    project,
    renderStatus.active,
  ]);

  const handleQuickUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    intent?: 'audio' | 'video'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setIsParsingUpload(true);
    try {
      const parsed = await parseLocalFileToProject(file, 'auto', settings.speechRate);
      if (parsed.segments.length === 0) {
        setErrorMsg(
          'No readable text paragraphs were found inside this document. Try a text-based .docx, .pdf, .rtf, or .txt file.'
        );
        return;
      }
      setPreviewTime(0);
      setIsPreviewPlaying(false);
      onUploadDocument?.(parsed, intent);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Failed to read document: ${err.message}`
          : 'Could not read the selected document.'
      );
    } finally {
      setIsParsingUpload(false);
    }
  };

  const { width: resW, height: resH } = parseResolution(settings.videoResolution);
  const isPortrait = resH > resW;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Audio &amp; Video Export Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Preview synchronized story slides and export long-form MP3, WAV, MP4, and WebM media up to 06:59:00.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const timings = renderedTimings ?? previewTimeline.timings;
              const srt = generateSrtSubtitles(project, timings);
              const safe =
                project.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
                'subtitles';
              triggerLocalFileDownload(new Blob([srt], { type: 'text/plain;charset=utf-8' }), `${safe}.srt`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Subtitles className="h-3.5 w-3.5" />
            <span>.SRT</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const timings = renderedTimings ?? previewTimeline.timings;
              const vtt = generateVttSubtitles(project, timings);
              const safe =
                project.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') ||
                'subtitles';
              triggerLocalFileDownload(new Blob([vtt], { type: 'text/vtt;charset=utf-8' }), `${safe}.vtt`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Subtitles className="h-3.5 w-3.5" />
            <span>.VTT</span>
          </button>

          <button
            type="button"
            disabled={renderStatus.active || isParsingUpload}
            onClick={() => void handleExportAudio(undefined, 'mp3')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Music className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>Export MP3</span>
          </button>

          <button
            type="button"
            disabled={renderStatus.active || isParsingUpload}
            onClick={() => void handleExportAudio(undefined, 'wav')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Music className="h-3.5 w-3.5" />
            <span>Export WAV</span>
          </button>

          <button
            type="button"
            disabled={renderStatus.active || isParsingUpload}
            onClick={() => void handleExportVideo(undefined, 'mp4')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
          >
            <Film className="h-3.5 w-3.5" />
            <span>Export MP4</span>
          </button>

          <button
            type="button"
            disabled={renderStatus.active || isParsingUpload}
            onClick={() => void handleExportVideo(undefined, 'webm')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Film className="h-3.5 w-3.5" />
            <span>Export WebM</span>
          </button>
        </div>
      </div>

      {/* Direct Studio Document Upload Bar (Convert Uploaded File to Audio or Video) */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Document ({project.sourceFormat.toUpperCase()} · {project.segments.length} slides)
          </div>
          <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {project.title}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            id="studio-upload-audio"
            type="file"
            accept=".docx,.doc,.pdf,.rtf,.txt,.md,*/*"
            disabled={renderStatus.active || isParsingUpload}
            onChange={(e) => void handleQuickUpload(e, 'audio')}
            className="sr-only"
          />
          <label
            htmlFor="studio-upload-audio"
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap ${
              renderStatus.active || isParsingUpload ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <Music className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>{isParsingUpload ? 'Reading...' : 'Upload Doc → Audio'}</span>
          </label>

          <input
            id="studio-upload-video"
            type="file"
            accept=".docx,.doc,.pdf,.rtf,.txt,.md,*/*"
            disabled={renderStatus.active || isParsingUpload}
            onChange={(e) => void handleQuickUpload(e, 'video')}
            className="sr-only"
          />
          <label
            htmlFor="studio-upload-video"
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap ${
              renderStatus.active || isParsingUpload ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <Film className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>{isParsingUpload ? 'Reading...' : 'Upload Doc → Video'}</span>
          </label>

          <input
            id="studio-upload-load"
            type="file"
            accept=".docx,.doc,.pdf,.rtf,.txt,.md,*/*"
            disabled={renderStatus.active || isParsingUpload}
            onChange={(e) => void handleQuickUpload(e, undefined)}
            className="sr-only"
          />
          <label
            htmlFor="studio-upload-load"
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 whitespace-nowrap ${
              renderStatus.active || isParsingUpload ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Load Only</span>
          </label>

          {onOpenOromoReader && (
            <button
              type="button"
              onClick={() => onOpenOromoReader(project)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-teal-600 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200 whitespace-nowrap"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              <span>Afaan Oromoo Reader</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{errorMsg}</span>
          </div>
          {(settings.audioMode === 'gemini-tts' ||
            settings.audioMode === 'afaan-oromoo-native') && (
            <button
              type="button"
              onClick={() => {
                onChangeSettings({ ...settings, audioMode: 'offline-formant' });
                setErrorMsg(null);
              }}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-200 whitespace-nowrap shrink-0"
            >
              Use Offline WAV Synthesizer
            </button>
          )}
        </div>
      )}

      {renderStatus.active && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/30">
          <div className="flex items-center justify-between gap-4">
            <div className="text-sm font-medium text-teal-950 dark:text-teal-100">
              {renderStatus.label}
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
                {renderStatus.pct}%
              </span>
              <button
                type="button"
                onClick={() => abortControllerRef.current?.abort()}
                className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-teal-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <X className="h-3 w-3" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-teal-200/70 dark:bg-teal-900">
            <div
              className="h-full bg-teal-700 transition-all duration-150 dark:bg-teal-400"
              style={{ width: `${renderStatus.pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-7">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Slide Frame Preview ({project.segments.length} slides)
            </div>
            <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {settings.videoResolution} · {formatTime(previewTime)} /{' '}
              {formatTime(previewTimeline.totalSec)}
            </div>
          </div>

          <div className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950">
            <canvas
              ref={previewCanvasRef}
              className={`rounded shadow-sm ${
                isPortrait ? 'max-h-[420px] w-auto' : 'w-full h-auto max-h-[400px]'
              }`}
            />
          </div>

          <div className="space-y-3 pt-1">
            <input
              aria-label="Timeline scrubber"
              type="range"
              min={0}
              max={previewTimeline.totalSec}
              step={0.1}
              value={previewTime}
              onChange={(e) => setPreviewTime(Number(e.target.value))}
              className="w-full accent-teal-700 dark:accent-teal-400"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPreviewPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {isPreviewPlaying ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Pause Slide Preview</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Play Slide Preview</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleLiveTts}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isTtsPlaying
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>
                    {isTtsPlaying
                      ? 'Stop OS Voice'
                      : settings.audioMode === 'afaan-oromoo-native' ||
                          project.primaryLanguage === 'om'
                        ? 'Listen via Afaan Oromoo OS Voice'
                        : 'Listen via OS Voices'}
                  </span>
                </button>
                {liveSpeakerLabel && (
                  <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
                    {liveSpeakerLabel}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsPreviewPlaying(false);
                  setPreviewTime(0);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Reset to 00:00
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Narration Voice &amp; Audio Engine
            </h2>
            <select
              aria-label="Audio export engine"
              value={settings.audioMode}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  audioMode: e.target.value as AudioEngineMode,
                })
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="afaan-oromoo-native">
                Afaan Oromoo Native Narrator (Qubee Human Voice WAV)
              </option>
              <option value="gemini-tts">
                Gemini Neural Narrator (Auto Multi-Language WAV)
              </option>
              <option value="offline-formant">
                Offline Formant Synthesizer (Afaan Oromoo Qubee / Fidel Zero-Network WAV)
              </option>
              <option value="local-tts-server">
                Custom TTS Server (Meta MMS-TTS Afaan Oromoo orm / Coqui / Piper)
              </option>
            </select>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {settings.audioMode === 'afaan-oromoo-native'
                ? 'Locks narration to authentic Ethiopian Afaan Oromoo (Qubee) phonology, native speaker tone presets, and verbatim reading without translation.'
                : settings.audioMode === 'gemini-tts'
                  ? 'Uses Gemini Neural TTS (with automatic backup model failover) for Afaan Oromoo, Amharic, and English narration synced into WAV audio and video.'
                  : settings.audioMode === 'offline-formant'
                    ? 'Synthesizes Afaan Oromoo Qubee vowel-formant audio cadence completely offline in browser memory.'
                    : 'Sends text directly to your configured TTS server URL (supports Meta MMS-TTS Afaan Oromoo facebook/mms-tts-orm, Coqui, or Piper).'}
            </p>
          </div>

          {(settings.audioMode === 'afaan-oromoo-native' ||
            settings.audioMode === 'gemini-tts') && (
            <div className="space-y-3 rounded-lg border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <label
                  htmlFor="gemini-voice-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Narrator Voice Persona
                </label>
                <select
                  id="gemini-voice-select"
                  value={settings.geminiVoiceName}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      geminiVoiceName: e.target.value as GeminiVoiceName,
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {GEMINI_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="oromo-tone-select"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Afaan Oromoo Speaker Tone
                </label>
                <select
                  id="oromo-tone-select"
                  value={settings.oromoTonePreset ?? DEFAULT_OROMO_TONE_PRESET}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      oromoTonePreset: e.target.value as OromoTonePresetId,
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {Object.values(OROMO_TONE_PRESETS).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="gemini-style-input"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Delivery Style Direction
                </label>
                <input
                  id="gemini-style-input"
                  type="text"
                  value={settings.geminiNarrationStyle}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      geminiNarrationStyle: e.target.value,
                    })
                  }
                  placeholder="Warm, expressive fiction storyteller"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-700/80">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Afaan Oromoo Qubee Voice Check ({settings.geminiVoiceName})
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggleOromoVoiceSample()}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    samplePreviewState !== 'idle'
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {samplePreviewState === 'loading' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700 dark:text-teal-400" />
                  ) : samplePreviewState === 'playing' ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  )}
                  <span>
                    {samplePreviewState === 'loading'
                      ? 'Synthesizing Oromoo...'
                      : samplePreviewState === 'playing'
                        ? 'Stop Oromoo Sample'
                        : 'Test Afaan Oromoo Voice'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {settings.audioMode === 'offline-formant' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Offline Afaan Oromoo (Qubee) &amp; Fidel formant cadence ready
              </span>
              <button
                type="button"
                onClick={() => void handleToggleOromoVoiceSample()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {samplePreviewState === 'playing' ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                )}
                <span>
                  {samplePreviewState === 'playing'
                    ? 'Stop Sample'
                    : 'Preview Offline Oromoo'}
                </span>
              </button>
            </div>
          )}

          {settings.audioMode === 'local-tts-server' && (
            <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <label
                htmlFor="local-tts-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Local Neural TTS Endpoint URL
              </label>
              <input
                id="local-tts-url"
                type="url"
                value={settings.localServerUrl}
                onChange={(e) =>
                  onChangeSettings({ ...settings, localServerUrl: e.target.value })
                }
                placeholder="http://localhost:5002/api/tts"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, localServerUrl: 'http://localhost:5055/api/tts' })
                  }
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Afaan Oromoo MMS-TTS (:5055 orm)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, localServerUrl: 'http://localhost:5002/api/tts' })
                  }
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Coqui / Piper (:5002)
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Supports Hugging Face MMS-TTS Afaan Oromoo (`facebook/mms-tts-orm`, `amh`, `tir`, `sid`) or local Coqui/Piper returning `audio/wav`.
              </p>
            </div>
          )}

          <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Language Reader &amp; OS Speech Voice Assignment
              </div>
              <button
                type="button"
                onClick={() => setShowAllLangVoices((v) => !v)}
                className="text-[11px] font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                {showAllLangVoices ? 'Core Languages' : '+ All Ethiopian Languages'}
              </button>
            </div>
            {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[])
              .filter(
                (lang) =>
                  showAllLangVoices ||
                  lang === 'om' ||
                  lang === 'am' ||
                  lang === 'en' ||
                  project.segments.some((s) => s.language === lang)
              )
              .map((lang) => (
                <div key={lang} className="space-y-1.5">
                  <div className="grid grid-cols-12 items-center gap-2">
                    <span className="col-span-4 text-xs text-slate-600 dark:text-slate-400 truncate">
                      {LANGUAGE_LABELS[lang]}
                    </span>
                    <select
                      aria-label={`Voice for ${LANGUAGE_LABELS[lang]}`}
                      value={preferredVoices[lang] ?? ''}
                      onChange={(e) => onChangePreferredVoice(lang, e.target.value)}
                      className="col-span-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="">
                        {lang === 'om'
                          ? voices.om.length > 0
                            ? 'Auto: Native Afaan Oromoo OS Voice'
                            : 'Auto: Afaan Oromoo Qubee OS Voice (Phonetic · 0 KB)'
                          : lang === 'am' || lang === 'ti'
                            ? voices[lang].length > 0
                              ? 'Auto-select Native Ethiopic Voice'
                              : 'Fidel Romanized Fallback (Default Voice)'
                            : lang === 'en'
                              ? 'Auto-select Best OS Voice'
                              : `${LANGUAGE_LABELS[lang]} Phonetic Engine`}
                      </option>
                      {lang === 'om' && (
                        <>
                          <option value={OROMO_OS_BUILTIN_NEURAL}>
                            Afaan Oromoo Built-in Neural OS Voice (Native Ethiopian)
                          </option>
                          <option value={OROMO_OS_BUILTIN_FORMANT}>
                            Afaan Oromoo Built-in Offline Qubee OS Voice (0 KB Synth)
                          </option>
                        </>
                      )}
                      {voices.all.map((v, idx) => {
                        const voiceKey = getVoiceKey(v);
                        return (
                          <option key={`${voiceKey}::${idx}`} value={voiceKey}>
                            {v.name} ({v.lang})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {lang === 'om' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/50">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {voices.om.length > 0
                          ? `${voices.om.length} native om-ET OS voice(s) detected`
                          : preferredVoices.om === OROMO_OS_BUILTIN_NEURAL
                            ? 'Using built-in Ethiopian Afaan Oromoo Neural OS Voice'
                            : preferredVoices.om === OROMO_OS_BUILTIN_FORMANT
                              ? 'Using built-in Offline Qubee Formant OS Voice (0 KB)'
                              : 'Active: Qubee Phonetic OS Voice profile (0 KB)'}
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleOsOromoTest}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Volume2 className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                        <span>{osOromoTesting ? 'Stop OS Test' : 'Test Oromoo OS Voice'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Speech Rate</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                  {settings.speechRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.05}
                value={settings.speechRate}
                onChange={(e) =>
                  onChangeSettings({ ...settings, speechRate: Number(e.target.value) })
                }
                className="w-full accent-teal-700 dark:accent-teal-400"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Slide Pause</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                  {settings.pauseBetweenSegmentsMs}ms
                </span>
              </div>
              <input
                type="range"
                min={250}
                max={1800}
                step={50}
                value={settings.pauseBetweenSegmentsMs}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    pauseBetweenSegmentsMs: Number(e.target.value),
                  })
                }
                className="w-full accent-teal-700 dark:accent-teal-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <label
                htmlFor="video-theme-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Video Slide Theme
              </label>
              <select
                id="video-theme-select"
                value={settings.videoTheme}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    videoTheme: e.target.value as VideoThemeId,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {Object.entries(VIDEO_THEMES).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="video-res-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Resolution
              </label>
              <select
                id="video-res-select"
                value={settings.videoResolution}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    videoResolution: e.target.value as VideoResolutionId,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="1280x720">1280x720 (HD 16:9)</option>
                <option value="1920x1080">1920x1080 (Full HD)</option>
                <option value="3840x2160">3840x2160 (4K Ultra HD)</option>
                <option value="1080x1920">1080x1920 (Vertical 9:16)</option>
              </select>
            </div>

            <div className="col-span-2">
              <label
                htmlFor="studio-data-usage-select"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Data Usage &amp; Media Quality
              </label>
              <select
                id="studio-data-usage-select"
                value={settings.dataUsageMode ?? (settings.lowDataMode ? 'low' : 'standard')}
                onChange={(e) => {
                  const mode = e.target.value as DataUsageMode;
                  onChangeSettings({
                    ...settings,
                    dataUsageMode: mode,
                    lowDataMode: mode === 'low',
                  });
                }}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="unlimited">
                  Unlimited Data &amp; Limit Rate (320kbps Audio · 60fps 16-25Mbps Video · Full Prefetch)
                </option>
                <option value="standard">
                  Standard Data (24kHz WAV · 192kbps Audio · 30fps Video)
                </option>
                <option value="low">
                  Low Data (12kHz Compressed WAV · 64kbps Audio · 480p 24fps Video)
                </option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Show Phonetic Subtitles (Oromo &amp; Amharic)</span>
              <input
                type="checkbox"
                checked={settings.showPhoneticsOnVideo}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    showPhoneticsOnVideo: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Render Live Audio Waveform</span>
              <input
                type="checkbox"
                checked={settings.showWaveform}
                onChange={(e) =>
                  onChangeSettings({ ...settings, showWaveform: e.target.checked })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Include Opening Title Card</span>
              <input
                type="checkbox"
                checked={settings.includeTitleCard}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    includeTitleCard: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Multi-Character Voices (Gender &amp; Age)</span>
              <input
                type="checkbox"
                checked={settings.enableCharacterVoices !== false}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    enableCharacterVoices: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Fast Offline Video Encoding (WebCodecs)</span>
              <input
                type="checkbox"
                checked={settings.fastWebCodecs !== false}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    fastWebCodecs: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>Warm Ambient Harmonic Bed</span>
              <input
                type="checkbox"
                checked={Boolean(settings.enableAmbientBed)}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    enableAmbientBed: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
            </label>

            <div className="flex items-center justify-between pt-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Cached Speech Clips: {cacheStats.count} ({formatBytes(cacheStats.totalBytes)})
              </span>
              {cacheStats.count > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearSegmentAudioCache();
                    void refreshCacheStats();
                  }}
                  className="font-medium text-teal-700 hover:underline dark:text-teal-400"
                >
                  Clear Audio Cache
                </button>
              )}
            </div>
          </div>

          {settings.enableCharacterVoices !== false && resolvedCast.length > 0 && (
            <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Character Voice Cast ({resolvedCast.length})
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Male / Female · Child / Young / Adult / Elder
                </span>
              </div>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {resolvedCast.map((ch) => (
                  <div
                    key={ch.id}
                    className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="col-span-4 min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ch.name}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {formatCharacterBadge(ch.gender, ch.ageGroup)}
                      </div>
                    </div>
                    <select
                      aria-label={`Gender for ${ch.name}`}
                      value={ch.gender}
                      onChange={(e) =>
                        handleUpdateCharacterProfile(ch.id, {
                          gender: e.target.value as CharacterGender,
                        })
                      }
                      className="col-span-3 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="male">Male (Dhiira)</option>
                      <option value="female">Female (Dhalaa)</option>
                      <option value="neutral">Narrator</option>
                    </select>
                    <select
                      aria-label={`Age group for ${ch.name}`}
                      value={ch.ageGroup}
                      onChange={(e) =>
                        handleUpdateCharacterProfile(ch.id, {
                          ageGroup: e.target.value as CharacterAgeGroup,
                        })
                      }
                      className="col-span-3 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="child">Child</option>
                      <option value="young">Young</option>
                      <option value="adult">Adult</option>
                      <option value="elder">Elder</option>
                    </select>
                    <select
                      aria-label={`Voice for ${ch.name}`}
                      value={ch.voiceName}
                      onChange={(e) =>
                        handleUpdateCharacterProfile(ch.id, {
                          voiceName: e.target.value as GeminiVoiceName,
                        })
                      }
                      className="col-span-2 rounded border border-slate-200 bg-white px-1 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {GEMINI_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Generated Audio &amp; Video ({artifacts.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Listen &amp; watch directly on your phone speaker or save to disk
          </span>
        </div>

        {artifacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No audio or video files rendered yet. Click{' '}
              <span className="font-medium text-slate-900 dark:text-slate-200">
                Export Audio (.wav)
              </span>{' '}
              or{' '}
              <span className="font-medium text-slate-900 dark:text-slate-200">
                Export Video (.webm)
              </span>{' '}
              above to generate and play on your device speaker.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {artifacts.map((art) => {
              const isPlaying = playingArtifactId === art.id;
              return (
                <div
                  key={art.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {art.fileName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {art.kind === 'video'
                            ? art.mimeType.includes('mp4')
                              ? 'MP4 Video'
                              : 'WebM Video'
                            : art.mimeType.includes('mpeg')
                              ? 'MP3 Audio'
                              : 'WAV Audio'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTime(art.durationSec)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(art.sizeBytes)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleArtifactSpeaker(art)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isPlaying
                            ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        )}
                        <span>
                          {isPlaying
                            ? 'Pause'
                            : art.kind === 'video'
                              ? 'Watch on Speaker'
                              : 'Listen on Speaker'}
                        </span>
                      </button>

                      {art.kind === 'video' && (
                        <button
                          type="button"
                          aria-label={`Fullscreen ${art.fileName}`}
                          onClick={() => {
                            const el = mediaRefs.current[art.id] as HTMLVideoElement | null;
                            if (!el) return;
                            activatePhoneSpeakerSession(art.fileName);
                            if (el.requestFullscreen) {
                              void el.requestFullscreen().catch(() => undefined);
                            }
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch(art.blobUrl);
                          const blob = await res.blob();
                          triggerLocalFileDownload(blob, art.fileName);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>

                  {art.kind === 'audio' ? (
                    <audio
                      ref={(el) => {
                        mediaRefs.current[art.id] = el;
                      }}
                      controls
                      preload="metadata"
                      src={art.blobUrl}
                      onPlay={() => {
                        activatePhoneSpeakerSession(art.fileName);
                        setPlayingArtifactId(art.id);
                      }}
                      onPause={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      onEnded={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      className="w-full h-11"
                    />
                  ) : (
                    <video
                      ref={(el) => {
                        mediaRefs.current[art.id] = el;
                      }}
                      controls
                      playsInline
                      preload="metadata"
                      src={art.blobUrl}
                      onPlay={() => {
                        activatePhoneSpeakerSession(art.fileName);
                        setPlayingArtifactId(art.id);
                      }}
                      onPause={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      onEnded={() =>
                        setPlayingArtifactId((curr) => (curr === art.id ? null : curr))
                      }
                      className="w-full max-h-64 rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
