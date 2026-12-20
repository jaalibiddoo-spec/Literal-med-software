import * as Mp4Muxer from 'mp4-muxer';
import oromoHighlandsBackdrop from '../assets/images/oromo_drama_highlands_1797716921466.jpg';
import oromoEveningBackdrop from '../assets/images/oromo_drama_evening_1797716919423.jpg';
import oromoMalePortrait from '../assets/images/oromo_narrator_male_1797688921561.jpg';
import oromoFemalePortrait from '../assets/images/oromo_narrator_female_1797688921194.jpg';
import type {
  CharacterVoiceProfile,
  DocumentProject,
  DramaBeat,
  DramaEpisode,
  DramaLightingMood,
  DramaScene,
  DramaSeries,
  ExportSettings,
  GeminiQuotaMode,
  GeminiTextModelId,
  GeminiVoiceName,
  SegmentItem,
  SeriesBible,
  SupportedLanguage,
} from '../types/studio';
import { Mp3Encoder } from '@breezystack/lamejs';
import {
  formatAudioClock,
  renderGeminiTtsAudio,
  renderOfflineFormantAudio,
  streamRenderedAudioFloat32Chunks,
  type RenderedAudioResult,
  type SegmentTiming,
} from './audioEngine';
import { buildPhoneticText, countWords, estimateDurationSeconds } from './languageEngine';
import { saveExportedFileToLocalStore } from './localArchive';
import { buildNativeOromoSpeechStyle, DEFAULT_OROMO_TONE_PRESET } from './oromoReaderProfile';
import {
  buildNativeSpeakerSpeechStyle,
  getDefaultNativeSpeaker,
  type NativeSpeakerProfile,
} from './nativeSpeakers';
import { generateSrtSubtitles, generateVttSubtitles } from './videoEngine';

const SERIES_DB_NAME = 'qubee_fidel_series_db';
const SERIES_DB_VERSION = 1;
const SERIES_STORE = 'series';

const SERIES_VIDEO_DB_NAME = 'qubee_fidel_series_videos_db';
const SERIES_VIDEO_DB_VERSION = 1;
const SERIES_VIDEO_STORE = 'videos';

const SERIES_AUDIO_DB_NAME = 'qubee_fidel_series_audio_db';
const SERIES_AUDIO_DB_VERSION = 1;
const SERIES_AUDIO_STORE = 'audio';

const CHECKPOINT_KEY = 'qubee_fidel_series_checkpoint_v1';
const DAILY_SCHEDULE_KEY = 'qubee_fidel_series_daily_schedule_v1';

export const DRAMA_BACKDROPS = {
  highlands: oromoHighlandsBackdrop,
  evening: oromoEveningBackdrop,
};

export const DRAMA_PORTRAITS = {
  male: oromoMalePortrait,
  female: oromoFemalePortrait,
};

export interface DramaStarterTemplate {
  id: string;
  label: string;
  language: SupportedLanguage;
  genre: string;
  tone: string;
  eraSetting: string;
  premise: string;
}

export const CURATED_DRAMA_STARTERS: DramaStarterTemplate[] = [
  {
    id: 'odaa-succession',
    label: 'Muka Odaa Jalaatti (Family & Heritage)',
    language: 'om',
    genre: 'Historical & Family Drama',
    tone: 'Cinematic Prestige Drama',
    eraSetting: 'Oromia Highlands — Late 1990s to Present',
    premise:
      'Yeroo abbaa fi hayyuun gosa Oromoo tokko sababa dhukkuba cimaatiin maqaa dhaala isaa icciitiin dhiisee boqotu, ijoolleen isaa sadii — ogeettiin seeraa Magaalaa irraa deebite, qonnaan bulaan lafa qotee jiraatu, fi artiistiin diyaaspooraa irraa deebi’e — mormii maatii fi icciitii waggaa soddomaa duraa mudatu.',
  },
  {
    id: 'barii-buna',
    label: 'Barii Bunaatti (Love & Homecoming)',
    language: 'om',
    genre: 'Romantic Literary Drama',
    tone: 'Poetic, Intimate & Emotional',
    eraSetting: 'Jimma & Finfinnee — Contemporary',
    premise:
      'Injiraafataan buufata bunaatti argamuuf qoratamtu tokko fi barreessaan sagalee raadiyoo durii qabu walitti dhufu; garuu jaalalli isaanii dhugaa kaleessaa kan maatii isaanii lamaan addaan baasee turee fi hiree lafa bunaa baraaruuf falmii jiru gidduutti qorama.',
  },
  {
    id: 'halkan-finfinnee',
    label: 'Halkan Finfinnee (Mystery Thriller)',
    language: 'om',
    genre: 'Mystery & Investigative Thriller',
    tone: 'Atmospheric Noir Suspense',
    eraSetting: 'Finfinnee & Rift Valley — Modern',
    premise:
      'Yeroo dookimantiin seenaa qabeenya ummataa mirkaneessu mana kuusaa keessaa badu, gaazexeessituun dargaggoon fi qorataan seeraa amanamaan tokko dhugaa barbaaduuf imalu; garuu tokkoon tokkoon ragaa isaan argatan gara nama maatii isaanii keessa jiruutti qajeela.',
  },
];

export interface SeriesAutoCheckpoint {
  seriesId: string;
  seriesTitle: string;
  seasonNumber: number;
  targetEndEpisode: number;
  completedEpisodeNumbers: number[];
  targetScenes: number;
  directorNotes: string;
  autoResume: boolean;
  updatedAt: string;
}

export interface DailySeriesSchedule {
  enabled: boolean;
  episodesPerDay: number;
  minEpisodeMinutes: number;
  releaseHour: number;
  autoRollNextSeason: boolean;
  targetSeriesId: string | null;
  lastCompletedDateKey: string | null;
  lastAttemptedDateKey: string | null;
  pausedDateKey: string | null;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadDailySeriesSchedule(): DailySeriesSchedule {
  const defaults: DailySeriesSchedule = {
    enabled: true,
    episodesPerDay: 3,
    minEpisodeMinutes: 22,
    releaseHour: 0,
    autoRollNextSeason: true,
    targetSeriesId: null,
    lastCompletedDateKey: null,
    lastAttemptedDateKey: null,
    pausedDateKey: null,
  };
  try {
    const raw = localStorage.getItem(DAILY_SCHEDULE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DailySeriesSchedule>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      episodesPerDay: Math.max(1, Math.min(6, Number(parsed.episodesPerDay) || 3)),
      minEpisodeMinutes: Math.max(21, Math.min(60, Number(parsed.minEpisodeMinutes) || 22)),
      releaseHour: Math.max(0, Math.min(23, Number(parsed.releaseHour) || 0)),
      autoRollNextSeason:
        typeof parsed.autoRollNextSeason === 'boolean' ? parsed.autoRollNextSeason : true,
      targetSeriesId: typeof parsed.targetSeriesId === 'string' ? parsed.targetSeriesId : null,
      lastCompletedDateKey:
        typeof parsed.lastCompletedDateKey === 'string' ? parsed.lastCompletedDateKey : null,
      lastAttemptedDateKey:
        typeof parsed.lastAttemptedDateKey === 'string' ? parsed.lastAttemptedDateKey : null,
      pausedDateKey: typeof parsed.pausedDateKey === 'string' ? parsed.pausedDateKey : null,
    };
  } catch {
    return defaults;
  }
}

export function saveDailySeriesSchedule(schedule: DailySeriesSchedule): void {
  try {
    localStorage.setItem(DAILY_SCHEDULE_KEY, JSON.stringify(schedule));
  } catch {
    // ignore storage quota errors
  }
}

export function countEpisodesCreatedOnDate(
  seriesList: DramaSeries[],
  dateKey: string,
  targetSeriesId?: string | null
): number {
  const scoped = targetSeriesId
    ? seriesList.filter((s) => s.id === targetSeriesId)
    : seriesList;
  const list = scoped.length > 0 ? scoped : seriesList;
  let total = 0;
  for (const s of list) {
    for (const ep of s.episodes) {
      if (!ep.createdAt) continue;
      const dt = new Date(ep.createdAt);
      if (!Number.isNaN(dt.getTime()) && getLocalDateKey(dt) === dateKey) {
        total++;
      }
    }
  }
  return total;
}

export function shouldTriggerDailySeriesBatch(
  schedule: DailySeriesSchedule,
  seriesList: DramaSeries[],
  now: Date = new Date()
): {
  due: boolean;
  remaining: number;
  doneToday: number;
  dateKey: string;
  targetSeries: DramaSeries | null;
} {
  const dateKey = getLocalDateKey(now);
  const targetSeries =
    (schedule.targetSeriesId
      ? seriesList.find((s) => s.id === schedule.targetSeriesId)
      : null) ??
    seriesList[0] ??
    null;
  const doneToday = countEpisodesCreatedOnDate(
    seriesList,
    dateKey,
    targetSeries?.id ?? null
  );
  const remaining = Math.max(0, schedule.episodesPerDay - doneToday);
  const isPausedToday = schedule.pausedDateKey === dateKey;
  const reachedReleaseHour = now.getHours() >= schedule.releaseHour;
  const due = Boolean(
    schedule.enabled && !isPausedToday && reachedReleaseHour && remaining > 0
  );
  return { due, remaining, doneToday, dateKey, targetSeries };
}

export function saveSeriesCheckpoint(cp: SeriesAutoCheckpoint): void {
  try {
    localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(cp));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSeriesCheckpoint(): SeriesAutoCheckpoint | null {
  try {
    const raw = localStorage.getItem(CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SeriesAutoCheckpoint;
    if (!parsed || !parsed.seriesId || !parsed.targetEndEpisode) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSeriesCheckpoint(): void {
  try {
    localStorage.removeItem(CHECKPOINT_KEY);
  } catch {
    // ignore
  }
}

function openSeriesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SERIES_DB_NAME, SERIES_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SERIES_STORE)) {
        const store = db.createObjectStore(SERIES_STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open series library database.'));
  });
}

function openSeriesVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SERIES_VIDEO_DB_NAME, SERIES_VIDEO_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SERIES_VIDEO_STORE)) {
        db.createObjectStore(SERIES_VIDEO_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open series video database.'));
  });
}

function openSeriesAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SERIES_AUDIO_DB_NAME, SERIES_AUDIO_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SERIES_AUDIO_STORE)) {
        db.createObjectStore(SERIES_AUDIO_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open series audio database.'));
  });
}

function episodeVideoKey(seriesId: string, episodeId: string): string {
  return `${seriesId}__${episodeId}`;
}

export async function saveSeriesToDb(series: DramaSeries): Promise<DramaSeries> {
  const db = await openSeriesDb();
  const next: DramaSeries = {
    ...series,
    updatedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_STORE, 'readwrite');
    tx.objectStore(SERIES_STORE).put(next);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save series locally.'));
  });
  db.close();
  return next;
}

export async function listSeriesFromDb(): Promise<DramaSeries[]> {
  try {
    const db = await openSeriesDb();
    const list = await new Promise<DramaSeries[]>((resolve, reject) => {
      const tx = db.transaction(SERIES_STORE, 'readonly');
      const req = tx.objectStore(SERIES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as DramaSeries[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  } catch {
    return [];
  }
}

export async function deleteSeriesFromDb(seriesId: string): Promise<void> {
  const db = await openSeriesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_STORE, 'readwrite');
    tx.objectStore(SERIES_STORE).delete(seriesId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  await deleteAllVideosForSeries(seriesId).catch(() => {});
  await deleteAllAudioForSeries(seriesId).catch(() => {});
}

export async function saveEpisodeVideoBlob(
  seriesId: string,
  episodeId: string,
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<void> {
  const db = await openSeriesVideoDb();
  const safeMime = blob.type || mimeType || 'video/mp4';
  const typedBlob = blob.type === safeMime ? blob : new Blob([blob], { type: safeMime });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_VIDEO_STORE, 'readwrite');
    tx.objectStore(SERIES_VIDEO_STORE).put({
      key: episodeVideoKey(seriesId, episodeId),
      seriesId,
      episodeId,
      fileName,
      mimeType: safeMime,
      videoBlob: typedBlob,
      updatedAt: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store episode video.'));
  });
  db.close();
}

export async function getEpisodeVideoBlob(
  seriesId: string,
  episodeId: string
): Promise<{ blob: Blob; fileName: string; mimeType: string } | null> {
  try {
    const db = await openSeriesVideoDb();
    const row = await new Promise<
      | {
          videoBlob: unknown;
          fileName?: string;
          mimeType?: string;
        }
      | undefined
    >((resolve, reject) => {
      const tx = db.transaction(SERIES_VIDEO_STORE, 'readonly');
      const req = tx.objectStore(SERIES_VIDEO_STORE).get(episodeVideoKey(seriesId, episodeId));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row?.videoBlob) return null;
    const safeMime = row.mimeType || 'video/mp4';
    const raw = row.videoBlob;
    let blob: Blob | null = null;
    if (raw instanceof Blob && raw.size > 0) {
      blob = raw.type ? raw : new Blob([raw], { type: safeMime });
    } else if (raw instanceof ArrayBuffer && raw.byteLength > 0) {
      blob = new Blob([raw], { type: safeMime });
    } else if (ArrayBuffer.isView(raw) && raw.byteLength > 0) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
      blob = new Blob([copy], { type: safeMime });
    }
    if (!blob) return null;
    return {
      blob,
      fileName: row.fileName || `episode.${safeMime.includes('webm') ? 'webm' : 'mp4'}`,
      mimeType: blob.type || safeMime,
    };
  } catch {
    return null;
  }
}

export async function deleteEpisodeVideoBlob(seriesId: string, episodeId: string): Promise<void> {
  const db = await openSeriesVideoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_VIDEO_STORE, 'readwrite');
    tx.objectStore(SERIES_VIDEO_STORE).delete(episodeVideoKey(seriesId, episodeId));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function deleteAllVideosForSeries(seriesId: string): Promise<void> {
  const db = await openSeriesVideoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_VIDEO_STORE, 'readwrite');
    const store = tx.objectStore(SERIES_VIDEO_STORE);
    const req = store.getAllKeys();
    req.onsuccess = () => {
      const prefix = `${seriesId}__`;
      for (const k of (req.result as string[]) ?? []) {
        if (String(k).startsWith(prefix)) {
          store.delete(k);
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveEpisodeAudioBlob(
  seriesId: string,
  episodeId: string,
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<void> {
  const db = await openSeriesAudioDb();
  const safeMime = blob.type || mimeType || 'audio/mpeg';
  const typedBlob = blob.type === safeMime ? blob : new Blob([blob], { type: safeMime });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_AUDIO_STORE, 'readwrite');
    tx.objectStore(SERIES_AUDIO_STORE).put({
      key: episodeVideoKey(seriesId, episodeId),
      seriesId,
      episodeId,
      fileName,
      mimeType: safeMime,
      audioBlob: typedBlob,
      updatedAt: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store episode audio.'));
  });
  db.close();
}

export async function getEpisodeAudioBlob(
  seriesId: string,
  episodeId: string
): Promise<{ blob: Blob; fileName: string; mimeType: string } | null> {
  try {
    const db = await openSeriesAudioDb();
    const row = await new Promise<
      | {
          audioBlob: unknown;
          fileName?: string;
          mimeType?: string;
        }
      | undefined
    >((resolve, reject) => {
      const tx = db.transaction(SERIES_AUDIO_STORE, 'readonly');
      const req = tx.objectStore(SERIES_AUDIO_STORE).get(episodeVideoKey(seriesId, episodeId));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row?.audioBlob) return null;
    const safeMime = row.mimeType || 'audio/mpeg';
    const raw = row.audioBlob;
    let blob: Blob | null = null;
    if (raw instanceof Blob && raw.size > 0) {
      blob = raw.type ? raw : new Blob([raw], { type: safeMime });
    } else if (raw instanceof ArrayBuffer && raw.byteLength > 0) {
      blob = new Blob([raw], { type: safeMime });
    } else if (ArrayBuffer.isView(raw) && raw.byteLength > 0) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
      blob = new Blob([copy], { type: safeMime });
    }
    if (!blob) return null;
    return {
      blob,
      fileName: row.fileName || 'episode.mp3',
      mimeType: blob.type || safeMime,
    };
  } catch {
    return null;
  }
}

export async function deleteEpisodeAudioBlob(seriesId: string, episodeId: string): Promise<void> {
  const db = await openSeriesAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_AUDIO_STORE, 'readwrite');
    tx.objectStore(SERIES_AUDIO_STORE).delete(episodeVideoKey(seriesId, episodeId));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function deleteAllAudioForSeries(seriesId: string): Promise<void> {
  const db = await openSeriesAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SERIES_AUDIO_STORE, 'readwrite');
    const store = tx.objectStore(SERIES_AUDIO_STORE);
    const req = store.getAllKeys();
    req.onsuccess = () => {
      const prefix = `${seriesId}__`;
      for (const k of (req.result as string[]) ?? []) {
        if (String(k).startsWith(prefix)) {
          store.delete(k);
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function encodeMixedChunksToMp3Blob(
  chunks: Float32Array[],
  sourceSampleRate = 48000,
  targetSampleRate = 24000,
  kbps = 96,
  abortSignal?: AbortSignal
): Promise<Blob> {
  const ratio = Math.max(1, Math.round(sourceSampleRate / targetSampleRate));
  const effectiveRate = Math.round(sourceSampleRate / ratio);
  const encoder = new Mp3Encoder(1, effectiveRate, kbps);
  const blockSize = 1152;
  const mp3Parts: BlobPart[] = [];
  let pending = new Int16Array(0);
  let blocksSinceYield = 0;

  for (const chunk of chunks) {
    if (abortSignal?.aborted) {
      throw new DOMException('Render aborted', 'AbortError');
    }
    const downLen = Math.floor(chunk.length / ratio);
    if (downLen <= 0) continue;
    const merged = new Int16Array(pending.length + downLen);
    if (pending.length > 0) merged.set(pending, 0);

    for (let i = 0; i < downLen; i++) {
      let sum = 0;
      const base = i * ratio;
      for (let r = 0; r < ratio; r++) {
        sum += chunk[base + r] ?? 0;
      }
      const clamped = Math.max(-1, Math.min(1, sum / ratio));
      merged[pending.length + i] =
        clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }

    let offset = 0;
    const sliceParts: Uint8Array[] = [];
    while (offset + blockSize <= merged.length) {
      const encoded = encoder.encodeBuffer(merged.subarray(offset, offset + blockSize));
      if (encoded.length > 0) sliceParts.push(new Uint8Array(encoded));
      offset += blockSize;
      blocksSinceYield += 1;
      if (blocksSinceYield >= 160) {
        blocksSinceYield = 0;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (sliceParts.length > 0) {
      const total = sliceParts.reduce((s, p) => s + p.length, 0);
      const joined = new Uint8Array(total);
      let cursor = 0;
      for (const p of sliceParts) {
        joined.set(p, cursor);
        cursor += p.length;
      }
      mp3Parts.push(joined);
    }
    pending = offset < merged.length ? merged.slice(offset) : new Int16Array(0);
    await new Promise((r) => setTimeout(r, 0));
  }

  if (pending.length > 0) {
    const encoded = encoder.encodeBuffer(pending);
    if (encoded.length > 0) mp3Parts.push(new Uint8Array(encoded));
  }
  const flushed = encoder.flush();
  if (flushed.length > 0) mp3Parts.push(new Uint8Array(flushed));

  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function fetchJsonWithRetry<T>(
  url: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          (data && typeof data === 'object' && 'error' in data && String(data.error)) ||
          `Request failed (${res.status})`;
        if (attempt < maxRetries && isTransientStatus(res.status) && !signal?.aborted) {
          attempt++;
          await new Promise((r) => setTimeout(r, 1500 * attempt));
          continue;
        }
        throw new Error(message);
      }
      return data as T;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (attempt < maxRetries && err instanceof TypeError) {
        attempt++;
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        continue;
      }
      throw err;
    }
  }
}

export interface GenerateSeriesBibleRequest {
  premise: string;
  language: SupportedLanguage;
  genre: string;
  tone: string;
  eraSetting: string;
  targetEpisodes: number;
  seasonNumber?: number;
  quotaMode?: GeminiQuotaMode;
  preferredModel?: GeminiTextModelId;
}

export async function generateSeriesBible(
  req: GenerateSeriesBibleRequest,
  signal?: AbortSignal
): Promise<SeriesBible> {
  const data = await fetchJsonWithRetry<SeriesBible>(
    '/api/ai/series/bible',
    {
      premise: req.premise,
      language: req.language,
      genre: req.genre,
      tone: req.tone,
      eraSetting: req.eraSetting,
      targetEpisodes: req.targetEpisodes,
      seasonNumber: req.seasonNumber ?? 1,
      quotaMode: req.quotaMode ?? 'max-daily',
      preferredModel: req.preferredModel,
    },
    signal
  );

  return {
    seriesTitle: data.seriesTitle || req.premise.slice(0, 60),
    tagline: data.tagline || '',
    logline: data.logline || req.premise,
    worldSetting: data.worldSetting || req.eraSetting,
    visualStyle: data.visualStyle || req.tone,
    seasonArc: data.seasonArc || '',
    themeMotifs: Array.isArray(data.themeMotifs) ? data.themeMotifs : [],
    openingThreads: Array.isArray(data.openingThreads) ? data.openingThreads : [],
    characters: Array.isArray(data.characters) ? data.characters : [],
    episodeRoadmap: Array.isArray(data.episodeRoadmap) ? data.episodeRoadmap : [],
  };
}

export async function createNewDramaSeries(
  req: GenerateSeriesBibleRequest,
  signal?: AbortSignal
): Promise<DramaSeries> {
  const bible = await generateSeriesBible(req, signal);
  const now = new Date().toISOString();
  const id = `ser_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const series: DramaSeries = {
    id,
    title: bible.seriesTitle,
    premise: req.premise.trim(),
    genre: req.genre,
    tone: req.tone,
    eraSetting: req.eraSetting,
    language: req.language,
    currentSeason: req.seasonNumber ?? 1,
    targetEpisodesPerSeason: Math.max(2, Math.min(12, req.targetEpisodes)),
    bible,
    episodes: [],
    unresolvedThreads: [...(bible.openingThreads ?? [])],
    resolvedThreads: [],
    autoContinueEnabled: true,
    cloudSynced: false,
    createdAt: now,
    updatedAt: now,
  };
  return saveSeriesToDb(series);
}

export interface GenerateEpisodeRequest {
  series: DramaSeries;
  seasonNumber?: number;
  episodeNumber: number;
  targetScenes?: number;
  targetMinutes?: number;
  directorNotes?: string;
  quotaMode?: GeminiQuotaMode;
  preferredModel?: GeminiTextModelId;
  onProgress?: (label: string, pct: number) => void;
}

const VALID_LIGHTING: DramaLightingMood[] = [
  'golden-highlands',
  'amber-interior',
  'twilight-rain',
  'crimson-dusk',
  'midnight-mystery',
  'verdant-day',
];

export function estimateEpisodeRuntimeMinutes(
  scenes: DramaScene[],
  language: SupportedLanguage
): number {
  let totalSec = 14; // opening title card + closing cliffhanger card breathing time
  for (const sc of scenes) {
    totalSec += 6; // establishing camera + scene transition pause
    for (const beat of sc.beats) {
      if (beat.type === 'cue') {
        totalSec += 4;
        continue;
      }
      totalSec += estimateDurationSeconds(beat.text, language, 0.96) + 1.8; // expressive acting pause
    }
  }
  return Math.max(1, totalSec / 60);
}

function normalizeEpisodeScenes(rawScenes: unknown[], offset = 0): DramaScene[] {
  return rawScenes.map((s, sIdx) => {
    const sc = (s ?? {}) as Record<string, unknown>;
    const moodRaw = String(sc.lightingMood ?? 'golden-highlands');
    const lightingMood: DramaLightingMood = VALID_LIGHTING.includes(moodRaw as DramaLightingMood)
      ? (moodRaw as DramaLightingMood)
      : 'golden-highlands';
    const rawBeats = Array.isArray(sc.beats) ? sc.beats : [];
    const beats: DramaBeat[] = rawBeats
      .map((b) => {
        const bo = (b ?? {}) as Record<string, unknown>;
        const bType =
          bo.type === 'dialogue' || bo.type === 'voiceover' || bo.type === 'cue'
            ? bo.type
            : 'action';
        return {
          type: bType,
          speaker: bo.speaker ? String(bo.speaker).trim() : undefined,
          parenthetical: bo.parenthetical ? String(bo.parenthetical).trim() : undefined,
          emotion: bo.emotion ? String(bo.emotion).trim() : undefined,
          text: String(bo.text ?? '').trim(),
        } as DramaBeat;
      })
      .filter((b) => b.text.length > 0);

    const slug = String(sc.slugline ?? `SCENE ${offset + sIdx + 1}`).trim();
    const isInterior =
      /^(INT|INTERIOR)/i.test(slug) || /house|room|coffee|cafe|hall|office|night/i.test(slug);
    const backdropHint: 'highlands' | 'evening' =
      sc.backdropHint === 'evening' || sc.backdropHint === 'highlands'
        ? sc.backdropHint
        : isInterior
          ? 'evening'
          : 'highlands';

    return {
      sceneNumber: offset + sIdx + 1,
      slugline: slug,
      location: String(sc.location ?? '').trim(),
      timeOfDay: String(sc.timeOfDay ?? '').trim(),
      lightingMood,
      backdropHint,
      cameraDirection: String(sc.cameraDirection ?? '').trim(),
      soundAndMusicCue: String(sc.soundAndMusicCue ?? '').trim(),
      actionSummary: String(sc.actionSummary ?? '').trim(),
      beats,
    };
  });
}

export async function generateDramaEpisode(
  req: GenerateEpisodeRequest,
  signal?: AbortSignal
): Promise<DramaEpisode> {
  const { series, episodeNumber, directorNotes = '', onProgress } = req;
  const seasonNumber = req.seasonNumber ?? series.currentSeason;
  const targetMinutes = Math.max(5, Math.min(60, Math.round(req.targetMinutes ?? 22)));
  const totalActs = targetMinutes >= 32 ? 4 : targetMinutes >= 16 ? 3 : 1;
  const scenesPerAct =
    totalActs === 1
      ? Math.max(2, Math.min(7, req.targetScenes ?? 4))
      : Math.max(3, Math.min(5, Math.ceil((req.targetScenes ?? 12) / totalActs)));

  const seasonEpisodes = series.episodes.filter((e) => e.seasonNumber === seasonNumber);
  const isSeasonPremiere = episodeNumber === 1;
  const isSeasonFinale = episodeNumber >= series.targetEpisodesPerSeason;
  const episodePlan =
    series.bible.episodeRoadmap.find((p) => p.episodeNumber === episodeNumber) ??
    series.bible.episodeRoadmap[episodeNumber - 1];

  const previousEpisodes = series.episodes
    .filter(
      (e) =>
        e.seasonNumber < seasonNumber ||
        (e.seasonNumber === seasonNumber && e.episodeNumber < episodeNumber)
    )
    .slice(-3)
    .map((e) => ({
      seasonNumber: e.seasonNumber,
      episodeNumber: e.episodeNumber,
      title: e.title,
      episodeSummary: e.episodeSummary,
      cliffhangerEnding: e.cliffhangerEnding,
      nextEpisodeBridge: e.nextEpisodeBridge,
    }));

  const characterArcs = series.bible.characters.map((c) => ({
    name: c.name,
    currentState: c.currentState || c.arcSummary,
    relationshipShift: c.relationshipShift || '',
  }));

  const allScenes: DramaScene[] = [];
  const actSummaries: string[] = [];
  let firstRaw: Record<string, unknown> = {};
  let finalRaw: Record<string, unknown> = {};

  for (let actIdx = 1; actIdx <= totalActs; actIdx++) {
    if (signal?.aborted) throw new DOMException('Episode generation aborted', 'AbortError');
    const actPct = Math.round(((actIdx - 1) / totalActs) * 82) + 6;
    onProgress?.(
      totalActs > 1
        ? `Writing S${seasonNumber}E${String(episodeNumber).padStart(2, '0')} · Act ${actIdx} of ${totalActs} (target ${targetMinutes}+ min)...`
        : `Writing S${seasonNumber}E${String(episodeNumber).padStart(2, '0')}...`,
      actPct
    );

    const lastScene = allScenes[allScenes.length - 1];
    const priorActSummary =
      actSummaries.length > 0
        ? `${actSummaries.join('\n')}${lastScene ? `\nLast scene ended at: ${lastScene.slugline} — ${lastScene.actionSummary}` : ''}`
        : '';

    const raw = await fetchJsonWithRetry<Record<string, unknown>>(
      '/api/ai/series/episode',
      {
        seriesTitle: series.title,
        bible: series.bible,
        seasonNumber,
        episodeNumber,
        isSeasonPremiere,
        isSeasonFinale,
        episodePlan,
        previousEpisodes,
        unresolvedThreads: series.unresolvedThreads,
        characterArcs,
        directorNotes: actIdx === 1 ? directorNotes : '',
        targetScenes: scenesPerAct,
        targetMinutes,
        actNumber: actIdx,
        totalActs,
        priorActSummary,
        language: series.language,
        quotaMode: req.quotaMode ?? 'max-daily',
        preferredModel: req.preferredModel,
      },
      signal
    );

    if (actIdx === 1) firstRaw = raw;
    finalRaw = raw;

    const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
    const normalized = normalizeEpisodeScenes(rawScenes, allScenes.length);
    allScenes.push(...normalized);

    const summaryText = String(raw.actSummary ?? raw.episodeSummary ?? '').trim();
    if (summaryText) actSummaries.push(`Act ${actIdx}: ${summaryText}`);
  }

  const mergedResolved = new Set<string>();
  const mergedNew = new Set<string>();
  const mergedArcsMap = new Map<
    string,
    { name: string; currentState: string; relationshipShift?: string }
  >();
  const ingestContinuity = (rawObj: Record<string, unknown>) => {
    if (Array.isArray(rawObj.resolvedThreads)) {
      rawObj.resolvedThreads.forEach((t) => {
        const clean = String(t).trim();
        if (clean) mergedResolved.add(clean);
      });
    }
    if (Array.isArray(rawObj.newThreads)) {
      rawObj.newThreads.forEach((t) => {
        const clean = String(t).trim();
        if (clean) mergedNew.add(clean);
      });
    }
    if (Array.isArray(rawObj.updatedCharacterArcs)) {
      rawObj.updatedCharacterArcs.forEach((a) => {
        const ao = (a ?? {}) as Record<string, unknown>;
        const name = String(ao.name ?? '').trim();
        if (!name) return;
        mergedArcsMap.set(name.toLowerCase(), {
          name,
          currentState: String(ao.currentState ?? '').trim(),
          relationshipShift: ao.relationshipShift
            ? String(ao.relationshipShift).trim()
            : undefined,
        });
      });
    }
  };
  ingestContinuity(finalRaw);

  // If targeting a >20 min episode and spoken runtime is still under target, append up to 2 seamless expansion passes
  let currentMinutes = estimateEpisodeRuntimeMinutes(allScenes, series.language);
  let extraPass = 0;
  while (
    targetMinutes > 20 &&
    currentMinutes < targetMinutes - 0.5 &&
    extraPass < 2 &&
    !signal?.aborted
  ) {
    extraPass++;
    onProgress?.(
      `Expanding S${seasonNumber}E${String(episodeNumber).padStart(2, '0')} (${currentMinutes.toFixed(1)} / ${targetMinutes} min) with bonus dramatic scenes...`,
      88 + extraPass * 4
    );
    const lastScene = allScenes[allScenes.length - 1];
    const extraRaw = await fetchJsonWithRetry<Record<string, unknown>>(
      '/api/ai/series/episode',
      {
        seriesTitle: series.title,
        bible: series.bible,
        seasonNumber,
        episodeNumber,
        isSeasonPremiere: false,
        isSeasonFinale,
        episodePlan,
        previousEpisodes,
        unresolvedThreads: series.unresolvedThreads,
        characterArcs,
        directorNotes: `Extend the episode seamlessly before the finale to add emotional depth and reach ${targetMinutes}+ minutes of screen time.`,
        targetScenes: 3,
        targetMinutes: Math.max(8, Math.ceil(targetMinutes - currentMinutes + 2)),
        actNumber: totalActs + extraPass,
        totalActs: totalActs + extraPass,
        priorActSummary: `${actSummaries.join('\n')}${lastScene ? `\nLast scene ended at: ${lastScene.slugline} — ${lastScene.actionSummary}` : ''}`,
        language: series.language,
        quotaMode: req.quotaMode ?? 'max-daily',
        preferredModel: req.preferredModel,
      },
      signal
    );

    const extraScenes = normalizeEpisodeScenes(
      Array.isArray(extraRaw.scenes) ? extraRaw.scenes : [],
      allScenes.length
    );
    if (extraScenes.length === 0) break;
    allScenes.push(...extraScenes);
    finalRaw = extraRaw;
    ingestContinuity(extraRaw);
    const summaryText = String(extraRaw.actSummary ?? extraRaw.episodeSummary ?? '').trim();
    if (summaryText) actSummaries.push(`Extension ${extraPass}: ${summaryText}`);
    currentMinutes = estimateEpisodeRuntimeMinutes(allScenes, series.language);
  }

  const finalMinutes = Math.max(
    Math.round(currentMinutes),
    Math.round(Number(finalRaw.estimatedMinutes) || targetMinutes)
  );
  // Display realistic spoken runtime computed from actual script content
  const honestEstimatedMinutes =
    allScenes.length > 0 ? Math.max(1, Math.round(currentMinutes)) : finalMinutes;

  const existingEp = seasonEpisodes.find((e) => e.episodeNumber === episodeNumber);
  return {
    id: existingEp?.id || `s${seasonNumber}e${episodeNumber}_${Date.now().toString(36)}`,
    seasonNumber,
    episodeNumber,
    title: String(firstRaw.title ?? episodePlan?.title ?? `Episode ${episodeNumber}`).trim(),
    logline: String(firstRaw.logline ?? episodePlan?.premise ?? '').trim(),
    previouslyOn: firstRaw.previouslyOn ? String(firstRaw.previouslyOn).trim() : undefined,
    coldOpenHook: String(firstRaw.coldOpenHook ?? '').trim(),
    estimatedMinutes: honestEstimatedMinutes,
    scenes: allScenes,
    cliffhangerEnding: String(finalRaw.cliffhangerEnding ?? firstRaw.cliffhangerEnding ?? '').trim(),
    nextEpisodeBridge: String(finalRaw.nextEpisodeBridge ?? firstRaw.nextEpisodeBridge ?? '').trim(),
    episodeSummary: String(
      finalRaw.episodeSummary ?? actSummaries.join(' ') ?? firstRaw.episodeSummary ?? ''
    ).trim(),
    resolvedThreads: Array.from(mergedResolved),
    newThreads: Array.from(mergedNew),
    updatedCharacterArcs: Array.from(mergedArcsMap.values()),
    createdAt: new Date().toISOString(),
  };
}

export function applyEpisodeToSeries(series: DramaSeries, episode: DramaEpisode): DramaSeries {
  const withoutOld = series.episodes.filter(
    (e) => !(e.seasonNumber === episode.seasonNumber && e.episodeNumber === episode.episodeNumber)
  );
  const episodes = [...withoutOld, episode].sort((a, b) =>
    a.seasonNumber !== b.seasonNumber
      ? a.seasonNumber - b.seasonNumber
      : a.episodeNumber - b.episodeNumber
  );

  // Merge thread resolution cleanly (case-insensitive substring match for graceful AI wording drift)
  const resolvedSet = new Set(series.resolvedThreads.map((t) => t.trim()));
  const unresolvedList = [...series.unresolvedThreads];
  for (const r of episode.resolvedThreads) {
    const cleanR = r.trim();
    if (!cleanR) continue;
    resolvedSet.add(cleanR);
    const lowerR = cleanR.toLowerCase();
    for (let i = unresolvedList.length - 1; i >= 0; i--) {
      const uLower = unresolvedList[i].toLowerCase();
      if (uLower === lowerR || uLower.includes(lowerR.slice(0, 24)) || lowerR.includes(uLower.slice(0, 24))) {
        unresolvedList.splice(i, 1);
      }
    }
  }
  for (const nt of episode.newThreads) {
    const cleanN = nt.trim();
    if (cleanN && !unresolvedList.some((u) => u.toLowerCase() === cleanN.toLowerCase())) {
      unresolvedList.push(cleanN);
    }
  }

  // Update character arcs inside the Series Bible
  const updatedChars = series.bible.characters.map((ch) => {
    const arc = episode.updatedCharacterArcs.find(
      (u) => u.name.trim().toLowerCase() === ch.name.trim().toLowerCase()
    );
    if (!arc) return ch;
    return {
      ...ch,
      currentState: arc.currentState || ch.currentState,
      relationshipShift: arc.relationshipShift || ch.relationshipShift,
    };
  });

  return {
    ...series,
    currentSeason: Math.max(series.currentSeason, episode.seasonNumber),
    episodes,
    unresolvedThreads: unresolvedList.slice(-24),
    resolvedThreads: Array.from(resolvedSet).slice(-50),
    bible: {
      ...series.bible,
      characters: updatedChars,
    },
    cloudSynced: false,
    updatedAt: new Date().toISOString(),
  };
}

export function getNextEpisodeNumber(series: DramaSeries, seasonNumber = series.currentSeason): number {
  const seasonEps = series.episodes.filter((e) => e.seasonNumber === seasonNumber);
  if (seasonEps.length === 0) return 1;
  return Math.max(...seasonEps.map((e) => e.episodeNumber)) + 1;
}

export function formatEpisodeAsFountain(series: DramaSeries, ep: DramaEpisode): string {
  const lines: string[] = [
    `Title: ${series.title} — S${ep.seasonNumber}E${String(ep.episodeNumber).padStart(2, '0')}: ${ep.title}`,
    `Credit: Written by Qubee & Fidel Series Film & Drama Studio`,
    `Notes: ${ep.logline}`,
    '',
  ];
  if (ep.previouslyOn) {
    lines.push('=== PREVIOUSLY ON ===', ep.previouslyOn, '');
  }
  lines.push('COLD OPEN', ep.coldOpenHook, '');
  for (const sc of ep.scenes) {
    lines.push(sc.slugline.toUpperCase());
    if (sc.actionSummary) lines.push('', sc.actionSummary);
    if (sc.cameraDirection) lines.push('', `[CAMERA: ${sc.cameraDirection}]`);
    if (sc.soundAndMusicCue) lines.push(`[SOUND: ${sc.soundAndMusicCue}]`);
    lines.push('');
    for (const beat of sc.beats) {
      if (beat.type === 'dialogue' && beat.speaker) {
        lines.push(beat.speaker.toUpperCase());
        if (beat.parenthetical) lines.push(`(${beat.parenthetical})`);
        lines.push(beat.text, '');
      } else if (beat.type === 'voiceover') {
        lines.push(`${(beat.speaker || 'NARRATOR').toUpperCase()} (V.O.)`);
        lines.push(beat.text, '');
      } else if (beat.type === 'cue') {
        lines.push(`> ${beat.text}`, '');
      } else {
        lines.push(beat.text, '');
      }
    }
  }
  if (ep.cliffhangerEnding) {
    lines.push('=== CLIFFHANGER ENDING ===', ep.cliffhangerEnding, '');
  }
  if (ep.nextEpisodeBridge) {
    lines.push(`NEXT EPISODE BRIDGE: ${ep.nextEpisodeBridge}`);
  }
  return lines.join('\n');
}

export function formatEpisodeAsMarkdown(series: DramaSeries, ep: DramaEpisode): string {
  const lines: string[] = [
    `# ${series.title} — S${ep.seasonNumber}E${String(ep.episodeNumber).padStart(2, '0')}: ${ep.title}`,
    `> ${ep.logline}`,
    '',
  ];
  if (ep.previouslyOn) {
    lines.push('## Previously On...', ep.previouslyOn, '');
  }
  lines.push('## Cold Open', ep.coldOpenHook, '');
  for (const sc of ep.scenes) {
    lines.push(`### Scene ${sc.sceneNumber}: ${sc.slugline}`);
    lines.push(`*${sc.location}${sc.timeOfDay ? ` · ${sc.timeOfDay}` : ''} · Lighting: ${sc.lightingMood}*`);
    if (sc.cameraDirection) lines.push(`- **Camera:** ${sc.cameraDirection}`);
    if (sc.soundAndMusicCue) lines.push(`- **Sound / Music:** ${sc.soundAndMusicCue}`);
    lines.push('');
    for (const beat of sc.beats) {
      if (beat.type === 'dialogue' && beat.speaker) {
        lines.push(
          `**${beat.speaker}**${beat.parenthetical ? ` *(${beat.parenthetical})*` : ''}: ${beat.text}`,
          ''
        );
      } else if (beat.type === 'voiceover') {
        lines.push(`**${beat.speaker || 'NARRATOR'} (V.O.):** *${beat.text}*`, '');
      } else if (beat.type === 'cue') {
        lines.push(`> *${beat.text}*`, '');
      } else {
        lines.push(beat.text, '');
      }
    }
  }
  lines.push('---', `**Cliffhanger Ending:** ${ep.cliffhangerEnding}`, '');
  if (ep.nextEpisodeBridge) {
    lines.push(`**Next Episode Bridge:** ${ep.nextEpisodeBridge}`);
  }
  return lines.join('\n');
}

export function formatEpisodeAsPlainText(series: DramaSeries, ep: DramaEpisode): string {
  return formatEpisodeAsFountain(series, ep);
}

export function formatSeriesAsJson(series: DramaSeries): string {
  const clean = {
    ...series,
    episodes: series.episodes.map((ep) => ({
      ...ep,
      videoPosterDataUrl: undefined,
    })),
  };
  return JSON.stringify(clean, null, 2);
}

// ---------------------------------------------------------------------------
// Cinematic Film Episode Video Renderer (MP4 WebCodecs + MediaRecorder WebM)
// ---------------------------------------------------------------------------

interface BeatVisualMeta {
  segmentId: string;
  scene: DramaScene | null;
  kind: 'recap' | 'action' | 'dialogue' | 'voiceover' | 'cue' | 'cliffhanger';
  speakerName?: string;
  speakerGender?: 'male' | 'female' | 'neutral';
  emotion?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load cinema backdrop still.'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  return lines;
}

function lightingGradeOverlay(mood: DramaLightingMood): string {
  switch (mood) {
    case 'golden-highlands':
      return 'rgba(180, 110, 32, 0.22)';
    case 'amber-interior':
      return 'rgba(146, 74, 24, 0.28)';
    case 'twilight-rain':
      return 'rgba(22, 48, 86, 0.36)';
    case 'crimson-dusk':
      return 'rgba(136, 36, 48, 0.26)';
    case 'midnight-mystery':
      return 'rgba(8, 18, 38, 0.48)';
    case 'verdant-day':
      return 'rgba(24, 92, 68, 0.18)';
    default:
      return 'rgba(10, 22, 30, 0.28)';
  }
}

function computeEnergyEnvelope(
  floatChunks: Float32Array[],
  sampleRate: number,
  fps: number,
  durationSec: number
): Float32Array {
  const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
  const envelope = new Float32Array(totalFrames);
  const samplesPerFrame = Math.max(1, Math.floor(sampleRate / fps));
  let frameIdx = 0;
  let counter = 0;
  let sumSq = 0;
  let peak = 0.05;

  for (const chunk of floatChunks) {
    for (let i = 0; i < chunk.length; i++) {
      const v = chunk[i];
      sumSq += v * v;
      counter++;
      if (counter >= samplesPerFrame) {
        if (frameIdx < totalFrames) {
          const rms = Math.sqrt(sumSq / counter);
          envelope[frameIdx] = rms;
          if (rms > peak) peak = rms;
          frameIdx++;
        }
        counter = 0;
        sumSq = 0;
      }
    }
  }
  if (counter > 0 && frameIdx < totalFrames) {
    const rms = Math.sqrt(sumSq / counter);
    envelope[frameIdx] = rms;
    if (rms > peak) peak = rms;
  }
  for (let i = 0; i < totalFrames; i++) {
    envelope[i] = Math.min(1, envelope[i] / Math.max(0.08, peak * 0.9));
  }
  return envelope;
}

/**
 * Synthesizes a subtle, warm, mood-synced cinema soundscape (wind, rain, hearth,
 * cello pad, soft East-African pentatonic chords, plus title/cliffhanger swells)
 * and mixes it cleanly under the real human voice chunks with automatic speech ducking.
 */
function mixHumanizedCinemaSoundscape(
  voiceChunks: Float32Array[],
  timings: SegmentTiming[],
  visualMap: Map<string, BeatVisualMeta>,
  sampleRate: number,
  durationSec: number,
  fallbackMood: DramaLightingMood
): Float32Array[] {
  const totalFrames = voiceChunks.reduce((acc, c) => acc + c.length, 0);
  if (totalFrames === 0) return voiceChunks;

  // Build quick lookup from timeSec -> lightingMood
  const moodTimeline: Array<{ startSec: number; endSec: number; mood: DramaLightingMood }> = [];
  for (const t of timings) {
    const meta = visualMap.get(t.segmentId);
    const mood: DramaLightingMood = meta?.scene?.lightingMood ?? fallbackMood;
    moodTimeline.push({ startSec: t.startSec, endSec: t.endSec, mood });
  }

  let moodCursor = 0;
  let noiseState = 133791;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let lpRain = 0;
  let lpWind = 0;
  let duckSmooth = 0.0;
  let globalSample = 0;
  let phasePad1 = 0;
  let phasePad2 = 0;
  let phasePad3 = 0;
  let phaseSub = 0;
  let phaseSwell = 0;
  const twoPi = Math.PI * 2;

  // Mix in-place into voiceChunks to avoid doubling RAM on 20+ minute feature renders
  const invSr = 1 / sampleRate;

  for (let cIdx = 0; cIdx < voiceChunks.length; cIdx++) {
    const buf = voiceChunks[cIdx];

    for (let i = 0; i < buf.length; i++) {
      const t = globalSample * invSr;
      const vSample = buf[i];

      // Smooth speech-energy follower for natural ducking (fast attack, gentle release)
      const absV = Math.abs(vSample);
      const duckCoeff = absV > duckSmooth ? 0.008 : 0.00018;
      duckSmooth += (Math.min(1, absV * 3.5) - duckSmooth) * duckCoeff;
      const bedDuck = 1.0 - Math.min(0.76, duckSmooth * 0.78);

      // Advance active mood lookup efficiently
      while (moodCursor < moodTimeline.length - 1 && t > moodTimeline[moodCursor].endSec + 0.4) {
        moodCursor++;
      }
      const mood = moodTimeline[moodCursor]?.mood ?? fallbackMood;

      // Deterministic PRNG white noise -> pink-ish texture
      noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
      const white = (noiseState / 0xffffffff) * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      const pink = (b0 + b1 + b2 + white * 0.08) * 0.25;

      // Slow organic LFO for breathing chords & breeze
      const breath = 0.65 + 0.35 * Math.sin(twoPi * 0.11 * t);
      const slowSwell = 0.7 + 0.3 * Math.sin(twoPi * 0.065 * t + 1.2);

      // Choose warm musical harmony matched to scene lighting mood
      let fRoot = 146.83; // D3 warm pentatonic home
      let fFifth = 220.0; // A3
      let fColor = 293.66; // D4
      let padGain = 0.032;
      let airSample = 0;

      if (mood === 'twilight-rain') {
        fRoot = 130.81; // C3
        fFifth = 196.0; // G3
        fColor = 233.08; // Bb3 tender minor feel
        padGain = 0.028;
        lpRain += (pink - lpRain) * 0.22;
        const rainRipple = 0.78 + 0.22 * Math.sin(twoPi * 0.42 * t);
        airSample = lpRain * 0.085 * rainRipple;
      } else if (mood === 'amber-interior') {
        fRoot = 146.83; // D3
        fFifth = 220.0; // A3
        fColor = 246.94; // B3 gentle intimate warmth
        padGain = 0.034;
        lpWind += (pink - lpWind) * 0.05;
        // Occasional ultra-gentle hearth warmth micro-spark
        const crackle = Math.abs(white) > 0.9965 ? white * 0.025 : 0;
        airSample = lpWind * 0.028 + crackle;
      } else if (mood === 'midnight-mystery' || mood === 'crimson-dusk') {
        fRoot = 110.0; // A2 dramatic low cello root
        fFifth = 164.81; // E3
        fColor = 261.63; // C4 minor tension
        padGain = 0.038;
        lpWind += (pink - lpWind) * 0.06;
        airSample = lpWind * 0.038 * slowSwell;
      } else {
        // golden-highlands / verdant-day: warm open breeze + highland pentatonic chord
        fRoot = 146.83; // D3
        fFifth = 220.0; // A3
        fColor = 329.63; // E4 open luminous ninth
        padGain = 0.03;
        lpWind += (pink - lpWind) * 0.085;
        airSample = lpWind * 0.045 * (0.7 + 0.3 * Math.sin(twoPi * 0.19 * t));
      }

      phasePad1 += twoPi * fRoot * invSr;
      phasePad2 += twoPi * fFifth * invSr;
      phasePad3 += twoPi * fColor * invSr;
      phaseSub += twoPi * (fRoot * 0.5) * invSr;
      if (phasePad1 > twoPi) phasePad1 -= twoPi;
      if (phasePad2 > twoPi) phasePad2 -= twoPi;
      if (phasePad3 > twoPi) phasePad3 -= twoPi;
      if (phaseSub > twoPi) phaseSub -= twoPi;

      const padRaw =
        Math.sin(phasePad1) * 0.44 +
        Math.sin(phasePad2) * 0.28 +
        Math.sin(phasePad3) * 0.16 * slowSwell +
        Math.sin(phaseSub) * 0.12;
      const padSample = padRaw * padGain * breath;

      // Gentle cinematic title-card swell (first 2.8s) & closing cliffhanger swell (last 3.0s)
      let cueSwell = 0;
      if (t < 2.8 || (durationSec > 5 && t > durationSec - 3.0)) {
        const openEnv = t < 2.8 ? Math.sin(Math.min(1, t / 2.8) * Math.PI) : 0;
        const closeFrac =
          durationSec > 5 && t > durationSec - 3.0
            ? Math.max(0, Math.min(1, (t - (durationSec - 3.0)) / 3.0))
            : 0;
        const closeEnv = Math.sin(closeFrac * Math.PI);
        const swellEnv = Math.max(openEnv, closeEnv);
        phaseSwell += twoPi * (fFifth * 2) * invSr;
        if (phaseSwell > twoPi) phaseSwell -= twoPi;
        cueSwell =
          (Math.sin(phasePad1) * 0.35 +
            Math.sin(phasePad2) * 0.32 +
            Math.sin(phaseSwell) * 0.22 +
            Math.sin(phaseSub) * 0.11) *
          0.055 *
          swellEnv;
      }

      // Very gentle room-tone bed so pauses feel natural & human
      const roomTone = pink * 0.008;

      const ambientTotal = (padSample + airSample + roomTone) * bedDuck + cueSwell;
      // Soft clamp preserves full natural voice loudness while eliminating any clipping
      const combined = vSample + ambientTotal;
      buf[i] = combined > 0.96 || combined < -0.96 ? Math.tanh(combined * 0.96) : combined;
      globalSample++;
    }
  }
  return voiceChunks;
}

function findActiveBeat(
  timings: SegmentTiming[],
  segments: SegmentItem[],
  visualMap: Map<string, BeatVisualMeta>,
  timeSec: number
): {
  meta: BeatVisualMeta;
  prevScene: DramaScene | null;
  sceneTransitionProgress: number;
  words: string[];
  activeWordIdx: number;
  segmentText: string;
} | null {
  for (let i = 0; i < timings.length; i++) {
    const t = timings[i];
    if (timeSec >= t.startSec - 0.15 && timeSec <= t.endSec + 0.35) {
      const seg = segments.find((s) => s.id === t.segmentId) ?? segments[i];
      const text = seg?.text?.trim() || '';
      const words = text.split(/\s+/).filter(Boolean);
      let activeWordIdx = -1;
      if (Array.isArray(t.wordTimings) && t.wordTimings.length > 0) {
        for (let w = 0; w < t.wordTimings.length; w++) {
          const wt = t.wordTimings[w];
          if (timeSec >= wt.startSec && timeSec <= wt.endSec + 0.08) {
            activeWordIdx = w;
            break;
          }
          if (timeSec > wt.endSec) activeWordIdx = w;
        }
      } else if (words.length > 0 && t.endSec > t.startSec) {
        const frac = Math.max(0, Math.min(0.999, (timeSec - t.startSec) / (t.endSec - t.startSec)));
        activeWordIdx = Math.floor(frac * words.length);
      }
      const meta = visualMap.get(t.segmentId) ?? {
        segmentId: t.segmentId,
        scene: null,
        kind: 'action' as const,
      };
      const prevTiming = i > 0 ? timings[i - 1] : null;
      const prevMeta = prevTiming ? visualMap.get(prevTiming.segmentId) ?? null : null;
      const prevScene = prevMeta?.scene ?? null;
      const isNewScene = Boolean(
        prevScene && meta.scene && prevScene.sceneNumber !== meta.scene.sceneNumber
      );
      const sceneTransitionProgress = isNewScene
        ? Math.max(0, Math.min(1, (timeSec - t.startSec + 0.15) / 1.4))
        : 1;
      return {
        meta,
        prevScene,
        sceneTransitionProgress,
        words,
        activeWordIdx,
        segmentText: text,
      };
    }
  }
  return null;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4',
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

function drawAtmosphericParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mood: DramaLightingMood,
  timeSec: number,
  energy: number
) {
  ctx.save();
  if (mood === 'twilight-rain') {
    // Diagonal translucent rain streaks
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.lineWidth = 1.3;
    const drops = 56;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const fracX = seed / 233280;
      const speed = 420 + (i % 7) * 55;
      const xBase = (fracX * (width + 240) - timeSec * 120) % (width + 240);
      const x = xBase < -80 ? xBase + width + 240 : xBase;
      const y = ((i * 113 + timeSec * speed) % (height + 160)) - 80;
      const len = 26 + (i % 4) * 10;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.26, y + len);
    }
    ctx.stroke();
  } else if (mood === 'golden-highlands' || mood === 'verdant-day') {
    // Warm sweeping diagonal sunbeam glow
    const beamGrad = ctx.createLinearGradient(width * 0.15, 0, width * 0.72, height * 0.85);
    const beamAlpha = 0.08 + Math.sin(timeSec * 0.32) * 0.025 + energy * 0.025;
    beamGrad.addColorStop(0, `rgba(253, 224, 71, ${beamAlpha.toFixed(3)})`);
    beamGrad.addColorStop(0.55, `rgba(251, 191, 36, ${(beamAlpha * 0.35).toFixed(3)})`);
    beamGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, width, height);

    // Floating sunlit dust motes
    for (let i = 0; i < 28; i++) {
      const fx = ((i * 173 + Math.sin(timeSec * 0.35 + i) * 34) % width + width) % width;
      const fy = ((height - ((i * 89 + timeSec * (14 + (i % 5) * 3)) % (height + 60))) + height) % height;
      const r = 1.4 + (i % 3) * 1.1;
      const alpha = 0.16 + 0.18 * (0.5 + 0.5 * Math.sin(timeSec * 1.2 + i * 1.9));
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(254, 240, 138, ${alpha.toFixed(3)})`;
      ctx.fill();
    }
  } else if (mood === 'amber-interior') {
    // Rising candle/hearth warm embers
    for (let i = 0; i < 24; i++) {
      const fx =
        ((i * 197 + Math.sin(timeSec * 0.9 + i * 1.3) * 28) % width + width) % width;
      const fy =
        height - ((i * 71 + timeSec * (26 + (i % 6) * 6)) % (height + 50));
      const r = 1.5 + (i % 3) * 1.3;
      const alpha = 0.18 + 0.25 * (0.5 + 0.5 * Math.sin(timeSec * 2.1 + i));
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, 146, 60, ${alpha.toFixed(3)})`;
      ctx.fill();
    }
  } else {
    // Rolling soft atmospheric mist bands for dusk/mystery
    for (let i = 0; i < 3; i++) {
      const bandY = height * (0.48 + i * 0.14);
      const driftX = Math.sin(timeSec * (0.09 + i * 0.03) + i * 2) * width * 0.18;
      const mistGrad = ctx.createRadialGradient(
        width * 0.5 + driftX,
        bandY,
        40,
        width * 0.5 + driftX,
        bandY,
        width * 0.55
      );
      mistGrad.addColorStop(0, mood === 'crimson-dusk' ? 'rgba(251, 113, 133, 0.09)' : 'rgba(148, 163, 184, 0.09)');
      mistGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, bandY - 140, width, 280);
    }
  }
  ctx.restore();
}

function drawBackdropCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  timeSec: number,
  progress: number,
  scenePhase: number,
  isPortrait: boolean,
  alpha = 1
) {
  // Subtle handheld camera breath combined with slow Ken Burns drift
  const zoom = 1.045 + progress * 0.06 + Math.sin(timeSec * 0.22 + scenePhase) * 0.02;
  const microX = Math.sin(timeSec * 0.92 + scenePhase) * 2.2;
  const microY = Math.cos(timeSec * 0.78 + scenePhase * 1.4) * 1.6;
  const panX = Math.sin(timeSec * 0.14 + scenePhase) * (isPortrait ? 14 : 28) + microX;
  const panY = Math.cos(timeSec * 0.11 + scenePhase) * 8 + microY;
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  let drawW = width * zoom;
  let drawH = drawW / imgRatio;
  if (drawH < height * zoom) {
    drawH = height * zoom;
    drawW = drawH * imgRatio;
  }
  const drawX = (width - drawW) / 2 + panX;
  const drawY = (height - drawH) / 2 + panY;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function drawAnimatedActorCard(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  barH: number;
  isPortrait: boolean;
  timeSec: number;
  energy: number;
  portraitImg: HTMLImageElement;
  speakerLabel: string;
  emotionLabel?: string;
  isSpeakingDialogue: boolean;
  isVoiceoverOrRecap: boolean;
}) {
  const {
    ctx,
    width,
    height,
    barH,
    isPortrait,
    timeSec,
    energy,
    portraitImg,
    speakerLabel,
    emotionLabel,
    isSpeakingDialogue,
    isVoiceoverOrRecap,
  } = params;

  const isSpeaking = energy > 0.10;
  const cardSize = isPortrait ? 250 : 196;
  const breathY = Math.sin(timeSec * 1.45) * 3.5;
  const speakTilt = isSpeaking ? Math.sin(timeSec * 3.8) * (0.012 + energy * 0.016) : Math.sin(timeSec * 0.65) * 0.005;
  const speakScale = 1 + (isSpeaking ? energy * 0.028 : 0) + Math.sin(timeSec * 1.45) * 0.007;

  // Position cleanly above the subtitle zone
  const cx = isPortrait ? width / 2 : width * 0.5;
  const cy = isPortrait ? height * 0.36 + breathY : height * 0.38 + breathY;
  const half = cardSize / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(speakTilt);
  ctx.scale(speakScale, speakScale);

  // Reactive warm vocal halo behind portrait frame
  const haloRadius = half + 26 + energy * 24;
  const halo = ctx.createRadialGradient(0, 0, half * 0.72, 0, 0, haloRadius);
  const haloAlpha = isSpeaking ? 0.34 + energy * 0.28 : 0.12;
  halo.addColorStop(
    0,
    isVoiceoverOrRecap
      ? `rgba(45, 212, 191, ${haloAlpha.toFixed(3)})`
      : `rgba(251, 191, 36, ${haloAlpha.toFixed(3)})`
  );
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  // Outer cinema ring pulsing gently with speech
  ctx.beginPath();
  ctx.arc(0, 0, half + 8 + energy * 5, 0, Math.PI * 2);
  ctx.strokeStyle = isVoiceoverOrRecap
    ? `rgba(94, 234, 212, ${(0.28 + energy * 0.55).toFixed(3)})`
    : `rgba(251, 191, 36, ${(0.32 + energy * 0.58).toFixed(3)})`;
  ctx.lineWidth = isSpeaking ? 2.6 : 1.5;
  ctx.stroke();

  // Circular / rounded portrait clip
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, half, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  // Cover draw portrait gently zoomed toward face with subtle organic sway
  const pr = portraitImg.naturalWidth / Math.max(1, portraitImg.naturalHeight);
  let pw = cardSize * 1.12;
  let ph = pw / pr;
  if (ph < cardSize * 1.12) {
    ph = cardSize * 1.12;
    pw = ph * pr;
  }
  const facePanX = Math.sin(timeSec * 0.72) * 3;
  const facePanY = Math.cos(timeSec * 0.95) * 2.5 - cardSize * 0.03;
  ctx.drawImage(portraitImg, -pw / 2 + facePanX, -ph / 2 + facePanY, pw, ph);

  // Subtle living warm light bloom on speech
  if (energy > 0.08) {
    ctx.fillStyle = `rgba(251, 191, 36, ${(energy * 0.09).toFixed(3)})`;
    ctx.fillRect(-half, -half, cardSize, cardSize);
  }
  // Recede slightly when it's pure silent action beat
  if (!isSpeakingDialogue && !isVoiceoverOrRecap && energy < 0.08) {
    ctx.fillStyle = 'rgba(2, 6, 12, 0.22)';
    ctx.fillRect(-half, -half, cardSize, cardSize);
  }
  ctx.restore();

  // Crisp inner metallic border
  ctx.beginPath();
  ctx.arc(0, 0, half, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  // Character / Narrator Nameplate + Mini Live Voice Bars right under portrait
  const badgeY = Math.min(height - barH - 220, cy + half + 18);
  const labelText = speakerLabel.toUpperCase().slice(0, 26);
  const hasEmotion = Boolean(emotionLabel && emotionLabel.trim().length > 0);
  const fullText = hasEmotion ? `${labelText}  ·  ${emotionLabel!.trim().toLowerCase()}` : labelText;

  ctx.save();
  ctx.font = `700 ${isPortrait ? 15 : 13}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const textW = ctx.measureText(fullText).width;
  const eqW = 30;
  const pillW = Math.min(width - 64, textW + eqW + 34);
  const pillX = cx - pillW / 2;

  drawRoundedRect(ctx, pillX, badgeY, pillW, 30, 15);
  ctx.fillStyle = 'rgba(4, 9, 14, 0.80)';
  ctx.fill();
  ctx.strokeStyle = isVoiceoverOrRecap
    ? 'rgba(45, 212, 191, 0.55)'
    : 'rgba(245, 196, 105, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Animated mini voice bars inside pill
  const barBaseX = pillX + 14;
  for (let b = 0; b < 4; b++) {
    const wave = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * (8 + b * 2.1) + b * 1.3));
    const bh = 4 + Math.round(wave * (isSpeaking ? 13 * Math.max(0.35, energy) : 4));
    ctx.fillStyle = isVoiceoverOrRecap ? '#5eead4' : '#fbbf24';
    drawRoundedRect(ctx, barBaseX + b * 5.5, badgeY + 15 - bh / 2, 3.2, bh, 1.6);
    ctx.fill();
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(fullText, barBaseX + eqW, badgeY + 15, pillW - eqW - 24);
  ctx.restore();
}

function drawCinemaFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  highlandsImg: HTMLImageElement;
  eveningImg: HTMLImageElement;
  malePortraitImg: HTMLImageElement;
  femalePortraitImg: HTMLImageElement;
  enableAnimatedActors: boolean;
  defaultSpeakerName: string;
  defaultSpeakerGender: 'male' | 'female';
  series: DramaSeries;
  episode: DramaEpisode;
  timeSec: number;
  durationSec: number;
  energy: number;
  active: ReturnType<typeof findActiveBeat>;
  isPortrait: boolean;
}) {
  const {
    ctx,
    width,
    height,
    highlandsImg,
    eveningImg,
    malePortraitImg,
    femalePortraitImg,
    enableAnimatedActors,
    defaultSpeakerName,
    defaultSpeakerGender,
    series,
    episode,
    timeSec,
    durationSec,
    energy,
    active,
    isPortrait,
  } = params;

  const progress = Math.max(0, Math.min(1, durationSec > 0 ? timeSec / durationSec : 0));
  const scene = active?.meta.scene ?? episode.scenes[0] ?? null;
  const img = scene?.backdropHint === 'evening' ? eveningImg : highlandsImg;
  const prevScene = active?.prevScene ?? null;
  const transition = active?.sceneTransitionProgress ?? 1;
  const mood: DramaLightingMood = scene?.lightingMood ?? 'golden-highlands';

  ctx.fillStyle = '#05080b';
  ctx.fillRect(0, 0, width, height);

  // Smooth cross-fade dissolve when switching between scene backdrops
  const scenePhase = (scene?.sceneNumber ?? 1) * 1.7;
  if (prevScene && scene && prevScene.backdropHint !== scene.backdropHint && transition < 1) {
    const prevImg = prevScene.backdropHint === 'evening' ? eveningImg : highlandsImg;
    drawBackdropCover(
      ctx,
      prevImg,
      width,
      height,
      timeSec,
      progress,
      prevScene.sceneNumber * 1.7,
      isPortrait,
      1
    );
    drawBackdropCover(ctx, img, width, height, timeSec, progress, scenePhase, isPortrait, transition);
  } else {
    drawBackdropCover(ctx, img, width, height, timeSec, progress, scenePhase, isPortrait, 1);
  }

  // Cinematic lighting mood color grade
  ctx.fillStyle = lightingGradeOverlay(mood);
  ctx.fillRect(0, 0, width, height);

  // Mood-synced atmospheric particle animation (rain, sunbeams, embers, mist)
  drawAtmosphericParticles(ctx, width, height, mood, timeSec, energy);

  // Film vignette
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.2,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0.04)');
  vig.addColorStop(1, 'rgba(2, 5, 10, 0.84)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Letterbox bars (widescreen cinema aesthetic on 16:9)
  const barH = isPortrait ? 0 : 44;
  if (barH > 0) {
    ctx.fillStyle = '#030507';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
  }

  // Bottom legibility gradient for dialogue subtitles
  const botGrad = ctx.createLinearGradient(0, height * 0.55, 0, height - barH);
  botGrad.addColorStop(0, 'rgba(3, 6, 10, 0)');
  botGrad.addColorStop(0.60, 'rgba(3, 6, 10, 0.74)');
  botGrad.addColorStop(1, 'rgba(2, 4, 8, 0.95)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, height * 0.55, width, height * 0.45 - barH);

  // Animated living actor/narrator portrait (shown between Opening Title & Cliffhanger cards)
  const inOpeningCard = timeSec < 1.9;
  const inClosingCard = durationSec > 5 && timeSec > durationSec - 2.3;
  if (enableAnimatedActors && !inOpeningCard && !inClosingCard) {
    const isDialogue = active?.meta.kind === 'dialogue' && Boolean(active.meta.speakerName);
    const isVO =
      active?.meta.kind === 'voiceover' ||
      active?.meta.kind === 'recap' ||
      active?.meta.kind === 'cliffhanger';
    const rawGender = active?.meta.speakerGender;
    const useFemale =
      rawGender === 'female'
        ? true
        : rawGender === 'male'
          ? false
          : defaultSpeakerGender === 'female';
    const portraitImg = useFemale ? femalePortraitImg : malePortraitImg;
    const speakerLabel =
      isDialogue && active?.meta.speakerName
        ? active.meta.speakerName
        : active?.meta.speakerName || defaultSpeakerName || 'Narrator';
    drawAnimatedActorCard({
      ctx,
      width,
      height,
      barH,
      isPortrait,
      timeSec,
      energy,
      portraitImg,
      speakerLabel,
      emotionLabel: active?.meta.emotion,
      isSpeakingDialogue: isDialogue,
      isVoiceoverOrRecap: isVO,
    });
  }

  const padX = isPortrait ? 34 : 52;
  const topSlateY = barH + (isPortrait ? 34 : 18);

  // Top-left episode & slugline slate
  const epCode = `S${episode.seasonNumber}E${String(episode.episodeNumber).padStart(2, '0')}`;
  const slateText =
    active?.meta.kind === 'recap'
      ? `${epCode} · PREVIOUSLY ON`
      : active?.meta.kind === 'cliffhanger'
        ? `${epCode} · FINALE BEAT`
        : scene
          ? `${epCode} · ${scene.slugline.slice(0, isPortrait ? 26 : 44).toUpperCase()}`
          : `${epCode} · ${episode.title.slice(0, 32)}`;

  ctx.save();
  ctx.font = `600 ${isPortrait ? 16 : 14}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const slateW = Math.min(width - padX * 2 - 140, ctx.measureText(slateText).width + 32);
  drawRoundedRect(ctx, padX, topSlateY, Math.max(120, slateW), 36, 18);
  ctx.fillStyle = 'rgba(4, 9, 14, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 196, 105, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5c469';
  ctx.fillText(slateText, padX + 16, topSlateY + 18, slateW - 32);

  // Top-right timecode
  const clock = `${formatAudioClock(timeSec)} / ${formatAudioClock(durationSec)}`;
  const clockW = ctx.measureText(clock).width + 26;
  drawRoundedRect(ctx, width - padX - clockW, topSlateY, clockW, 36, 18);
  ctx.fillStyle = 'rgba(4, 9, 14, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(clock, width - padX - clockW + 13, topSlateY + 18);
  ctx.restore();

  // Subtitle block
  const subBottomY = height - barH - (isPortrait ? 52 : 26);
  if (active && active.words.length > 0) {
    const isDialogue = active.meta.kind === 'dialogue' && active.meta.speakerName;
    const maxW = width - padX * 2;
    const fontSize = isPortrait ? 31 : 27;
    const maxWindow = isPortrait ? 20 : 24;
    const activeIdx = Math.max(0, active.activeWordIdx);
    const startIdx =
      active.words.length > maxWindow ? Math.floor(activeIdx / maxWindow) * maxWindow : 0;
    const winWords = active.words.slice(startIdx, startIdx + maxWindow);
    const localIdx = activeIdx - startIdx;

    const lineH = fontSize * 1.38;
    ctx.font = `${isDialogue ? 600 : 500} ${fontSize}px system-ui, -apple-system, sans-serif`;
    const spaceW = ctx.measureText(' ').width;
    const lines: Array<Array<{ word: string; w: number; idx: number }>> = [];
    let currentLine: Array<{ word: string; w: number; idx: number }> = [];
    let curW = 0;

    for (let i = 0; i < winWords.length; i++) {
      const ww = ctx.measureText(winWords[i]).width;
      if (curW + ww > maxW && currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = [];
        curW = 0;
        if (lines.length >= (isPortrait ? 4 : 3)) break;
      }
      currentLine.push({ word: winWords[i], w: ww, idx: i });
      curW += ww + spaceW;
    }
    if (currentLine.length > 0 && lines.length < (isPortrait ? 4 : 3)) {
      lines.push(currentLine);
    }

    const totalTextH = lines.length * lineH;
    const startY = subBottomY - totalTextH;

    // Only show redundant pill above subtitle if animated portrait cards are disabled
    if (!enableAnimatedActors) {
      if (isDialogue) {
        const spkLabel = active.meta.speakerName!.toUpperCase();
        ctx.font = `700 ${isPortrait ? 18 : 15}px system-ui, -apple-system, sans-serif`;
        const spkW = ctx.measureText(spkLabel).width + 36;
        const spkX = (width - spkW) / 2;
        const spkY = startY - 40;
        drawRoundedRect(ctx, spkX, spkY, spkW, 30, 15);
        ctx.fillStyle = 'rgba(217, 119, 6, 0.88)';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef3c7';
        ctx.fillText(spkLabel, width / 2, spkY + 15);
        ctx.textAlign = 'left';
      } else if (active.meta.kind === 'voiceover') {
        ctx.font = `600 13px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#99f6e4';
        ctx.fillText('VOICEOVER', width / 2, startY - 22);
        ctx.textAlign = 'left';
      }
    }

    // Subtitle text with cinema shadow & karaoke highlight
    ctx.font = `${isDialogue ? 600 : 500} ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = 10;

    lines.forEach((line, lIdx) => {
      const lw =
        line.reduce((acc, item) => acc + item.w, 0) + Math.max(0, line.length - 1) * spaceW;
      let cx = (width - lw) / 2;
      const cy = startY + lIdx * lineH;
      for (const item of line) {
        if (item.idx === localIdx) {
          ctx.fillStyle = '#fbbf24';
        } else if (item.idx < localIdx) {
          ctx.fillStyle = '#f8fafc';
        } else {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
        }
        ctx.fillText(item.word, cx, cy);
        cx += item.w + spaceW;
      }
    });
    ctx.shadowBlur = 0;
  }

  // Subtle progress rule inside bottom bar / edge
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(padX, height - barH - 6, width - padX * 2, 2.5);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(padX, height - barH - 6, (width - padX * 2) * progress, 2.5);

  // Subtle reactive cinema waveform strip at bottom-right
  const waveBars = 7;
  const waveStartX = width - padX - waveBars * 6;
  for (let wb = 0; wb < waveBars; wb++) {
    const hVal = 4 + Math.round(Math.abs(Math.sin(timeSec * 9.5 + wb * 0.9)) * (4 + energy * 12));
    ctx.fillStyle = energy > 0.12 ? 'rgba(251, 191, 36, 0.85)' : 'rgba(148, 163, 184, 0.45)';
    drawRoundedRect(ctx, waveStartX + wb * 6, height - barH - 13 - hVal / 2, 3, hVal, 1.5);
    ctx.fill();
  }

  // Opening Title Card (first 2.2s)
  if (timeSec < 2.2) {
    const alpha = Math.max(0, Math.min(1, 1 - Math.max(0, timeSec - 1.1) / 1.1));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(4, 8, 12, 0.90)';
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f5c469';
    ctx.font = `600 ${isPortrait ? 18 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      `QUBEE & FIDEL CINEMA  ·  SEASON ${episode.seasonNumber}  ·  EPISODE ${episode.episodeNumber}`,
      width / 2,
      height * 0.36
    );

    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${isPortrait ? 48 : 54}px Georgia, Cambria, serif`;
    const seriesLines = wrapTextLines(ctx, series.title, width - padX * 3, 2);
    seriesLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, height * 0.46 + i * (isPortrait ? 58 : 64));
    });

    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.font = `500 ${isPortrait ? 24 : 24}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`“${episode.title}”`, width / 2, height * 0.64);
    ctx.restore();
  }

  // Closing Cliffhanger "To Be Continued..." Card (final 2.4s)
  if (durationSec > 5 && timeSec > durationSec - 2.4) {
    const alpha = Math.max(0, Math.min(1, (timeSec - (durationSec - 2.4)) / 0.9));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(4, 8, 12, 0.88)';
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fbbf24';
    ctx.font = `600 ${isPortrait ? 18 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText('TO BE CONTINUED...', width / 2, height * 0.40);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${isPortrait ? 28 : 30}px Georgia, Cambria, serif`;
    const bridge = episode.nextEpisodeBridge || episode.cliffhangerEnding || series.title;
    const bridgeLines = wrapTextLines(ctx, bridge, width - padX * 3, 3);
    bridgeLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, height * 0.52 + i * 42);
    });
    ctx.restore();
  }
}

function buildEpisodeMediaProject(
  series: DramaSeries,
  episode: DramaEpisode
): { project: DocumentProject; visualMap: Map<string, BeatVisualMeta> } {
  const characterCast: CharacterVoiceProfile[] = series.bible.characters.map((ch, idx) => ({
    id: `char_${idx}`,
    name: ch.name,
    gender: ch.gender,
    ageGroup: ch.ageGroup,
    role: ch.role,
    voiceName: ch.voiceName as GeminiVoiceName,
  }));

  const segments: SegmentItem[] = [];
  const visualMap = new Map<string, BeatVisualMeta>();
  let segIdx = 0;

  const pushSeg = (
    text: string,
    kind: BeatVisualMeta['kind'],
    scene: DramaScene | null,
    heading?: string,
    speakerName?: string,
    emotion?: string
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const matchedChar = speakerName
      ? characterCast.find((c) => c.name.trim().toLowerCase() === speakerName.trim().toLowerCase())
      : undefined;
    const id = `ep_seg_${segIdx}`;
    segments.push({
      id,
      index: segIdx,
      heading,
      text: clean,
      language: series.language,
      confidence: 0.96,
      phoneticText: buildPhoneticText(clean, series.language),
      wordCount: countWords(clean),
      estimatedDurationSec: estimateDurationSeconds(clean, series.language, 1.0),
      speakerName: matchedChar?.name ?? speakerName,
      speakerGender: matchedChar?.gender,
      speakerAgeGroup: matchedChar?.ageGroup,
    });
    visualMap.set(id, {
      segmentId: id,
      scene,
      kind,
      speakerName: matchedChar?.name ?? speakerName,
      speakerGender: matchedChar?.gender,
      emotion: emotion?.trim() || undefined,
    });
    segIdx++;
  };

  if (episode.previouslyOn?.trim()) {
    pushSeg(episode.previouslyOn, 'recap', episode.scenes[0] ?? null, 'Previously On', undefined, 'reflective');
  }

  for (const sc of episode.scenes) {
    if (sc.actionSummary && sc.beats.length === 0) {
      pushSeg(sc.actionSummary, 'action', sc, sc.slugline);
    }
    for (const beat of sc.beats) {
      if (beat.type === 'cue') continue; // visual/audio cue only unless no beats
      pushSeg(
        beat.text,
        beat.type,
        sc,
        sc.slugline,
        beat.type === 'dialogue' || beat.type === 'voiceover' ? beat.speaker : undefined,
        beat.emotion || beat.parenthetical
      );
    }
  }

  if (episode.cliffhangerEnding?.trim()) {
    pushSeg(
      episode.cliffhangerEnding,
      'cliffhanger',
      episode.scenes[episode.scenes.length - 1] ?? null,
      'Cliffhanger Ending'
    );
  }

  if (segments.length === 0) {
    pushSeg(episode.logline || series.title, 'action', episode.scenes[0] ?? null, episode.title);
  }

  return {
    project: {
      id: episode.id,
      title: `${series.title} S${episode.seasonNumber}E${episode.episodeNumber} — ${episode.title}`,
      sourceFileName: `${episode.id}.fountain`,
      sourceFileSize: 0,
      sourceFormat: 'ai-book',
      createdAt: episode.createdAt,
      updatedAt: new Date().toISOString(),
      primaryLanguage: series.language,
      segments,
      characterCast,
    },
    visualMap,
  };
}

function sanitizeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'series-episode'
  );
}

export interface RenderEpisodeVideoOptions {
  series: DramaSeries;
  episode: DramaEpisode;
  aspectRatio: '16:9' | '9:16';
  preferOfflineVoice?: boolean;
  enableAmbientSound?: boolean;
  enableAnimatedActors?: boolean;
  nativeSpeaker?: NativeSpeakerProfile;
  baseSettings?: ExportSettings;
  onProgress?: (pct: number, label: string) => void;
  abortSignal?: AbortSignal;
}

export async function renderAndSaveEpisodeVideo(
  opts: RenderEpisodeVideoOptions
): Promise<{
  updatedEpisode: DramaEpisode;
  videoBlob: Blob;
  audioBlob: Blob | null;
  audioFileName: string;
  audioMimeType: string;
  srtText: string;
  vttText: string;
  fileName: string;
  mimeType: string;
}> {
  const {
    series,
    episode,
    aspectRatio,
    preferOfflineVoice = false,
    enableAmbientSound = true,
    enableAnimatedActors = true,
    nativeSpeaker,
    baseSettings,
    onProgress,
    abortSignal,
  } = opts;

  const isPortrait = aspectRatio === '9:16';
  const width = isPortrait ? 720 : 1280;
  const height = isPortrait ? 1280 : 720;

  onProgress?.(5, 'Loading cinematic backdrops & actor portraits...');
  const [highlandsImg, eveningImg, malePortraitImg, femalePortraitImg] = await Promise.all([
    loadImage(DRAMA_BACKDROPS.highlands),
    loadImage(DRAMA_BACKDROPS.evening),
    loadImage(DRAMA_PORTRAITS.male),
    loadImage(DRAMA_PORTRAITS.female),
  ]);

  const resolvedSpeaker = nativeSpeaker ?? getDefaultNativeSpeaker(series.language);
  const defaultSpeakerGender: 'male' | 'female' =
    resolvedSpeaker.gender === 'female' ? 'female' : 'male';
  const { project, visualMap } = buildEpisodeMediaProject(series, episode);
  const renderSettings: ExportSettings = {
    audioMode: preferOfflineVoice
      ? 'offline-formant'
      : series.language === 'om'
        ? 'afaan-oromoo-native'
        : 'gemini-tts',
    geminiVoiceName: resolvedSpeaker.voiceName ?? baseSettings?.geminiVoiceName ?? 'Charon',
    geminiNarrationStyle: buildNativeSpeakerSpeechStyle(
      resolvedSpeaker,
      series.language === 'om' ? buildNativeOromoSpeechStyle(DEFAULT_OROMO_TONE_PRESET) : undefined
    ),
    oromoTonePreset: DEFAULT_OROMO_TONE_PRESET,
    localServerUrl: baseSettings?.localServerUrl ?? 'http://localhost:5002/api/tts',
    speechRate: baseSettings?.speechRate ?? 1.0,
    speechPitch: baseSettings?.speechPitch ?? 1.0,
    pauseBetweenSegmentsMs: 420,
    videoTheme: 'obsidian-slate',
    videoResolution: isPortrait ? '1080x1920' : '1280x720',
    showPhoneticsOnVideo: false,
    showWaveform: true,
    includeTitleCard: true,
    enableCharacterVoices: (project.characterCast?.length ?? 0) > 0,
  };

  if (abortSignal?.aborted) throw new DOMException('Render aborted', 'AbortError');

  onProgress?.(
    14,
    preferOfflineVoice
      ? 'Synthesizing offline episode cast voices...'
      : `Synthesizing multi-character dialogue (${project.segments.length} beats)...`
  );

  let audioResult: RenderedAudioResult;
  if (preferOfflineVoice) {
    audioResult = await renderOfflineFormantAudio(
      project.segments,
      renderSettings,
      (pct, lbl) => onProgress?.(14 + Math.round(pct * 0.36), lbl)
    );
  } else {
    try {
      audioResult = await renderGeminiTtsAudio(
        project.segments,
        renderSettings,
        (pct, lbl) => onProgress?.(14 + Math.round(pct * 0.36), lbl),
        abortSignal,
        project.characterCast
      );
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      onProgress?.(44, 'Switching to built-in offline cast voices...');
      audioResult = await renderOfflineFormantAudio(project.segments, renderSettings);
    }
  }

  if (abortSignal?.aborted) throw new DOMException('Render aborted', 'AbortError');

  const durationSec = Math.max(3, audioResult.durationSec);
  // Adaptive fps keeps 20+ minute feature episodes smooth while preventing browser memory overload
  const fps = durationSec > 720 ? 12 : 24;
  const sampleRate = 48000;

  onProgress?.(54, 'Analyzing voice & mixing natural cinema soundscape...');
  const rawVoiceChunks: Float32Array[] = [];
  await streamRenderedAudioFloat32Chunks(audioResult, sampleRate, async (chunk) => {
    rawVoiceChunks.push(chunk.slice());
  });
  // Compute vocal energy strictly from human voice so lip/halo animation & ducking react naturally
  const energyEnvelope = computeEnergyEnvelope(rawVoiceChunks, sampleRate, fps, durationSec);
  const pcmChunks = enableAmbientSound
    ? mixHumanizedCinemaSoundscape(
        rawVoiceChunks,
        audioResult.segmentTimings,
        visualMap,
        sampleRate,
        durationSec,
        episode.scenes[0]?.lightingMood ?? 'golden-highlands'
      )
    : rawVoiceChunks;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize cinema video canvas.');

  // Generate poster thumbnail cleanly at ~2.8s (after opening title card)
  const posterTime = Math.min(durationSec * 0.3, 2.8);
  drawCinemaFrame({
    ctx,
    width,
    height,
    highlandsImg,
    eveningImg,
    malePortraitImg,
    femalePortraitImg,
    enableAnimatedActors,
    defaultSpeakerName: resolvedSpeaker.name,
    defaultSpeakerGender,
    series,
    episode,
    timeSec: posterTime,
    durationSec,
    energy: energyEnvelope[Math.min(energyEnvelope.length - 1, Math.floor(posterTime * fps))] ?? 0.3,
    active: findActiveBeat(audioResult.segmentTimings, project.segments, visualMap, posterTime),
    isPortrait,
  });
  const videoPosterDataUrl = canvas.toDataURL('image/jpeg', 0.80);

  let videoBlob: Blob | null = null;
  let mimeType = 'video/mp4';
  let ext = 'mp4';

  const supportsWebCodecs =
    typeof window !== 'undefined' &&
    'VideoEncoder' in window &&
    'AudioEncoder' in window &&
    'VideoFrame' in window &&
    'AudioData' in window;

  if (supportsWebCodecs) {
    try {
      const videoConfig: VideoEncoderConfig = {
        codec: 'avc1.42001f',
        width,
        height,
        bitrate: isPortrait ? 2_200_000 : 3_200_000,
        framerate: fps,
      };
      const audioConfig: AudioEncoderConfig = {
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: 1,
        bitrate: 128_000,
      };
      const [vSup, aSup] = await Promise.all([
        VideoEncoder.isConfigSupported(videoConfig),
        AudioEncoder.isConfigSupported(audioConfig),
      ]);

      if (vSup.supported && aSup.supported) {
        onProgress?.(60, 'Encoding cinema HD MP4 episode...');
        const muxer = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(),
          video: { codec: 'avc', width, height },
          audio: { codec: 'aac', numberOfChannels: 1, sampleRate },
          fastStart: 'in-memory',
        });

        let encodeErr: Error | null = null;
        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        videoEncoder.configure(videoConfig);

        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        audioEncoder.configure(audioConfig);

        let audioTimestampUs = 0;
        const frameSize = 1024;
        for (const chunk of pcmChunks) {
          for (let offset = 0; offset < chunk.length; offset += frameSize) {
            const slice = chunk.subarray(offset, Math.min(chunk.length, offset + frameSize));
            const copy = new Float32Array(slice.length);
            copy.set(slice);
            const audioData = new AudioData({
              format: 'f32-planar',
              sampleRate,
              numberOfFrames: copy.length,
              numberOfChannels: 1,
              timestamp: audioTimestampUs,
              data: copy,
            });
            audioEncoder.encode(audioData);
            audioData.close();
            audioTimestampUs += Math.round((slice.length / sampleRate) * 1_000_000);
          }
        }
        await audioEncoder.flush();

        const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
        for (let f = 0; f < totalFrames; f++) {
          if (abortSignal?.aborted) {
            videoEncoder.close();
            audioEncoder.close();
            throw new DOMException('Render aborted', 'AbortError');
          }
          if (encodeErr) throw encodeErr;
          const timeSec = f / fps;
          drawCinemaFrame({
            ctx,
            width,
            height,
            highlandsImg,
            eveningImg,
            malePortraitImg,
            femalePortraitImg,
            enableAnimatedActors,
            defaultSpeakerName: resolvedSpeaker.name,
            defaultSpeakerGender,
            series,
            episode,
            timeSec,
            durationSec,
            energy: energyEnvelope[Math.min(energyEnvelope.length - 1, f)] ?? 0,
            active: findActiveBeat(audioResult.segmentTimings, project.segments, visualMap, timeSec),
            isPortrait,
          });
          const frame = new VideoFrame(canvas, {
            timestamp: Math.round(timeSec * 1_000_000),
            duration: Math.round(1_000_000 / fps),
          });
          videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
          frame.close();

          if (f % 12 === 0 || f === totalFrames - 1) {
            onProgress?.(
              60 + Math.round(((f + 1) / totalFrames) * 35),
              `Rendering episode frames (${f + 1}/${totalFrames})...`
            );
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        await videoEncoder.flush();
        videoEncoder.close();
        audioEncoder.close();
        muxer.finalize();

        const buf = muxer.target.buffer;
        if (buf.byteLength > 0) {
          videoBlob = new Blob([buf], { type: 'video/mp4' });
          mimeType = 'video/mp4';
          ext = 'mp4';
        }
      }
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      videoBlob = null;
    }
  }

  if (!videoBlob) {
    const recMime = pickSupportedRecorderMime();
    if (!recMime || typeof canvas.captureStream !== 'function') {
      throw new Error('This browser cannot encode MP4 or WebM video.');
    }
    onProgress?.(62, 'Recording cinema episode stream (WebM)...');

    const audioCtx = new AudioContext({ sampleRate });
    let totalSamples = 0;
    for (const c of pcmChunks) totalSamples += c.length;
    const audioBuf = audioCtx.createBuffer(1, Math.max(1, totalSamples), sampleRate);
    const chan = audioBuf.getChannelData(0);
    let pos = 0;
    for (const c of pcmChunks) {
      chan.set(c, pos);
      pos += c.length;
    }
    const source = audioCtx.createBufferSource();
    source.buffer = audioBuf;
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);

    const canvasStream = canvas.captureStream(fps);
    const combined = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(combined, {
      mimeType: recMime,
      videoBitsPerSecond: isPortrait ? 2_000_000 : 2_800_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    const donePromise = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('MediaRecorder failed during episode render.'));
    });

    // Draw initial frame before captureStream starts
    drawCinemaFrame({
      ctx,
      width,
      height,
      highlandsImg,
      eveningImg,
      malePortraitImg,
      femalePortraitImg,
      enableAnimatedActors,
      defaultSpeakerName: resolvedSpeaker.name,
      defaultSpeakerGender,
      series,
      episode,
      timeSec: 0,
      durationSec,
      energy: energyEnvelope[0] ?? 0,
      active: findActiveBeat(audioResult.segmentTimings, project.segments, visualMap, 0),
      isPortrait,
    });
    await audioCtx.resume().catch(() => {});

    recorder.start(250);
    const startedAt = performance.now();
    source.start();

    let rafId = 0;
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (abortSignal?.aborted) {
          cancelAnimationFrame(rafId);
          try {
            source.stop();
          } catch {
            // ignore
          }
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new DOMException('Render aborted', 'AbortError'));
          return;
        }
        const elapsed = (performance.now() - startedAt) / 1000;
        const clamped = Math.min(durationSec, elapsed);
        const idx = Math.min(energyEnvelope.length - 1, Math.floor(clamped * fps));
        drawCinemaFrame({
          ctx,
          width,
          height,
          highlandsImg,
          eveningImg,
          malePortraitImg,
          femalePortraitImg,
          enableAnimatedActors,
          defaultSpeakerName: resolvedSpeaker.name,
          defaultSpeakerGender,
          series,
          episode,
          timeSec: clamped,
          durationSec,
          energy: energyEnvelope[idx] ?? 0,
          active: findActiveBeat(audioResult.segmentTimings, project.segments, visualMap, clamped),
          isPortrait,
        });
        onProgress?.(
          62 + Math.round((clamped / durationSec) * 33),
          `Recording episode (${formatAudioClock(clamped)} / ${formatAudioClock(durationSec)})...`
        );
        if (elapsed >= durationSec + 0.15) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    await donePromise;
    await audioCtx.close();

    mimeType = recMime.split(';')[0] || 'video/webm';
    ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    videoBlob = new Blob(chunks, { type: mimeType });
  }

  if (!videoBlob || videoBlob.size === 0) {
    throw new Error('Rendered episode video was empty.');
  }

  onProgress?.(94, 'Encoding downloadable MP3 soundtrack...');
  const epCode = `s${episode.seasonNumber}e${String(episode.episodeNumber).padStart(2, '0')}`;
  const baseSlug = `${sanitizeSlug(series.title)}-${epCode}-${sanitizeSlug(episode.title)}`;
  let audioBlob: Blob | null = null;
  const audioFileName = `${baseSlug}.mp3`;
  const audioMimeType = 'audio/mpeg';
  try {
    audioBlob = await encodeMixedChunksToMp3Blob(pcmChunks, sampleRate, 24000, 96, abortSignal);
    if (audioBlob.size > 0) {
      await saveEpisodeAudioBlob(series.id, episode.id, audioBlob, audioFileName, audioMimeType);
      try {
        await saveExportedFileToLocalStore({
          title: `${series.title} ${epCode.toUpperCase()} — ${episode.title} (Audio)`,
          fileName: audioFileName,
          kind: 'audio',
          mimeType: audioMimeType,
          blob: audioBlob,
          durationSec: Math.round(durationSec * 10) / 10,
        });
      } catch {
        // Non-fatal
      }
    }
  } catch (err) {
    if (abortSignal?.aborted) throw err;
    audioBlob = null;
  }

  onProgress?.(97, 'Saving episode video & audio to your device library...');
  const srtText = generateSrtSubtitles(project, audioResult.segmentTimings);
  const vttText = generateVttSubtitles(project, audioResult.segmentTimings);
  const fileName = `${baseSlug}.${ext}`;

  await saveEpisodeVideoBlob(series.id, episode.id, videoBlob, fileName, mimeType);

  // Mirror into Saved Exports
  try {
    await saveExportedFileToLocalStore({
      title: `${series.title} ${epCode.toUpperCase()} — ${episode.title}`,
      fileName,
      kind: 'video',
      mimeType,
      blob: videoBlob,
      durationSec: Math.round(durationSec * 10) / 10,
    });
  } catch {
    // Non-fatal: stored in dedicated series video DB
  }

  const updatedEpisode: DramaEpisode = {
    ...episode,
    videoFileName: fileName,
    videoMimeType: mimeType,
    videoSizeBytes: videoBlob.size,
    videoDurationSec: Math.round(durationSec * 10) / 10,
    videoPosterDataUrl,
    hasLocalVideo: true,
    ...(audioBlob && audioBlob.size > 0
      ? {
          audioFileName,
          audioMimeType,
          audioSizeBytes: audioBlob.size,
          audioDurationSec: Math.round(durationSec * 10) / 10,
          hasLocalAudio: true,
        }
      : {}),
  };

  onProgress?.(100, 'Episode film & audio ready to play & download!');
  return {
    updatedEpisode,
    videoBlob,
    audioBlob,
    audioFileName,
    audioMimeType,
    srtText,
    vttText,
    fileName,
    mimeType,
  };
}

export interface RenderEpisodeAudioOptions {
  series: DramaSeries;
  episode: DramaEpisode;
  preferOfflineVoice?: boolean;
  enableAmbientSound?: boolean;
  nativeSpeaker?: NativeSpeakerProfile;
  baseSettings?: ExportSettings;
  onProgress?: (pct: number, label: string) => void;
  abortSignal?: AbortSignal;
}

export async function renderAndSaveEpisodeAudio(
  opts: RenderEpisodeAudioOptions
): Promise<{
  updatedEpisode: DramaEpisode;
  audioBlob: Blob;
  srtText: string;
  vttText: string;
  fileName: string;
  mimeType: string;
}> {
  const {
    series,
    episode,
    preferOfflineVoice = false,
    enableAmbientSound = true,
    nativeSpeaker,
    baseSettings,
    onProgress,
    abortSignal,
  } = opts;

  const resolvedSpeaker = nativeSpeaker ?? getDefaultNativeSpeaker(series.language);
  const { project, visualMap } = buildEpisodeMediaProject(series, episode);
  const renderSettings: ExportSettings = {
    audioMode: preferOfflineVoice
      ? 'offline-formant'
      : series.language === 'om'
        ? 'afaan-oromoo-native'
        : 'gemini-tts',
    geminiVoiceName: resolvedSpeaker.voiceName ?? baseSettings?.geminiVoiceName ?? 'Charon',
    geminiNarrationStyle: buildNativeSpeakerSpeechStyle(
      resolvedSpeaker,
      series.language === 'om' ? buildNativeOromoSpeechStyle(DEFAULT_OROMO_TONE_PRESET) : undefined
    ),
    oromoTonePreset: DEFAULT_OROMO_TONE_PRESET,
    localServerUrl: baseSettings?.localServerUrl ?? 'http://localhost:5002/api/tts',
    speechRate: baseSettings?.speechRate ?? 1.0,
    speechPitch: baseSettings?.speechPitch ?? 1.0,
    pauseBetweenSegmentsMs: 420,
    videoTheme: 'obsidian-slate',
    videoResolution: '1280x720',
    showPhoneticsOnVideo: false,
    showWaveform: true,
    includeTitleCard: true,
    enableCharacterVoices: (project.characterCast?.length ?? 0) > 0,
  };

  if (abortSignal?.aborted) throw new DOMException('Render aborted', 'AbortError');

  onProgress?.(
    10,
    preferOfflineVoice
      ? 'Synthesizing offline episode cast voices...'
      : `Synthesizing multi-character audio (${project.segments.length} beats)...`
  );

  let audioResult: RenderedAudioResult;
  if (preferOfflineVoice) {
    audioResult = await renderOfflineFormantAudio(
      project.segments,
      renderSettings,
      (pct, lbl) => onProgress?.(10 + Math.round(pct * 0.55), lbl)
    );
  } else {
    try {
      audioResult = await renderGeminiTtsAudio(
        project.segments,
        renderSettings,
        (pct, lbl) => onProgress?.(10 + Math.round(pct * 0.55), lbl),
        abortSignal,
        project.characterCast
      );
    } catch (err) {
      if (abortSignal?.aborted) throw err;
      onProgress?.(55, 'Switching to built-in offline cast voices...');
      audioResult = await renderOfflineFormantAudio(project.segments, renderSettings);
    }
  }

  if (abortSignal?.aborted) throw new DOMException('Render aborted', 'AbortError');

  const durationSec = Math.max(3, audioResult.durationSec);
  const sampleRate = 48000;
  onProgress?.(70, 'Mixing humanized voice & natural cinema soundscape...');
  const rawVoiceChunks: Float32Array[] = [];
  await streamRenderedAudioFloat32Chunks(audioResult, sampleRate, async (chunk) => {
    rawVoiceChunks.push(chunk.slice());
  });
  const pcmChunks = enableAmbientSound
    ? mixHumanizedCinemaSoundscape(
        rawVoiceChunks,
        audioResult.segmentTimings,
        visualMap,
        sampleRate,
        durationSec,
        episode.scenes[0]?.lightingMood ?? 'golden-highlands'
      )
    : rawVoiceChunks;

  onProgress?.(84, 'Encoding downloadable MP3 audio...');
  const audioBlob = await encodeMixedChunksToMp3Blob(pcmChunks, sampleRate, 24000, 96, abortSignal);
  if (audioBlob.size === 0) {
    throw new Error('Rendered episode audio was empty.');
  }

  const srtText = generateSrtSubtitles(project, audioResult.segmentTimings);
  const vttText = generateVttSubtitles(project, audioResult.segmentTimings);
  const epCode = `s${episode.seasonNumber}e${String(episode.episodeNumber).padStart(2, '0')}`;
  const fileName = `${sanitizeSlug(series.title)}-${epCode}-${sanitizeSlug(episode.title)}.mp3`;
  const mimeType = 'audio/mpeg';

  onProgress?.(94, 'Saving episode MP3 to your device library...');
  await saveEpisodeAudioBlob(series.id, episode.id, audioBlob, fileName, mimeType);
  try {
    await saveExportedFileToLocalStore({
      title: `${series.title} ${epCode.toUpperCase()} — ${episode.title} (Audio)`,
      fileName,
      kind: 'audio',
      mimeType,
      blob: audioBlob,
      durationSec: Math.round(durationSec * 10) / 10,
    });
  } catch {
    // Non-fatal
  }

  const updatedEpisode: DramaEpisode = {
    ...episode,
    audioFileName: fileName,
    audioMimeType: mimeType,
    audioSizeBytes: audioBlob.size,
    audioDurationSec: Math.round(durationSec * 10) / 10,
    hasLocalAudio: true,
  };

  onProgress?.(100, 'Episode MP3 audio ready to play & download!');
  return { updatedEpisode, audioBlob, srtText, vttText, fileName, mimeType };
}
