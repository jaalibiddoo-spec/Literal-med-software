import type {
  ActionableProtocol,
  AiGeneratorProvider,
  BookLanguageOption,
  BookOutline,
  ChapterEpigraph,
  ChapterEvidencePack,
  CharacterAgeGroup,
  CharacterGender,
  CharacterVoiceProfile,
  CitationFormatStyle,
  CulturalGlossaryNote,
  DailyAutoBookStatus,
  DailyAutoScheduleConfig,
  DailyBookCheckpointDraft,
  DailyBookTrack,
  DisciplineInsightCard,
  DocumentProject,
  ExemplarCaseStudy,
  FictionFormatStyle,
  GeminiQuotaMode,
  GeminiQuotaStatus,
  GeminiTextModelId,
  GeneratedBook,
  GeneratedChapter,
  LiteraryDepth,
  LiteraryRegister,
  PaginatedBookPage,
  PersonalDevDiscipline,
  SupportedLanguage,
} from '../types/studio';
import {
  assignVoiceForPersona,
  extractCharacterCastFromTexts,
} from './characterVoiceEngine';
import {
  compileBookBibliography,
  formatCitation,
  sanitizeSafeHttpUrl,
} from './citationEngine';
import { buildSegmentsFromParagraphs } from './docxParser';

export interface BookGenerationRequest {
  titleOrStory: string;
  language: BookLanguageOption;
  genre: string;
  narrativePov?: string;
  tone?: string;
  formatStyle?: FictionFormatStyle;
  literaryRegister?: LiteraryRegister;
  literaryDepth?: LiteraryDepth;
  personalDevMode?: boolean;
  disciplines?: PersonalDevDiscipline[];
  enableEvidenceGrounding?: boolean;
  citationStyle?: CitationFormatStyle;
  themesOrMotifs?: string;
  charactersOrSetting?: string;
  targetPages: number;
  unlimitedMode?: boolean;
  quotaMode?: GeminiQuotaMode;
  preferredModel?: GeminiTextModelId;
  provider: AiGeneratorProvider;
  ollamaUrl?: string;
  ollamaModel?: string;
}

export interface BookGenerationProgress {
  phase: 'outline' | 'chapters' | 'complete';
  completedChapters: number;
  totalChapters: number;
  estimatedPagesGenerated: number;
  targetPages: number;
  unlimitedMode?: boolean;
  activeModel?: string;
  statusMessage: string;
}

function getOllamaLanguageNote(language: BookLanguageOption | SupportedLanguage): string {
  if (language === 'om') return 'Write strictly in Afaan Oromoo (Qubee script).';
  if (language === 'am') return 'Write strictly in Amharic (Ethiopic Fidel script አማርኛ).';
  if (language === 'ti') return 'Write strictly in Tigrinya (Ethiopic Fidel script ትግርኛ).';
  if (language === 'sid') return 'Write strictly in Sidaamu Afoo (Sidama Latin orthography).';
  if (language === 'wal') return 'Write strictly in Wolayttatto (Wolaytta Latin orthography).';
  if (language === 'aa') return 'Write strictly in Qafar Af (Afar orthography).';
  if (language === 'trilingual') {
    return 'Write parallel sections in Afaan Oromoo, Amharic (አማርኛ), and English.';
  }
  return 'Write in fluent English.';
}

function getSavedOllamaConfig(explicitUrl?: string, explicitModel?: string): {
  url: string;
  model: string;
} | null {
  try {
    const storedUrl =
      explicitUrl?.trim() ||
      (typeof window !== 'undefined'
        ? window.localStorage.getItem('qubee_fidel_ollama_url_v1')?.trim() ?? ''
        : '');
    if (!storedUrl) return null;
    const storedModel =
      explicitModel?.trim() ||
      (typeof window !== 'undefined'
        ? window.localStorage.getItem('qubee_fidel_ollama_model_v1')?.trim() ?? 'llama3.2'
        : 'llama3.2');
    return { url: storedUrl, model: storedModel || 'llama3.2' };
  } catch {
    return null;
  }
}

export interface OllamaAutoConnectResult {
  connected: boolean;
  url: string;
  model: string;
  models: string[];
  transport: 'server-proxy' | 'direct-local' | 'remote-proxy' | 'none';
  label: string;
}

function chooseBestOllamaModel(models: string[], preferred?: string): string {
  const cleanPref = preferred?.trim();
  if (cleanPref && models.includes(cleanPref)) return cleanPref;
  const priorities = [
    'llama3.2',
    'llama3.1',
    'llama3',
    'qwen2.5',
    'qwen3',
    'gemma3',
    'gemma2',
    'mistral',
  ];
  for (const prefix of priorities) {
    const match = models.find((m) => m.toLowerCase().startsWith(prefix));
    if (match) return match;
  }
  return models[0] || cleanPref || 'llama3.2';
}

function createProbeSignal(parentSignal: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onParentAbort = () => ctrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      ctrl.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

export async function autoConnectOllama(options?: {
  preferredUrl?: string;
  preferredModel?: string;
  signal?: AbortSignal;
}): Promise<OllamaAutoConnectResult> {
  const preferredUrl = options?.preferredUrl?.trim();
  const preferredModel = options?.preferredModel?.trim();

  // 1. Check Express local server / OLLAMA_BASE_URL first (zero CORS setup required)
  const serverProbe = createProbeSignal(options?.signal, 2200);
  try {
    const res = await fetch('/api/ollama/auto-detect', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: serverProbe.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        detected?: boolean;
        targetUrl?: string;
        displayLabel?: string;
        models?: string[];
        preferredModel?: string;
      };
      if (data.detected && data.targetUrl) {
        const models = Array.isArray(data.models) ? data.models : [];
        const model = chooseBestOllamaModel(models, preferredModel || data.preferredModel);
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('qubee_fidel_ollama_url_v1', data.targetUrl);
            if (model) window.localStorage.setItem('qubee_fidel_ollama_model_v1', model);
          }
        } catch {
          // ignore storage limits
        }
        return {
          connected: true,
          url: data.targetUrl,
          model,
          models,
          transport: 'server-proxy',
          label: data.displayLabel || 'Local Server Ollama',
        };
      }
    }
  } catch {
    if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  } finally {
    serverProbe.cleanup();
  }

  // 2. Check browser-accessible local/saved endpoints
  const candidates: string[] = [];
  if (
    preferredUrl &&
    preferredUrl !== '__server_env__' &&
    preferredUrl !== '__server_local__'
  ) {
    candidates.push(preferredUrl.replace(/\/+$/, ''));
  }
  for (const localUrl of ['http://localhost:11434', 'http://127.0.0.1:11434']) {
    if (!candidates.includes(localUrl)) candidates.push(localUrl);
  }

  for (const candidate of candidates) {
    if (options?.signal?.aborted) break;
    const isDirect = isLoopbackOllamaUrl(candidate);
    const probe = createProbeSignal(options?.signal, isDirect ? 1400 : 2800);
    try {
      if (isDirect) {
        const res = await fetch(`${candidate}/api/tags`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: probe.signal,
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          models?: Array<{ name?: string; model?: string }>;
        };
        const models = (Array.isArray(data.models) ? data.models : [])
          .map((m) => String(m.name || m.model || '').trim())
          .filter(Boolean);
        const model = chooseBestOllamaModel(models, preferredModel);
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('qubee_fidel_ollama_url_v1', candidate);
            if (model) window.localStorage.setItem('qubee_fidel_ollama_model_v1', model);
          }
        } catch {
          // ignore
        }
        return {
          connected: true,
          url: candidate,
          model,
          models,
          transport: 'direct-local',
          label: `Direct Local Ollama (${candidate})`,
        };
      } else {
        const res = await fetch('/api/ollama/tags', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ollamaUrl: candidate }),
          signal: probe.signal,
        });
        if (!res.ok) continue;
        const data = (await res.json()) as { models?: string[] };
        const models = Array.isArray(data.models) ? data.models : [];
        const model = chooseBestOllamaModel(models, preferredModel);
        return {
          connected: true,
          url: candidate,
          model,
          models,
          transport: 'remote-proxy',
          label: `Remote Ollama (${candidate})`,
        };
      }
    } catch {
      if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      probe.cleanup();
    }
  }

  return {
    connected: false,
    url: preferredUrl || 'http://localhost:11434',
    model: preferredModel || 'llama3.2',
    models: [],
    transport: 'none',
    label: 'No local or remote Ollama server detected',
  };
}

async function resolveOllamaFallbackConfig(
  explicitUrl?: string,
  explicitModel?: string,
  signal?: AbortSignal
): Promise<{ url: string; model: string } | null> {
  const detected = await autoConnectOllama({
    preferredUrl: explicitUrl || getSavedOllamaConfig(explicitUrl, explicitModel)?.url,
    preferredModel: explicitModel || getSavedOllamaConfig(explicitUrl, explicitModel)?.model,
    signal,
  }).catch(() => null);
  if (detected?.connected && detected.models.length > 0) {
    return { url: detected.url, model: detected.model };
  }
  return getSavedOllamaConfig(explicitUrl, explicitModel);
}

export function isLoopbackOllamaUrl(urlStr: string): boolean {
  const trimmed = urlStr.trim();
  if (!trimmed || trimmed === '__server_env__' || trimmed === '__server_local__') {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.localhost')
    );
  } catch {
    return false;
  }
}

function validateOllamaEndpointInput(urlStr: string): string {
  const trimmed = urlStr.trim();
  if (trimmed === '__server_env__' || trimmed === '__server_local__') return trimmed;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Ollama endpoint URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama endpoint URL must start with http:// or https://.');
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

function parseOllamaJson<T>(rawText: string): T {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Ollama returned non-JSON output. Try a JSON-capable model such as llama3.2, qwen2.5, or mistral.');
  }
}

export async function testOllamaEndpoint(
  ollamaUrl: string,
  signal?: AbortSignal
): Promise<{ models: string[]; transport: 'direct' | 'proxy' }> {
  const cleanUrl = validateOllamaEndpointInput(ollamaUrl || 'http://localhost:11434');
  const useDirect = isLoopbackOllamaUrl(cleanUrl);

  if (useDirect) {
    try {
      const res = await fetch(`${cleanUrl}/api/tags`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!res.ok) {
        throw new Error(`Local Ollama returned HTTP ${res.status}.`);
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; model?: string }>;
      };
      const models = (Array.isArray(data.models) ? data.models : [])
        .map((m) => String(m.name || m.model || '').trim())
        .filter(Boolean);
      return { models, transport: 'direct' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      if (err instanceof TypeError) {
        throw new Error(
          `Cannot reach local Ollama at ${cleanUrl}. Run Ollama with browser CORS enabled (OLLAMA_ORIGINS="*" ollama serve), or enter a public HTTPS tunnel URL (e.g., ngrok / Cloudflare Tunnel).`
        );
      }
      throw err;
    }
  }

  const res = await fetch('/api/ollama/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ollamaUrl: cleanUrl }),
    signal,
  });
  const data = await safeReadJson<{ models?: string[]; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Remote Ollama check failed (HTTP ${res.status}).`);
  }
  return {
    models: Array.isArray(data.models) ? data.models : [],
    transport: 'proxy',
  };
}

async function callOllamaGenerateJson<T>(
  ollamaUrl: string,
  model: string,
  systemPrompt: string,
  prompt: string,
  signal?: AbortSignal
): Promise<T> {
  const cleanUrl = validateOllamaEndpointInput(ollamaUrl || 'http://localhost:11434');
  const cleanModel = model.trim() || 'llama3.2';

  if (isLoopbackOllamaUrl(cleanUrl)) {
    try {
      let res = await fetch(`${cleanUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cleanModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ],
          format: 'json',
          stream: false,
          options: { temperature: 0.7 },
        }),
        signal,
      });

      if (res.status === 404 || res.status === 405) {
        res = await fetch(`${cleanUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: cleanModel,
            system: systemPrompt,
            prompt,
            format: 'json',
            stream: false,
            options: { temperature: 0.7 },
          }),
          signal,
        });
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let detail = errText.slice(0, 140);
        try {
          const parsedErr = JSON.parse(errText) as { error?: string };
          if (parsedErr.error) detail = parsedErr.error;
        } catch {
          // ignore
        }
        throw new Error(
          `Local Ollama (${cleanModel}) returned HTTP ${res.status}${detail ? `: ${detail}` : '. Ensure the model is pulled (ollama pull ' + cleanModel + ').'}`
        );
      }

      const data = (await res.json()) as {
        message?: { content?: string };
        response?: string;
      };
      const raw = data.message?.content ?? data.response ?? '';
      if (!raw.trim()) {
        throw new Error(`Local Ollama (${cleanModel}) returned an empty response.`);
      }
      return parseOllamaJson<T>(raw);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      if (err instanceof TypeError) {
        throw new Error(
          `Cannot connect to local Ollama at ${cleanUrl}. Start Ollama with OLLAMA_ORIGINS="*" ollama serve or enter a public HTTPS tunnel URL.`
        );
      }
      throw err;
    }
  }

  const res = await fetch('/api/ollama/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ollamaUrl: cleanUrl,
      model: cleanModel,
      systemPrompt,
      prompt,
    }),
    signal,
  });
  const data = await safeReadJson<{ response?: string; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Ollama proxy returned HTTP ${res.status}.`);
  }
  if (!data.response?.trim()) {
    throw new Error(`Ollama (${cleanModel}) returned an empty response.`);
  }
  return parseOllamaJson<T>(data.response);
}

async function safeReadJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Server returned an unexpected response (HTTP ${res.status}): ${text.slice(0, 140) || 'Empty body'}`
    );
  }
}

async function fetchGeminiJsonDirect<T extends { error?: string }>(
  url: string,
  payload: unknown,
  options: {
    signal?: AbortSignal;
    actionLabel: string;
  }
): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: options.signal,
  });

  const data = await safeReadJson<T>(res);
  if (!res.ok) {
    throw new Error(
      data.error || `Failed ${options.actionLabel} (HTTP ${res.status}).`
    );
  }
  return data;
}

export async function fetchGeminiQuotaStatus(
  signal?: AbortSignal
): Promise<GeminiQuotaStatus | null> {
  try {
    const res = await fetch('/api/ai/quota-status', { signal });
    if (!res.ok) return null;
    return (await res.json()) as GeminiQuotaStatus;
  } catch {
    return null;
  }
}

export async function resetGeminiQuotaCache(): Promise<boolean> {
  try {
    const res = await fetch('/api/ai/reset-quota-cache', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export function normalizeDailyBookFromServer(raw: GeneratedBook | null | undefined): GeneratedBook | null {
  if (!raw || !raw.id || !Array.isArray(raw.chapters) || raw.chapters.length === 0) {
    return null;
  }
  const paragraphs = raw.chapters.flatMap((ch) =>
    (ch.sections ?? []).flatMap((sec) => sec.paragraphs ?? [])
  );
  const resolvedCast =
    Array.isArray(raw.characterCast) &&
    raw.characterCast.length > 0 &&
    raw.characterCast.every((c) => c.id && c.voiceName)
      ? raw.characterCast
      : extractCharacterCastFromTexts(paragraphs, []);

  return {
    ...raw,
    characterCast: resolvedCast,
  };
}

export async function fetchDailyAutoBookStatus(
  signal?: AbortSignal
): Promise<DailyAutoBookStatus | null> {
  try {
    const res = await fetch('/api/ai/daily-book', { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as DailyAutoBookStatus;
    return {
      ...data,
      todayBook: normalizeDailyBookFromServer(data.todayBook),
    };
  } catch {
    return null;
  }
}

export async function updateDailyAutoBookConfig(
  patch: Partial<
    Pick<
      DailyAutoScheduleConfig,
      | 'enabled'
      | 'track'
      | 'languagePreference'
      | 'targetPages'
      | 'preferredModel'
      | 'quotaMode'
      | 'autoPublishToCloud'
    >
  >
): Promise<DailyAutoBookStatus | null> {
  try {
    const res = await fetch('/api/ai/daily-book/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as DailyAutoBookStatus;
    return {
      ...data,
      todayBook: normalizeDailyBookFromServer(data.todayBook),
    };
  } catch {
    return null;
  }
}

export async function fetchDailyBookCheckpoint(dateKey?: string): Promise<{
  dateKey: string;
  draft: DailyBookCheckpointDraft | null;
  todayBook: GeneratedBook | null;
} | null> {
  try {
    const qs = dateKey ? `?dateKey=${encodeURIComponent(dateKey)}` : '';
    const res = await fetch(`/api/ai/daily-book/checkpoint${qs}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      dateKey: string;
      draft: DailyBookCheckpointDraft | null;
      todayBook: GeneratedBook | null;
    };
    return {
      dateKey: data.dateKey,
      draft: data.draft ?? null,
      todayBook: normalizeDailyBookFromServer(data.todayBook),
    };
  } catch {
    return null;
  }
}

export function buildDailyAvoidBooks(
  books: GeneratedBook[] | null | undefined,
  maxItems = 120
): Array<{
  title: string;
  genre?: string;
  formatStyle?: string;
  themesOrMotifs?: string;
  synopsis?: string;
  dateKey?: string;
}> {
  if (!Array.isArray(books) || books.length === 0) return [];
  const seen = new Set<string>();
  const out: Array<{
    title: string;
    genre?: string;
    formatStyle?: string;
    themesOrMotifs?: string;
    synopsis?: string;
    dateKey?: string;
  }> = [];
  for (const b of books) {
    const title = String(b?.title ?? '').trim();
    if (!title) continue;
    const key = title.toLowerCase().replace(/[^a-z0-9\u1200-\u137f]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: title.slice(0, 160),
      genre: b.genre ? String(b.genre).slice(0, 100) : undefined,
      formatStyle: b.formatStyle ? String(b.formatStyle).slice(0, 60) : undefined,
      themesOrMotifs: b.themesOrMotifs ? String(b.themesOrMotifs).slice(0, 240) : undefined,
      synopsis: b.synopsis ? String(b.synopsis).slice(0, 260) : undefined,
      dateKey: b.dailyEditionDateKey ? String(b.dailyEditionDateKey).slice(0, 24) : undefined,
    });
    if (out.length >= maxItems) break;
  }
  return out;
}

export async function restoreDailyBookCheckpointToServer(payload: {
  draft?: DailyBookCheckpointDraft | null;
  todayBook?: GeneratedBook | null;
  avoidBooks?: Array<{
    title: string;
    genre?: string;
    formatStyle?: string;
    themesOrMotifs?: string;
    synopsis?: string;
    dateKey?: string;
  }>;
}): Promise<
  (DailyAutoBookStatus & { restoredBook?: boolean; restoredDraft?: boolean }) | null
> {
  try {
    const res = await fetch('/api/ai/daily-book/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as DailyAutoBookStatus & {
      restoredBook?: boolean;
      restoredDraft?: boolean;
    };
    return {
      ...data,
      todayBook: normalizeDailyBookFromServer(data.todayBook),
    };
  } catch {
    return null;
  }
}

export async function triggerDailyAutoBook(opts?: {
  force?: boolean;
  wait?: boolean;
  track?: DailyBookTrack;
  avoidBooks?: Array<{
    title: string;
    genre?: string;
    formatStyle?: string;
    themesOrMotifs?: string;
    synopsis?: string;
    dateKey?: string;
  }>;
}): Promise<(DailyAutoBookStatus & { book?: GeneratedBook | null; error?: string }) | null> {
  const res = await fetch('/api/ai/daily-book/trigger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      force: Boolean(opts?.force),
      wait: opts?.wait ?? true,
      ...(Array.isArray(opts?.avoidBooks) && opts.avoidBooks.length > 0
        ? { avoidBooks: opts.avoidBooks }
        : {}),
    }),
  });
  const data = (await res.json()) as DailyAutoBookStatus & {
    book?: GeneratedBook | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Daily book generation returned HTTP ${res.status}`);
  }
  return {
    ...data,
    todayBook: normalizeDailyBookFromServer(data.todayBook),
    book: normalizeDailyBookFromServer(data.book ?? data.todayBook),
  };
}

async function generateOutlineViaGemini(
  req: BookGenerationRequest,
  signal?: AbortSignal,
  continuation?: {
    batchPages?: number;
    startChapterNumber?: number;
    previousSummary?: string;
    existingChapterTitles?: string[];
  }
): Promise<BookOutline> {
  const data = await fetchGeminiJsonDirect<{
    outline?: BookOutline;
    error?: string;
  }>(
    '/api/ai/outline',
    {
      titleOrStory: req.titleOrStory,
      language: req.language,
      genre: req.genre,
      narrativePov: req.narrativePov,
      tone: req.tone,
      formatStyle: req.formatStyle ?? 'novel-acts',
      literaryRegister: req.literaryRegister ?? 'classical-literary',
      literaryDepth: req.literaryDepth ?? 'sophisticated',
      themesOrMotifs: req.themesOrMotifs ?? '',
      charactersOrSetting: req.charactersOrSetting,
      targetPages: continuation?.batchPages ?? req.targetPages,
      startChapterNumber: continuation?.startChapterNumber ?? 1,
      previousSummary: continuation?.previousSummary ?? '',
      existingChapterTitles: continuation?.existingChapterTitles ?? [],
      personalDevMode: Boolean(req.personalDevMode || req.formatStyle === 'exemplary-treatise'),
      disciplines: req.disciplines ?? [],
      quotaMode: req.quotaMode ?? 'max-daily',
      preferredModel: req.preferredModel,
    },
    {
      signal,
      actionLabel: 'generating outline',
    }
  );

  if (!data.outline) {
    throw new Error('Failed to generate outline.');
  }
  if (!Array.isArray(data.outline.chapters) || data.outline.chapters.length === 0) {
    throw new Error('The AI outline returned no chapters. Please try generating again.');
  }
  return data.outline;
}

interface RawCharacterEntry {
  name: string;
  gender?: string;
  ageGroup?: string;
  role?: string;
}

function buildCharacterProfiles(
  rawList: RawCharacterEntry[] | undefined,
  existingCast: CharacterVoiceProfile[] = []
): CharacterVoiceProfile[] {
  const merged = [...existingCast];
  const seen = new Set(merged.map((c) => c.name.trim().toLowerCase()));
  for (const item of rawList ?? []) {
    const name = item.name?.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    const rawG = String(item.gender ?? '').toLowerCase();
    const gender: CharacterGender =
      rawG === 'female' ? 'female' : rawG === 'male' ? 'male' : 'neutral';
    const rawA = String(item.ageGroup ?? '').toLowerCase();
    const ageGroup: CharacterAgeGroup =
      rawA === 'child' || rawA === 'young' || rawA === 'elder' ? rawA : 'adult';
    const spec = assignVoiceForPersona(gender, ageGroup, merged.length);
    seen.add(name.toLowerCase());
    merged.push({
      id: `char_${name.toLowerCase().replace(/[^a-z0-9\u1200-\u137F]+/g, '_')}`,
      name,
      gender,
      ageGroup,
      role: item.role?.trim(),
      voiceName: spec.voiceName,
      voiceStyle: spec.voiceStyle,
    });
  }
  return merged;
}

async function generateChapterViaGemini(
  outline: BookOutline,
  chapterIdx: number,
  req: BookGenerationRequest,
  previousSummary: string,
  characterCast: CharacterVoiceProfile[],
  signal?: AbortSignal
): Promise<{ chapter: GeneratedChapter; newCharacters: RawCharacterEntry[] }> {
  const chPlan = outline.chapters[chapterIdx];
  const data = await fetchGeminiJsonDirect<{
    chapter?: {
      chapterTitle: string;
      narrativeArcBeat?: string;
      settingCue?: string;
      epigraph?: ChapterEpigraph;
      sections: Array<{ heading: string; paragraphs: string[] }>;
      disciplineInsights?: DisciplineInsightCard[];
      caseStudy?: ExemplarCaseStudy;
      actionProtocol?: ActionableProtocol;
      culturalNotes?: CulturalGlossaryNote[];
      newCharacters?: RawCharacterEntry[];
      continuitySummary: string;
    };
    error?: string;
  }>(
    '/api/ai/chapter',
    {
      bookTitle: outline.bookTitle,
      subtitle: outline.subtitle,
      language: req.language,
      genre: req.genre,
      narrativePov: req.narrativePov,
      tone: req.tone,
      formatStyle: req.formatStyle ?? 'novel-acts',
      literaryRegister: req.literaryRegister ?? 'classical-literary',
      literaryDepth: req.literaryDepth ?? 'sophisticated',
      themesOrMotifs: req.themesOrMotifs ?? '',
      charactersOrSetting: req.charactersOrSetting,
      characterCast,
      chapterNumber: chPlan.chapterNumber ?? chapterIdx + 1,
      totalChapters: outline.chapters.length,
      chapterTitle: chPlan.chapterTitle,
      chapterSummary: chPlan.summary,
      narrativeArcBeat: chPlan.narrativeArcBeat ?? '',
      settingCue: chPlan.settingCue ?? '',
      epigraphPrompt: chPlan.epigraphPrompt ?? '',
      sections: chPlan.sections,
      targetPagesForChapter: chPlan.targetPagesForChapter,
      previousSummary,
      personalDevMode: Boolean(req.personalDevMode || req.formatStyle === 'exemplary-treatise'),
      disciplines: req.disciplines ?? [],
      quotaMode: req.quotaMode ?? 'max-daily',
      preferredModel: req.preferredModel,
    },
    {
      signal,
      actionLabel: `writing chapter ${chPlan.chapterNumber ?? chapterIdx + 1}`,
    }
  );

  if (!data.chapter) {
    throw new Error(`Failed to generate chapter ${chapterIdx + 1}.`);
  }

  return {
    chapter: {
      chapterNumber: chPlan.chapterNumber ?? chapterIdx + 1,
      chapterTitle: data.chapter.chapterTitle || chPlan.chapterTitle,
      targetPagesForChapter: chPlan.targetPagesForChapter,
      narrativeArcBeat: data.chapter.narrativeArcBeat || chPlan.narrativeArcBeat,
      settingCue: data.chapter.settingCue || chPlan.settingCue,
      epigraph: data.chapter.epigraph,
      sections: Array.isArray(data.chapter.sections) ? data.chapter.sections : [],
      disciplineInsights:
        Array.isArray(data.chapter.disciplineInsights) &&
        data.chapter.disciplineInsights.length > 0
          ? data.chapter.disciplineInsights
          : undefined,
      caseStudy: data.chapter.caseStudy?.scenario ? data.chapter.caseStudy : undefined,
      actionProtocol:
        data.chapter.actionProtocol &&
        (data.chapter.actionProtocol.steps?.length > 0 ||
          data.chapter.actionProtocol.socraticQuestion)
          ? data.chapter.actionProtocol
          : undefined,
      culturalNotes: Array.isArray(data.chapter.culturalNotes)
        ? data.chapter.culturalNotes
        : undefined,
      continuitySummary: data.chapter.continuitySummary ?? '',
    },
    newCharacters: Array.isArray(data.chapter.newCharacters)
      ? data.chapter.newCharacters
      : [],
  };
}

export async function groundChapterEvidenceWithSearch(
  book: Pick<GeneratedBook, 'title' | 'language' | 'genre'>,
  chapter: GeneratedChapter,
  opts?: {
    quotaMode?: GeminiQuotaMode;
    preferredModel?: GeminiTextModelId;
  },
  signal?: AbortSignal
): Promise<ChapterEvidencePack> {
  const excerpt = (chapter.sections ?? [])
    .slice(0, 2)
    .map((s) => `${s.heading ? `${s.heading}: ` : ''}${(s.paragraphs ?? []).slice(0, 2).join(' ')}`)
    .join('\n')
    .slice(0, 2600);

  const data = await fetchGeminiJsonDirect<{
    evidencePack?: ChapterEvidencePack;
    error?: string;
  }>(
    '/api/ai/evidence-ground',
    {
      bookTitle: book.title,
      chapterTitle: chapter.chapterTitle,
      chapterNumber: chapter.chapterNumber,
      language: book.language,
      genre: book.genre,
      thesis: chapter.narrativeArcBeat || chapter.continuitySummary || '',
      disciplineInsights: chapter.disciplineInsights ?? [],
      excerpt,
      quotaMode: opts?.quotaMode ?? 'max-daily',
      preferredModel: opts?.preferredModel,
    },
    {
      signal,
      actionLabel: `verifying citations for chapter ${chapter.chapterNumber}`,
    }
  );

  if (!data.evidencePack) {
    throw new Error(data.error || `No evidence pack returned for chapter ${chapter.chapterNumber}.`);
  }
  return data.evidencePack;
}

async function generateOutlineViaOllama(
  req: BookGenerationRequest,
  signal?: AbortSignal,
  continuation?: {
    batchPages?: number;
    startChapterNumber?: number;
    previousSummary?: string;
    existingChapterTitles?: string[];
  }
): Promise<BookOutline> {
  const endpoint = req.ollamaUrl || 'http://localhost:11434';
  const model = (req.ollamaModel || 'llama3.2').trim();
  const requestedPages = Math.max(1, Math.round(continuation?.batchPages ?? req.targetPages));
  const startNum = continuation?.startChapterNumber ?? 1;
  const chapterCount =
    requestedPages <= 3
      ? requestedPages
      : requestedPages <= 25
        ? Math.max(4, Math.ceil(requestedPages / 3))
        : Math.min(20, Math.max(10, Math.ceil(requestedPages / 8)));

  const continuationNote =
    startNum > 1
      ? `\nContinue starting from Chapter ${startNum}. Earlier summary: ${continuation?.previousSummary || ''}. Avoid repeating titles: ${(continuation?.existingChapterTitles || []).slice(-15).join(', ')}`
      : '';

  const systemPrompt = `You are a master multilingual novelist and book architect. ${getOllamaLanguageNote(req.language)} Always reply with strictly valid JSON only.`;

  const prompt = `Return strictly valid JSON matching this schema:
{
  "bookTitle": "string",
  "subtitle": "string",
  "synopsis": "string",
  "characterCast": [
    { "name": "string", "gender": "male or female", "ageGroup": "child | young | adult | elder", "role": "string" }
  ],
  "chapters": [
    {
      "chapterNumber": ${startNum},
      "chapterTitle": "string",
      "summary": "string",
      "narrativeArcBeat": "string",
      "settingCue": "string",
      "epigraphPrompt": "string",
      "targetPagesForChapter": 4,
      "sections": ["Section 1", "Section 2", "Section 3"]
    }
  ]
}
Create a ${chapterCount}-chapter outline (chapters ${startNum} to ${startNum + chapterCount - 1}) totaling ${requestedPages} pages for a ${req.genre} (Format: ${req.formatStyle || 'novel-acts'}, Register: ${req.literaryRegister || 'classical-literary'}, POV: ${req.narrativePov || 'Third Person'}, Tone: ${req.tone || 'Dramatic'}) about: "${req.titleOrStory}".${req.themesOrMotifs?.trim() ? `\nThemes/Motifs: ${req.themesOrMotifs.trim()}` : ''}${req.charactersOrSetting?.trim() ? `\nCharacters/Setting: ${req.charactersOrSetting.trim()}` : ''}${continuationNote}`;

  const parsed = await callOllamaGenerateJson<{
    bookTitle?: string;
    subtitle?: string;
    synopsis?: string;
    characterCast?: RawCharacterEntry[];
    chapters?: Array<{
      chapterNumber?: number;
      chapterTitle?: string;
      summary?: string;
      narrativeArcBeat?: string;
      settingCue?: string;
      epigraphPrompt?: string;
      targetPagesForChapter?: number;
      sections?: unknown;
    }>;
  }>(endpoint, model, systemPrompt, prompt, signal);

  const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
  if (rawChapters.length === 0) {
    throw new Error('Ollama returned an outline without chapters. Try testing the model or adjusting your prompt.');
  }

  return {
    bookTitle: parsed.bookTitle?.trim() || req.titleOrStory.trim().slice(0, 80),
    subtitle: parsed.subtitle?.trim() || '',
    synopsis: parsed.synopsis?.trim() || '',
    characterCast: buildCharacterProfiles(
      Array.isArray(parsed.characterCast) ? parsed.characterCast : [],
      []
    ),
    chapters: rawChapters.map((ch, idx) => ({
      chapterNumber: Number(ch.chapterNumber) || startNum + idx,
      chapterTitle: String(ch.chapterTitle ?? '').trim() || `Chapter ${startNum + idx}`,
      summary: String(ch.summary ?? '').trim(),
      narrativeArcBeat: ch.narrativeArcBeat ? String(ch.narrativeArcBeat).trim() : undefined,
      settingCue: ch.settingCue ? String(ch.settingCue).trim() : undefined,
      epigraphPrompt: ch.epigraphPrompt ? String(ch.epigraphPrompt).trim() : undefined,
      targetPagesForChapter: Math.max(1, Number(ch.targetPagesForChapter) || 2),
      sections:
        Array.isArray(ch.sections) && ch.sections.length > 0
          ? ch.sections.map((s) => String(s).trim()).filter(Boolean)
          : ['Opening Scene', 'Development', 'Closing Beat'],
    })),
  };
}

async function generateChapterViaOllama(
  outline: BookOutline,
  chapterIdx: number,
  req: BookGenerationRequest,
  previousSummary: string,
  characterCast: CharacterVoiceProfile[],
  signal?: AbortSignal
): Promise<{ chapter: GeneratedChapter; newCharacters: RawCharacterEntry[] }> {
  const endpoint = req.ollamaUrl || 'http://localhost:11434';
  const model = (req.ollamaModel || 'llama3.2').trim();
  const chPlan = outline.chapters[chapterIdx];
  const wordsPerPage = req.literaryDepth === 'standard' ? 260 : 320;
  const targetWords = Math.max(250, (chPlan.targetPagesForChapter || 2) * wordsPerPage);

  const isPersonalDev = Boolean(req.personalDevMode || req.formatStyle === 'exemplary-treatise');
  const systemPrompt = isPersonalDev
    ? `You are an elite multidisciplinary author synthesizing Psychology, Critical Thinking, Sociology, Philosophy, and Economics into an exemplary personal development treatise. ${getOllamaLanguageNote(req.language)} Always return strictly valid JSON only.`
    : `You are a skilled multilingual fiction author crafting literary fiction in format "${req.formatStyle || 'novel-acts'}" and register "${req.literaryRegister || 'classical-literary'}". ${getOllamaLanguageNote(req.language)} Write rich prose with clearly attributed dialogue so each character can be voiced by gender and age. Always return strictly valid JSON only.`;

  const castSummary =
    characterCast.length > 0
      ? `\nCharacter Cast: ${characterCast.slice(0, 12).map((c) => `${c.name} (${c.gender}, ${c.ageGroup})`).join(', ')}`
      : '';

  const prompt = `Return strictly valid JSON:
{
  "chapterTitle": "string",
  "narrativeArcBeat": "string",
  "settingCue": "string",
  "epigraph": { "quote": "string", "attribution": "string" },
  "sections": [
    { "heading": "string", "paragraphs": ["paragraph 1", "paragraph 2"] }
  ],
  ${
    isPersonalDev
      ? `"disciplineInsights": [
    { "discipline": "Psychology | Critical Thinking | Sociology | Philosophy | Economics", "conceptName": "string", "keyThinkerOrTheory": "string", "explanation": "string", "practicalApplication": "string" }
  ],
  "caseStudy": { "title": "string", "scenario": "string", "interdisciplinaryAnalysis": "string" },
  "actionProtocol": { "pillarTitle": "string", "steps": ["step 1", "step 2", "step 3", "step 4"], "socraticQuestion": "string" },`
      : ''
  }
  "culturalNotes": [
    { "term": "string", "meaning": "string" }
  ],
  "newCharacters": [
    { "name": "string", "gender": "male or female", "ageGroup": "child | young | adult | elder", "role": "string" }
  ],
  "continuitySummary": "string"
}
Book: "${outline.bookTitle}" (${req.genre} | Format: ${req.formatStyle || 'novel-acts'} | POV: ${req.narrativePov || 'Third Person'} | Tone: ${req.tone || 'Dramatic'})${castSummary}
Chapter ${chPlan.chapterNumber ?? chapterIdx + 1}: "${chPlan.chapterTitle}"
Summary: ${chPlan.summary}
${chPlan.settingCue ? `Setting / Domain Cue: ${chPlan.settingCue}` : ''}
Previous context: ${previousSummary || 'Opening chapter.'}
Sections: ${(chPlan.sections || []).join(', ')}
${
  isPersonalDev
    ? `Write approximately ${targetWords} words of expanded interdisciplinary knowledge across Psychology, Critical Thinking, Sociology, Philosophy, and Economics, plus 5 disciplineInsights cards, 1 caseStudy, 1 actionProtocol with 4 steps + socraticQuestion, and 3 glossary notes.`
    : `Write approximately ${targetWords} words across rich paragraphs with an authentic proverb/epigraph and 2 culturalNotes.`
}`;

  const parsed = await callOllamaGenerateJson<{
    chapterTitle?: string;
    narrativeArcBeat?: string;
    settingCue?: string;
    epigraph?: { quote?: string; attribution?: string };
    sections?: Array<{ heading?: string; paragraphs?: unknown }>;
    disciplineInsights?: DisciplineInsightCard[];
    caseStudy?: ExemplarCaseStudy;
    actionProtocol?: ActionableProtocol;
    culturalNotes?: Array<{ term?: string; meaning?: string }>;
    newCharacters?: RawCharacterEntry[];
    continuitySummary?: string;
  }>(endpoint, model, systemPrompt, prompt, signal);

  const normalizedSections = Array.isArray(parsed.sections)
    ? parsed.sections
        .map((s) => {
          const paras = Array.isArray(s.paragraphs)
            ? s.paragraphs.map((p) => String(p).trim()).filter(Boolean)
            : typeof s.paragraphs === 'string'
              ? s.paragraphs.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
              : [];
          return {
            heading: String(s.heading ?? '').trim(),
            paragraphs: paras,
          };
        })
        .filter((s) => s.paragraphs.length > 0)
    : [];

  const epQuote = parsed.epigraph?.quote?.trim() || '';

  return {
    chapter: {
      chapterNumber: chPlan.chapterNumber ?? chapterIdx + 1,
      chapterTitle: parsed.chapterTitle?.trim() || chPlan.chapterTitle,
      targetPagesForChapter: chPlan.targetPagesForChapter,
      narrativeArcBeat: parsed.narrativeArcBeat?.trim() || chPlan.narrativeArcBeat,
      settingCue: parsed.settingCue?.trim() || chPlan.settingCue,
      epigraph: epQuote
        ? { quote: epQuote, attribution: parsed.epigraph?.attribution?.trim() || undefined }
        : undefined,
      sections:
        normalizedSections.length > 0
          ? normalizedSections
          : [{ heading: chPlan.chapterTitle, paragraphs: [chPlan.summary || previousSummary || outline.synopsis] }],
      disciplineInsights:
        Array.isArray(parsed.disciplineInsights) && parsed.disciplineInsights.length > 0
          ? parsed.disciplineInsights
          : undefined,
      caseStudy: parsed.caseStudy?.scenario ? parsed.caseStudy : undefined,
      actionProtocol:
        parsed.actionProtocol &&
        (Array.isArray(parsed.actionProtocol.steps) || parsed.actionProtocol.socraticQuestion)
          ? parsed.actionProtocol
          : undefined,
      culturalNotes: Array.isArray(parsed.culturalNotes)
        ? parsed.culturalNotes
            .map((n) => ({
              term: String(n.term ?? '').trim(),
              meaning: String(n.meaning ?? '').trim(),
            }))
            .filter((n) => n.term && n.meaning)
        : undefined,
      continuitySummary: parsed.continuitySummary?.trim() || '',
    },
    newCharacters: Array.isArray(parsed.newCharacters) ? parsed.newCharacters : [],
  };
}

async function generateOutlineWithFailover(
  req: BookGenerationRequest,
  continuation: {
    batchPages?: number;
    startChapterNumber?: number;
    previousSummary?: string;
    existingChapterTitles?: string[];
  },
  onFailoverProgress: (statusMessage: string) => void,
  abortSignal?: AbortSignal
): Promise<BookOutline> {
  if (req.provider === 'local-ollama') {
    return generateOutlineViaOllama(req, abortSignal, continuation);
  }
  try {
    return await generateOutlineViaGemini(req, abortSignal, continuation);
  } catch (gemErr) {
    if (abortSignal?.aborted) throw gemErr;
    const fallbackCfg = await resolveOllamaFallbackConfig(
      req.ollamaUrl,
      req.ollamaModel,
      abortSignal
    );
    if (!fallbackCfg) throw gemErr;
    onFailoverProgress(
      `Gemini unavailable — failing over to Ollama (${fallbackCfg.model})...`
    );
    try {
      return await generateOutlineViaOllama(
        { ...req, ollamaUrl: fallbackCfg.url, ollamaModel: fallbackCfg.model },
        abortSignal,
        continuation
      );
    } catch {
      throw gemErr;
    }
  }
}

async function generateChapterWithFailover(
  outline: BookOutline,
  chapterIdx: number,
  req: BookGenerationRequest,
  previousSummary: string,
  characterCast: CharacterVoiceProfile[],
  onFailoverProgress: (statusMessage: string) => void,
  abortSignal?: AbortSignal
): Promise<{ chapter: GeneratedChapter; newCharacters: RawCharacterEntry[] }> {
  if (req.provider === 'local-ollama') {
    return generateChapterViaOllama(
      outline,
      chapterIdx,
      req,
      previousSummary,
      characterCast,
      abortSignal
    );
  }
  try {
    return await generateChapterViaGemini(
      outline,
      chapterIdx,
      req,
      previousSummary,
      characterCast,
      abortSignal
    );
  } catch (gemErr) {
    if (abortSignal?.aborted) throw gemErr;
    const fallbackCfg = await resolveOllamaFallbackConfig(
      req.ollamaUrl,
      req.ollamaModel,
      abortSignal
    );
    if (!fallbackCfg) throw gemErr;
    const chNum = outline.chapters[chapterIdx]?.chapterNumber ?? chapterIdx + 1;
    onFailoverProgress(`Failover to Ollama (${fallbackCfg.model}) for Chapter ${chNum}...`);
    try {
      return await generateChapterViaOllama(
        outline,
        chapterIdx,
        { ...req, ollamaUrl: fallbackCfg.url, ollamaModel: fallbackCfg.model },
        previousSummary,
        characterCast,
        abortSignal
      );
    } catch {
      throw gemErr;
    }
  }
}

export interface ActiveBookWriteCheckpoint {
  version: 1;
  mode: 'generate' | 'extend';
  bookId: string;
  bookTitle: string;
  request: BookGenerationRequest;
  activeOutline: BookOutline | null;
  nextChapterIndexInOutline: number;
  volumeNumber: number;
  plannedPagesSoFar: number;
  previousSummary: string;
  estimatedTotalChapters: number;
  remainingPages?: number;
  addedChaptersCount?: number;
  status: 'in-progress' | 'paused' | 'error';
  lastError?: string;
  savedAt: string;
}

const ACTIVE_WRITE_CHECKPOINT_KEY = 'qubee_fidel_active_write_checkpoint_v1';

export function loadActiveWriteCheckpoint(): ActiveBookWriteCheckpoint | null {
  try {
    const raw = localStorage.getItem(ACTIVE_WRITE_CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveBookWriteCheckpoint>;
    if (parsed && parsed.version === 1 && parsed.bookId && parsed.request) {
      return parsed as ActiveBookWriteCheckpoint;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveWriteCheckpoint(cp: ActiveBookWriteCheckpoint): void {
  try {
    localStorage.setItem(ACTIVE_WRITE_CHECKPOINT_KEY, JSON.stringify(cp));
  } catch {
    // Ignore storage quota errors so book writing keeps running smoothly
  }
}

export function clearActiveWriteCheckpoint(): void {
  try {
    localStorage.removeItem(ACTIVE_WRITE_CHECKPOINT_KEY);
  } catch {
    // ignore
  }
}

export async function generateFullBook(
  req: BookGenerationRequest,
  callbacks: {
    onProgress: (progress: BookGenerationProgress) => void;
    onBookUpdated: (book: GeneratedBook) => void;
    onCheckpointChanged?: (cp: ActiveBookWriteCheckpoint | null) => void;
  },
  abortSignal?: AbortSignal,
  resumeContext?: {
    existingBook: GeneratedBook;
    checkpoint: ActiveBookWriteCheckpoint;
  }
): Promise<GeneratedBook> {
  const isUnlimited = Boolean(req.unlimitedMode);
  const requestedTotalPages = Math.max(1, Math.round(req.targetPages));
  const batchPageLimit = 120;
  const firstBatchPages = isUnlimited
    ? batchPageLimit
    : Math.min(requestedTotalPages, batchPageLimit);

  let book: GeneratedBook;
  let activeOutline: BookOutline;
  let previousSummary: string;
  let plannedPagesSoFar: number;
  let volumeNumber: number;
  let estimatedTotalChapters: number;
  let startIdxInOutline = 0;

  const persistCheckpoint = (
    status: ActiveBookWriteCheckpoint['status'],
    nextIdx: number,
    lastError?: string
  ) => {
    const cp: ActiveBookWriteCheckpoint = {
      version: 1,
      mode: 'generate',
      bookId: book.id,
      bookTitle: book.title,
      request: req,
      activeOutline,
      nextChapterIndexInOutline: nextIdx,
      volumeNumber,
      plannedPagesSoFar,
      previousSummary,
      estimatedTotalChapters,
      status,
      lastError,
      savedAt: new Date().toISOString(),
    };
    saveActiveWriteCheckpoint(cp);
    callbacks.onCheckpointChanged?.(cp);
  };

  if (resumeContext?.checkpoint.activeOutline && resumeContext.existingBook) {
    const cp = resumeContext.checkpoint;
    const savedOutline = cp.activeOutline;
    if (!savedOutline) {
      throw new Error('Saved outline checkpoint is missing.');
    }
    book = {
      ...resumeContext.existingBook,
      chapters: [...resumeContext.existingBook.chapters],
    };
    activeOutline = savedOutline;
    previousSummary = cp.previousSummary || book.synopsis || '';
    plannedPagesSoFar = cp.plannedPagesSoFar || firstBatchPages;
    volumeNumber = Math.max(1, cp.volumeNumber || 1);
    estimatedTotalChapters = Math.max(
      cp.estimatedTotalChapters || activeOutline.chapters.length,
      book.chapters.length + Math.max(0, activeOutline.chapters.length - cp.nextChapterIndexInOutline)
    );
    startIdxInOutline = Math.max(
      0,
      Math.min(activeOutline.chapters.length, cp.nextChapterIndexInOutline || 0)
    );

    callbacks.onProgress({
      phase: 'chapters',
      completedChapters: book.chapters.length,
      totalChapters: Math.max(estimatedTotalChapters, book.chapters.length + 1),
      estimatedPagesGenerated: paginateBookToPages(book).length,
      targetPages: requestedTotalPages,
      unlimitedMode: isUnlimited,
      statusMessage: `Auto-resuming "${book.title}" from Chapter ${book.chapters.length + 1}...`,
    });
    persistCheckpoint('in-progress', startIdxInOutline);
  } else {
    callbacks.onProgress({
      phase: 'outline',
      completedChapters: 0,
      totalChapters: 1,
      estimatedPagesGenerated: 0,
      targetPages: requestedTotalPages,
      unlimitedMode: isUnlimited,
      statusMessage: isUnlimited
        ? 'Designing Volume 1 blueprint for continuous unlimited writing...'
        : 'Designing chapter blueprint and story arc...',
    });

    const firstOutline = await generateOutlineWithFailover(
      req,
      { batchPages: firstBatchPages },
      (statusMessage) =>
        callbacks.onProgress({
          phase: 'outline',
          completedChapters: 0,
          totalChapters: 1,
          estimatedPagesGenerated: 0,
          targetPages: requestedTotalPages,
          unlimitedMode: isUnlimited,
          statusMessage,
        }),
      abortSignal
    );

    const initialCast = buildCharacterProfiles(
      firstOutline.characterCast as RawCharacterEntry[] | undefined,
      []
    );

    const now = new Date().toISOString();
    book = {
      id: `book_${Date.now().toString(36)}`,
      promptInput: req.titleOrStory.trim(),
      title: firstOutline.bookTitle || req.titleOrStory.trim(),
      subtitle: firstOutline.subtitle || '',
      synopsis: firstOutline.synopsis || '',
      language: req.language,
      genre: req.genre,
      narrativePov: req.narrativePov,
      tone: req.tone,
      formatStyle: req.formatStyle ?? 'novel-acts',
      literaryRegister: req.literaryRegister ?? 'classical-literary',
      literaryDepth: req.literaryDepth ?? 'sophisticated',
      personalDevTrack: Boolean(req.personalDevMode || req.formatStyle === 'exemplary-treatise'),
      disciplinesIncluded: req.disciplines,
      citationStyle: req.citationStyle ?? 'apa',
      evidenceGroundingEnabled: Boolean(req.enableEvidenceGrounding),
      bibliography: [],
      themesOrMotifs: req.themesOrMotifs?.trim() || undefined,
      targetPages: requestedTotalPages,
      unlimitedMode: isUnlimited,
      provider: req.provider,
      chapters: [],
      characterCast: initialCast,
      createdAt: now,
      updatedAt: now,
    };

    previousSummary = firstOutline.synopsis || '';
    plannedPagesSoFar = firstBatchPages;
    activeOutline = firstOutline;
    volumeNumber = 1;
    estimatedTotalChapters = Math.max(
      firstOutline.chapters.length,
      isUnlimited
        ? firstOutline.chapters.length
        : Math.ceil((requestedTotalPages / Math.max(1, firstBatchPages)) * firstOutline.chapters.length)
    );

    callbacks.onBookUpdated({ ...book });
    persistCheckpoint('in-progress', 0);
  }

  let currentIdxInOutline = startIdxInOutline;

  try {
    while (true) {
      for (let i = currentIdxInOutline; i < activeOutline.chapters.length; i++) {
        currentIdxInOutline = i;
        if (abortSignal?.aborted) {
          persistCheckpoint('paused', i);
          break;
        }

        const chPlan = activeOutline.chapters[i];
        const currentPages = paginateBookToPages(book).length;
        const globalChapterIdx = book.chapters.length;
        const totalChaptersEstimate = Math.max(
          estimatedTotalChapters,
          globalChapterIdx + activeOutline.chapters.length - i
        );

        callbacks.onProgress({
          phase: 'chapters',
          completedChapters: globalChapterIdx,
          totalChapters: totalChaptersEstimate,
          estimatedPagesGenerated: currentPages,
          targetPages: requestedTotalPages,
          unlimitedMode: isUnlimited,
          statusMessage: isUnlimited
            ? `Unlimited Vol. ${volumeNumber} · Writing Chapter ${globalChapterIdx + 1}: ${chPlan.chapterTitle}`
            : `Writing Chapter ${chPlan.chapterNumber ?? globalChapterIdx + 1}: ${chPlan.chapterTitle}`,
        });

        const res = await generateChapterWithFailover(
          activeOutline,
          i,
          req,
          previousSummary,
          book.characterCast ?? [],
          (statusMessage) =>
            callbacks.onProgress({
              phase: 'chapters',
              completedChapters: globalChapterIdx,
              totalChapters: totalChaptersEstimate,
              estimatedPagesGenerated: currentPages,
              targetPages: requestedTotalPages,
              unlimitedMode: isUnlimited,
              statusMessage,
            }),
          abortSignal
        );

        let normalizedChapter: GeneratedChapter = {
          ...res.chapter,
          chapterNumber: globalChapterIdx + 1,
        };

        if (
          req.enableEvidenceGrounding &&
          req.provider === 'gemini-free' &&
          !abortSignal?.aborted
        ) {
          callbacks.onProgress({
            phase: 'chapters',
            completedChapters: globalChapterIdx,
            totalChapters: totalChaptersEstimate,
            estimatedPagesGenerated: currentPages,
            targetPages: requestedTotalPages,
            unlimitedMode: isUnlimited,
            statusMessage: `Verifying citations & evidence for Chapter ${normalizedChapter.chapterNumber} via Google Search...`,
          });
          try {
            const ep = await groundChapterEvidenceWithSearch(
              book,
              normalizedChapter,
              { quotaMode: req.quotaMode, preferredModel: req.preferredModel },
              abortSignal
            );
            normalizedChapter = { ...normalizedChapter, evidencePack: ep };
          } catch {
            // Keep generated chapter intact if search grounding transiently hits quota
          }
        }

        const chapterTexts = normalizedChapter.sections.flatMap((s) => s.paragraphs);
        const mergedFromAi = buildCharacterProfiles(res.newCharacters, book.characterCast ?? []);
        book.characterCast = extractCharacterCastFromTexts(chapterTexts, mergedFromAi);
        book.chapters = [...book.chapters, normalizedChapter];
        book.bibliography = compileBookBibliography(book);
        book.updatedAt = new Date().toISOString();
        previousSummary = normalizedChapter.continuitySummary || chPlan.summary || previousSummary;

        currentIdxInOutline = i + 1;
        callbacks.onBookUpdated({ ...book });
        persistCheckpoint('in-progress', currentIdxInOutline);
      }

      if (abortSignal?.aborted) {
        persistCheckpoint('paused', currentIdxInOutline);
        break;
      }
      if (!isUnlimited && plannedPagesSoFar >= requestedTotalPages) {
        break;
      }

      volumeNumber += 1;
      const nextBatchPages = isUnlimited
        ? batchPageLimit
        : Math.min(requestedTotalPages - plannedPagesSoFar, batchPageLimit);
      const nextStartChapter = book.chapters.length + 1;

      callbacks.onProgress({
        phase: 'outline',
        completedChapters: book.chapters.length,
        totalChapters: Math.max(estimatedTotalChapters, book.chapters.length + 1),
        estimatedPagesGenerated: paginateBookToPages(book).length,
        targetPages: requestedTotalPages,
        unlimitedMode: isUnlimited,
        statusMessage: isUnlimited
          ? `Planning Unlimited Volume ${volumeNumber} starting at Chapter ${nextStartChapter}...`
          : `Planning next volume arc starting at Chapter ${nextStartChapter}...`,
      });

      const continuation = {
        batchPages: nextBatchPages,
        startChapterNumber: nextStartChapter,
        previousSummary,
        existingChapterTitles: book.chapters.slice(-40).map((c) => c.chapterTitle),
      };

      activeOutline = await generateOutlineWithFailover(
        req,
        continuation,
        (statusMessage) =>
          callbacks.onProgress({
            phase: 'outline',
            completedChapters: book.chapters.length,
            totalChapters: Math.max(estimatedTotalChapters, book.chapters.length + 1),
            estimatedPagesGenerated: paginateBookToPages(book).length,
            targetPages: requestedTotalPages,
            unlimitedMode: isUnlimited,
            statusMessage,
          }),
        abortSignal
      );

      plannedPagesSoFar += nextBatchPages;
      estimatedTotalChapters = book.chapters.length + activeOutline.chapters.length;
      currentIdxInOutline = 0;
      persistCheckpoint('in-progress', 0);
    }
  } catch (err) {
    if (abortSignal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      persistCheckpoint('paused', currentIdxInOutline);
    } else {
      persistCheckpoint(
        'error',
        currentIdxInOutline,
        err instanceof Error ? err.message : 'Generation interrupted.'
      );
    }
    throw err;
  }

  if (!abortSignal?.aborted && !isUnlimited && plannedPagesSoFar >= requestedTotalPages) {
    clearActiveWriteCheckpoint();
    callbacks.onCheckpointChanged?.(null);
  }

  const finalPages = paginateBookToPages(book).length;
  callbacks.onProgress({
    phase: 'complete',
    completedChapters: book.chapters.length,
    totalChapters: book.chapters.length,
    estimatedPagesGenerated: finalPages,
    targetPages: requestedTotalPages,
    unlimitedMode: isUnlimited,
    statusMessage: `Completed ${book.chapters.length} chapters (${finalPages} formatted pages).`,
  });

  return book;
}

export async function extendBookWithMoreChapters(
  existingBook: GeneratedBook,
  additionalPages: number,
  providerConfig: {
    provider: AiGeneratorProvider;
    ollamaUrl?: string;
    ollamaModel?: string;
  },
  callbacks: {
    onProgress: (progress: BookGenerationProgress) => void;
    onBookUpdated: (book: GeneratedBook) => void;
    onCheckpointChanged?: (cp: ActiveBookWriteCheckpoint | null) => void;
  },
  abortSignal?: AbortSignal,
  options?: {
    unlimited?: boolean;
    quotaMode?: GeminiQuotaMode;
    preferredModel?: GeminiTextModelId;
    resumeCheckpoint?: ActiveBookWriteCheckpoint;
  }
): Promise<GeneratedBook> {
  const resumeCp = options?.resumeCheckpoint;
  const isUnlimited = Boolean(options?.unlimited ?? resumeCp?.request.unlimitedMode);
  const extraPages = Math.max(1, Math.round(additionalPages));
  const batchPageLimit = 120;
  const lastChapter = existingBook.chapters[existingBook.chapters.length - 1];
  let previousSummary =
    resumeCp?.previousSummary ||
    lastChapter?.continuitySummary ||
    existingBook.synopsis ||
    existingBook.promptInput;

  const book: GeneratedBook = {
    ...existingBook,
    targetPages: resumeCp ? existingBook.targetPages : existingBook.targetPages + extraPages,
    unlimitedMode: isUnlimited || existingBook.unlimitedMode,
    chapters: [...existingBook.chapters],
    updatedAt: new Date().toISOString(),
  };

  const req: BookGenerationRequest = resumeCp?.request ?? {
    titleOrStory: existingBook.promptInput || existingBook.title,
    language: existingBook.language,
    genre: existingBook.genre,
    narrativePov: existingBook.narrativePov,
    tone: existingBook.tone,
    formatStyle: existingBook.formatStyle,
    literaryRegister: existingBook.literaryRegister,
    literaryDepth: existingBook.literaryDepth,
    personalDevMode: Boolean(
      existingBook.personalDevTrack || existingBook.formatStyle === 'exemplary-treatise'
    ),
    disciplines: existingBook.disciplinesIncluded,
    themesOrMotifs: existingBook.themesOrMotifs,
    targetPages: book.targetPages,
    unlimitedMode: isUnlimited,
    quotaMode: options?.quotaMode ?? 'max-daily',
    preferredModel: options?.preferredModel,
    provider: providerConfig.provider,
    ollamaUrl: providerConfig.ollamaUrl,
    ollamaModel: providerConfig.ollamaModel,
  };

  let remainingPages = resumeCp?.remainingPages ?? extraPages;
  let addedChaptersCount = resumeCp?.addedChaptersCount ?? 0;
  let activeOutline: BookOutline | null = resumeCp?.activeOutline ?? null;
  let startIdxInOutline = resumeCp?.nextChapterIndexInOutline ?? 0;
  let activeBatchPages = Math.min(Math.max(1, remainingPages), batchPageLimit);

  const persistCheckpoint = (
    status: ActiveBookWriteCheckpoint['status'],
    nextIdx: number,
    lastError?: string
  ) => {
    const cp: ActiveBookWriteCheckpoint = {
      version: 1,
      mode: 'extend',
      bookId: book.id,
      bookTitle: book.title,
      request: req,
      activeOutline,
      nextChapterIndexInOutline: nextIdx,
      volumeNumber: 1,
      plannedPagesSoFar: book.targetPages,
      previousSummary,
      estimatedTotalChapters: Math.max(
        book.chapters.length + Math.max(0, (activeOutline?.chapters.length ?? 0) - nextIdx),
        1
      ),
      remainingPages,
      addedChaptersCount,
      status,
      lastError,
      savedAt: new Date().toISOString(),
    };
    saveActiveWriteCheckpoint(cp);
    callbacks.onCheckpointChanged?.(cp);
  };

  let currentIdxInOutline = startIdxInOutline;

  try {
    while (true) {
      if (abortSignal?.aborted) {
        persistCheckpoint('paused', currentIdxInOutline);
        break;
      }

      if (!activeOutline || currentIdxInOutline >= activeOutline.chapters.length) {
        activeBatchPages = isUnlimited
          ? batchPageLimit
          : Math.min(remainingPages, batchPageLimit);
        const startChapterNumber = book.chapters.length + 1;

        callbacks.onProgress({
          phase: 'outline',
          completedChapters: addedChaptersCount,
          totalChapters: Math.max(1, addedChaptersCount + 1),
          estimatedPagesGenerated: paginateBookToPages(book).length,
          targetPages: book.targetPages,
          unlimitedMode: isUnlimited,
          statusMessage: isUnlimited
            ? `Unlimited continuation · Planning chapters starting at Chapter ${startChapterNumber}...`
            : `Planning continuation chapters starting at Chapter ${startChapterNumber}...`,
        });

        const continuation = {
          batchPages: activeBatchPages,
          startChapterNumber,
          previousSummary,
          existingChapterTitles: book.chapters.slice(-40).map((c) => c.chapterTitle),
        };

        activeOutline = await generateOutlineWithFailover(
          req,
          continuation,
          (statusMessage) =>
            callbacks.onProgress({
              phase: 'outline',
              completedChapters: addedChaptersCount,
              totalChapters: Math.max(1, addedChaptersCount + 1),
              estimatedPagesGenerated: paginateBookToPages(book).length,
              targetPages: book.targetPages,
              unlimitedMode: isUnlimited,
              statusMessage,
            }),
          abortSignal
        );
        currentIdxInOutline = 0;
        persistCheckpoint('in-progress', 0);
      }

      const outline = activeOutline;
      const batchTotalTarget =
        addedChaptersCount + Math.max(0, outline.chapters.length - currentIdxInOutline);

      for (let i = currentIdxInOutline; i < outline.chapters.length; i++) {
        currentIdxInOutline = i;
        if (abortSignal?.aborted) {
          persistCheckpoint('paused', i);
          break;
        }
        const chPlan = outline.chapters[i];
        callbacks.onProgress({
          phase: 'chapters',
          completedChapters: addedChaptersCount,
          totalChapters: Math.max(1, batchTotalTarget),
          estimatedPagesGenerated: paginateBookToPages(book).length,
          targetPages: book.targetPages,
          unlimitedMode: isUnlimited,
          statusMessage: isUnlimited
            ? `Unlimited · Writing Chapter ${book.chapters.length + 1}: ${chPlan.chapterTitle}`
            : `Writing Chapter ${book.chapters.length + 1}: ${chPlan.chapterTitle}`,
        });

        const res = await generateChapterWithFailover(
          outline,
          i,
          req,
          previousSummary,
          book.characterCast ?? [],
          (statusMessage) =>
            callbacks.onProgress({
              phase: 'chapters',
              completedChapters: addedChaptersCount,
              totalChapters: Math.max(1, batchTotalTarget),
              estimatedPagesGenerated: paginateBookToPages(book).length,
              targetPages: book.targetPages,
              unlimitedMode: isUnlimited,
              statusMessage,
            }),
          abortSignal
        );

        const normalized: GeneratedChapter = {
          ...res.chapter,
          chapterNumber: book.chapters.length + 1,
        };

        const chapterTexts = normalized.sections.flatMap((s) => s.paragraphs);
        const mergedFromAi = buildCharacterProfiles(res.newCharacters, book.characterCast ?? []);
        book.characterCast = extractCharacterCastFromTexts(chapterTexts, mergedFromAi);
        book.chapters = [...book.chapters, normalized];
        book.bibliography = compileBookBibliography(book);
        book.updatedAt = new Date().toISOString();
        previousSummary = normalized.continuitySummary || chPlan.summary || previousSummary;
        addedChaptersCount += 1;
        currentIdxInOutline = i + 1;

        callbacks.onBookUpdated({ ...book });
        persistCheckpoint('in-progress', currentIdxInOutline);
      }

      if (abortSignal?.aborted) {
        persistCheckpoint('paused', currentIdxInOutline);
        break;
      }
      if (!isUnlimited) {
        remainingPages -= activeBatchPages;
        if (remainingPages <= 0) break;
      }
      activeOutline = null;
      currentIdxInOutline = 0;
    }
  } catch (err) {
    if (abortSignal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      persistCheckpoint('paused', currentIdxInOutline);
    } else {
      persistCheckpoint(
        'error',
        currentIdxInOutline,
        err instanceof Error ? err.message : 'Continuation interrupted.'
      );
    }
    throw err;
  }

  if (!abortSignal?.aborted && !isUnlimited && remainingPages <= 0) {
    clearActiveWriteCheckpoint();
    callbacks.onCheckpointChanged?.(null);
  }

  const finalPages = paginateBookToPages(book).length;
  callbacks.onProgress({
    phase: 'complete',
    completedChapters: addedChaptersCount,
    totalChapters: addedChaptersCount,
    estimatedPagesGenerated: finalPages,
    targetPages: book.targetPages,
    unlimitedMode: isUnlimited,
    statusMessage: `Extended book to ${book.chapters.length} chapters (${finalPages} formatted pages).`,
  });

  return book;
}

export async function translateParagraphsWithAi(
  texts: string[],
  targetLanguage: SupportedLanguage,
  sourceLanguage = 'auto',
  signal?: AbortSignal,
  options?: {
    preferredModel?: GeminiTextModelId;
    quotaMode?: GeminiQuotaMode;
  }
): Promise<string[]> {
  if (texts.length === 0) return [];
  const cleanBatch = texts.map((t) => t.trim());

  try {
    const results: string[] = [];
    const batchSize = 60;
    for (let i = 0; i < cleanBatch.length; i += batchSize) {
      const slice = cleanBatch.slice(i, i + batchSize);
      const data = await fetchGeminiJsonDirect<{
        translations?: string[];
        error?: string;
      }>(
        '/api/ai/translate',
        {
          texts: slice,
          targetLanguage,
          sourceLanguage,
          quotaMode: options?.quotaMode ?? 'max-daily',
          preferredModel: options?.preferredModel,
        },
        {
          signal,
          actionLabel: 'translating text',
        }
      );
      const out = Array.isArray(data.translations) ? data.translations : slice;
      results.push(...slice.map((orig, idx) => String(out[idx] ?? '').trim() || orig));
    }
    return results;
  } catch (gemErr) {
    if (signal?.aborted) throw gemErr;
    const fallbackCfg = await resolveOllamaFallbackConfig(undefined, undefined, signal);
    if (!fallbackCfg) throw gemErr;

    const systemPrompt = `You are a skilled literary translator. ${getOllamaLanguageNote(targetLanguage)} Return strictly valid JSON { "translations": [...] } matching the input array length.`;
    const prompt = `Translate this JSON array (${cleanBatch.length} items) into ${targetLanguage}:\n${JSON.stringify(cleanBatch)}`;
    try {
      const parsed = await callOllamaGenerateJson<{ translations?: string[] }>(
        fallbackCfg.url,
        fallbackCfg.model,
        systemPrompt,
        prompt,
        signal
      );
      const list = Array.isArray(parsed.translations) ? parsed.translations : [];
      return cleanBatch.map((orig, idx) => String(list[idx] ?? '').trim() || orig);
    } catch {
      throw gemErr;
    }
  }
}

export type ChapterTransformMode =
  | 'translate'
  | 'dialogue'
  | 'expand'
  | 'polish'
  | 'auto-edit'
  | 'third-person';

export async function transformChapterWithAi(
  params: {
    chapter: GeneratedChapter;
    mode: ChapterTransformMode;
    targetLanguage: SupportedLanguage;
    bookTitle?: string;
    characterCast?: CharacterVoiceProfile[];
    literaryRegister?: LiteraryRegister;
    enforceThirdPerson?: boolean;
    editNotes?: string;
    preferredModel?: GeminiTextModelId;
    quotaMode?: GeminiQuotaMode;
  },
  signal?: AbortSignal
): Promise<GeneratedChapter> {
  const {
    chapter,
    mode,
    targetLanguage,
    bookTitle = 'Manuscript',
    characterCast = [],
    literaryRegister = 'classical-literary',
    enforceThirdPerson,
    editNotes,
    preferredModel,
    quotaMode = 'max-daily',
  } = params;
  try {
    const data = await fetchGeminiJsonDirect<{
      chapterTitle?: string;
      settingCue?: string;
      epigraph?: ChapterEpigraph;
      sections?: Array<{ heading: string; paragraphs: string[] }>;
      culturalNotes?: CulturalGlossaryNote[];
      continuitySummary?: string;
      error?: string;
    }>(
      '/api/ai/transform-chapter',
      {
        mode,
        targetLanguage,
        bookTitle,
        chapterTitle: chapter.chapterTitle,
        sections: chapter.sections,
        characterCast,
        literaryRegister,
        enforceThirdPerson: Boolean(enforceThirdPerson),
        editNotes: editNotes?.trim() || undefined,
        quotaMode,
        preferredModel,
      },
      {
        signal,
        actionLabel: `transforming chapter ${chapter.chapterNumber}`,
      }
    );

    if (!Array.isArray(data.sections) || data.sections.length === 0) {
      throw new Error('Chapter transformation returned empty sections.');
    }

    return {
      ...chapter,
      chapterTitle: data.chapterTitle?.trim() || chapter.chapterTitle,
      settingCue: data.settingCue?.trim() || chapter.settingCue,
      epigraph: data.epigraph?.quote ? data.epigraph : chapter.epigraph,
      sections: data.sections,
      culturalNotes:
        Array.isArray(data.culturalNotes) && data.culturalNotes.length > 0
          ? data.culturalNotes
          : chapter.culturalNotes,
      continuitySummary: data.continuitySummary || chapter.continuitySummary,
    };
  } catch (gemErr) {
    if (signal?.aborted) throw gemErr;
    const fallbackCfg = await resolveOllamaFallbackConfig(undefined, undefined, signal);
    if (!fallbackCfg) throw gemErr;

    const povInstruction =
      mode === 'third-person' || enforceThirdPerson
        ? ' Strictly convert narration to third person (inni/isheen/isaan or he/she/they); keep first-person pronouns only inside quoted dialogue.'
        : '';
    const notesInstruction = editNotes?.trim()
      ? ` Editorial instructions: ${editNotes.trim()}`
      : '';
    const systemPrompt = `You are a multilingual editor. ${getOllamaLanguageNote(targetLanguage)}${povInstruction}${notesInstruction} Return strictly valid JSON { "chapterTitle": "string", "sections": [{ "heading": "string", "paragraphs": ["..."] }] }.`;
    const prompt = `Task: ${mode} chapter "${chapter.chapterTitle}" (${bookTitle}) into ${targetLanguage}.\nSections JSON:\n${JSON.stringify(chapter.sections)}`;
    try {
      const parsed = await callOllamaGenerateJson<{
        chapterTitle?: string;
        sections?: Array<{ heading?: string; paragraphs?: unknown }>;
      }>(fallbackCfg.url, fallbackCfg.model, systemPrompt, prompt, signal);

      const nextSections = Array.isArray(parsed.sections)
        ? parsed.sections
            .map((s) => ({
              heading: String(s.heading ?? '').trim(),
              paragraphs: Array.isArray(s.paragraphs)
                ? s.paragraphs.map((p) => String(p).trim()).filter(Boolean)
                : [],
            }))
            .filter((s) => s.paragraphs.length > 0)
        : chapter.sections;

      return {
        ...chapter,
        chapterTitle: parsed.chapterTitle?.trim() || chapter.chapterTitle,
        sections: nextSections.length > 0 ? nextSections : chapter.sections,
      };
    } catch {
      throw gemErr;
    }
  }
}

export function countBookWords(book: GeneratedBook): number {
  let words = 0;
  const addText = (s?: string) => {
    if (!s) return;
    words += s.trim().split(/\s+/).filter(Boolean).length;
  };
  for (const ch of book.chapters) {
    for (const sec of ch.sections) {
      for (const p of sec.paragraphs) {
        addText(p);
      }
    }
    if (Array.isArray(ch.disciplineInsights)) {
      for (const ins of ch.disciplineInsights) {
        addText(ins.conceptName);
        addText(ins.explanation);
        addText(ins.practicalApplication);
      }
    }
    if (ch.caseStudy) {
      addText(ch.caseStudy.title);
      addText(ch.caseStudy.scenario);
      addText(ch.caseStudy.interdisciplinaryAnalysis);
    }
    if (ch.actionProtocol) {
      addText(ch.actionProtocol.pillarTitle);
      for (const st of ch.actionProtocol.steps ?? []) addText(st);
      addText(ch.actionProtocol.socraticQuestion);
    }
  }
  return words;
}

function estimateBlockUnits(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const chars = text.trim().length;
  return Math.max(words, Math.ceil(chars / 5.5));
}

export function paginateBookToPages(
  book: GeneratedBook,
  unitsPerPage = 250
): PaginatedBookPage[] {
  const pages: PaginatedBookPage[] = [];

  pages.push({
    pageNumber: 1,
    kind: 'cover',
    blocks: [
      { type: 'title', text: book.title },
      ...(book.subtitle ? [{ type: 'subtitle' as const, text: book.subtitle }] : []),
      ...(book.synopsis ? [{ type: 'paragraph' as const, text: book.synopsis }] : []),
    ],
  });

  if (book.chapters.length > 0) {
    const tocBlocks = book.chapters.map((ch) => ({
      type: 'toc-item' as const,
      text: `${ch.chapterNumber}. ${ch.chapterTitle}`,
      meta: `~${ch.targetPagesForChapter} pp`,
    }));

    const chunkSize = 22;
    for (let i = 0; i < tocBlocks.length; i += chunkSize) {
      pages.push({
        pageNumber: pages.length + 1,
        kind: 'toc',
        blocks: [
          {
            type: 'chapter-heading',
            text: i === 0 ? 'Table of Contents' : 'Table of Contents (cont.)',
          },
          ...tocBlocks.slice(i, i + chunkSize),
        ],
      });
    }
  }

  for (const ch of book.chapters) {
    let currentBlocks: PaginatedBookPage['blocks'] = [
      {
        type: 'chapter-heading',
        text: `Chapter ${ch.chapterNumber}: ${ch.chapterTitle}`,
      },
    ];
    let currentUnits = 26;

    if (ch.settingCue?.trim()) {
      currentBlocks.push({
        type: 'setting-cue',
        text: ch.settingCue.trim(),
        meta: ch.narrativeArcBeat?.trim() || undefined,
      });
      currentUnits += 12;
    }

    if (ch.epigraph?.quote?.trim()) {
      currentBlocks.push({
        type: 'epigraph',
        text: ch.epigraph.quote.trim(),
        meta: ch.epigraph.attribution?.trim() || undefined,
      });
      currentUnits += estimateBlockUnits(ch.epigraph.quote) + 8;
    }

    const flushPage = () => {
      if (currentBlocks.length > 0) {
        pages.push({
          pageNumber: pages.length + 1,
          kind: 'chapter',
          chapterNumber: ch.chapterNumber,
          chapterTitle: ch.chapterTitle,
          blocks: currentBlocks,
        });
      }
      currentBlocks = [];
      currentUnits = 0;
    };

    for (const sec of ch.sections) {
      const secUnits = 16;
      if (currentUnits + secUnits > unitsPerPage && currentBlocks.length > 0) {
        flushPage();
      }
      if (sec.heading) {
        currentBlocks.push({ type: 'section-heading', text: sec.heading });
        currentUnits += secUnits;
      }

      for (const para of sec.paragraphs) {
        const clean = para.trim();
        if (!clean) continue;
        const pUnits = estimateBlockUnits(clean);

        if (currentUnits + pUnits > unitsPerPage && currentBlocks.length > 0) {
          flushPage();
        }
        currentBlocks.push({ type: 'paragraph', text: clean });
        currentUnits += pUnits;
      }
    }

    if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
      if (currentUnits + 20 > unitsPerPage && currentBlocks.length > 0) {
        flushPage();
      }
      currentBlocks.push({
        type: 'section-heading',
        text: '5-Discipline Synthesis Matrix',
      });
      currentUnits += 16;
      for (const ins of ch.disciplineInsights) {
        const insText = `${ins.explanation}${ins.practicalApplication ? ` Practice: ${ins.practicalApplication}` : ''}`;
        const iUnits = estimateBlockUnits(insText) + 10;
        if (currentUnits + iUnits > unitsPerPage && currentBlocks.length > 0) {
          flushPage();
        }
        currentBlocks.push({
          type: 'discipline-insight',
          text: insText,
          meta: `${ins.discipline} · ${ins.conceptName}${ins.keyThinkerOrTheory ? ` (${ins.keyThinkerOrTheory})` : ''}`,
        });
        currentUnits += iUnits;
      }
    }

    if (ch.caseStudy?.scenario) {
      const csText = `${ch.caseStudy.scenario}\nAnalysis: ${ch.caseStudy.interdisciplinaryAnalysis}`;
      const csUnits = estimateBlockUnits(csText) + 14;
      if (currentUnits + csUnits > unitsPerPage && currentBlocks.length > 0) {
        flushPage();
      }
      currentBlocks.push({
        type: 'case-study',
        text: csText,
        meta: `Exemplary Case Study · ${ch.caseStudy.title}`,
      });
      currentUnits += csUnits;
    }

    if (ch.actionProtocol && (ch.actionProtocol.steps?.length > 0 || ch.actionProtocol.socraticQuestion)) {
      const stepsJoined = (ch.actionProtocol.steps ?? [])
        .map((s, idx) => `${idx + 1}. ${s}`)
        .join('\n');
      const apText = `${stepsJoined}${ch.actionProtocol.socraticQuestion ? `\nSocratic Inquiry: ${ch.actionProtocol.socraticQuestion}` : ''}`;
      const apUnits = estimateBlockUnits(apText) + 14;
      if (currentUnits + apUnits > unitsPerPage && currentBlocks.length > 0) {
        flushPage();
      }
      currentBlocks.push({
        type: 'action-protocol',
        text: apText,
        meta: `Mastery Protocol · ${ch.actionProtocol.pillarTitle}`,
      });
      currentUnits += apUnits;
    }

    if (ch.evidencePack) {
      const ep = ch.evidencePack;
      const lines: string[] = [];
      if (ep.claims?.length > 0) {
        lines.push(
          ...ep.claims.map(
            (c) => `[${c.status.toUpperCase()}] ${c.claim} — ${c.evidenceSummary}`
          )
        );
      }
      if (ep.counterArguments?.length > 0) {
        lines.push(`Counter-Arguments: ${ep.counterArguments.join(' | ')}`);
      }
      if (ep.limitations?.length > 0) {
        lines.push(`Limitations: ${ep.limitations.join(' | ')}`);
      }
      if (lines.length > 0) {
        const epText = lines.join('\n');
        const epUnits = estimateBlockUnits(epText) + 12;
        if (currentUnits + epUnits > unitsPerPage && currentBlocks.length > 0) {
          flushPage();
        }
        currentBlocks.push({
          type: 'evidence-pack',
          text: epText,
          meta: ep.searchGrounded
            ? `Evidence Review · Search-Grounded (${ep.sources?.length ?? 0} sources)`
            : `Evidence Review (${ep.sources?.length ?? 0} references)`,
          verified: ep.searchGrounded,
        });
        currentUnits += epUnits;
      }
    }

    if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
      for (const note of ch.culturalNotes) {
        const noteText = `${note.term} — ${note.meaning}`;
        const nUnits = estimateBlockUnits(noteText) + 4;
        if (currentUnits + nUnits > unitsPerPage && currentBlocks.length > 0) {
          flushPage();
        }
        currentBlocks.push({
          type: 'cultural-note',
          text: note.meaning,
          meta: note.term,
        });
        currentUnits += nUnits;
      }
    }

    if (currentBlocks.length > 0) {
      flushPage();
    }
  }

  // Trailing Automated Bibliography & References pages
  const bibliography = compileBookBibliography(book);
  if (bibliography.length > 0) {
    const activeStyle = book.citationStyle ?? 'apa';
    let bibBlocks: PaginatedBookPage['blocks'] = [
      {
        type: 'chapter-heading',
        text: 'References & Automated Bibliography',
      },
      {
        type: 'setting-cue',
        text: `Formatted in ${activeStyle.toUpperCase()} style · ${bibliography.length} total sources (${bibliography.filter((s) => s.verifiedBySearch).length} verified via live web search)`,
      },
    ];
    let bibUnits = 24;
    const flushBib = () => {
      if (bibBlocks.length === 0) return;
      pages.push({
        pageNumber: pages.length + 1,
        kind: 'bibliography',
        chapterTitle: 'References & Bibliography',
        blocks: bibBlocks,
      });
      bibBlocks = [];
      bibUnits = 0;
    };

    bibliography.forEach((src, idx) => {
      const citationText = formatCitation(src, activeStyle, idx + 1);
      const safeUrl = sanitizeSafeHttpUrl(src.url);
      const u = estimateBlockUnits(citationText) + 6;
      if (bibUnits + u > unitsPerPage && bibBlocks.length > 0) {
        flushBib();
      }
      bibBlocks.push({
        type: 'bibliography-entry',
        text: citationText,
        meta: src.citedInChapters?.length
          ? `Cited in Ch. ${src.citedInChapters.join(', ')}`
          : src.sourceType,
        url: safeUrl,
        verified: src.verifiedBySearch,
      });
      bibUnits += u;
    });
    flushBib();
  }

  return pages;
}

export function bookToDocumentProject(
  book: GeneratedBook,
  speechRate = 1.0,
  chapterFilterNumber?: number
): DocumentProject {
  const blocks: Array<{ heading?: string; text: string }> = [];
  const chosenChapters =
    chapterFilterNumber !== undefined
      ? book.chapters.filter((c) => c.chapterNumber === chapterFilterNumber)
      : book.chapters;

  for (const ch of chosenChapters) {
    for (const sec of ch.sections) {
      const heading = sec.heading
        ? `${ch.chapterTitle} — ${sec.heading}`
        : ch.chapterTitle;
      for (const p of sec.paragraphs) {
        if (p.trim()) {
          blocks.push({ heading, text: p.trim() });
        }
      }
    }
    if (Array.isArray(ch.disciplineInsights)) {
      for (const ins of ch.disciplineInsights) {
        blocks.push({
          heading: `${ch.chapterTitle} — ${ins.discipline}: ${ins.conceptName}`,
          text: `${ins.explanation} Practical application: ${ins.practicalApplication}`,
        });
      }
    }
    if (ch.caseStudy?.scenario) {
      blocks.push({
        heading: `${ch.chapterTitle} — Case Study: ${ch.caseStudy.title}`,
        text: `${ch.caseStudy.scenario} ${ch.caseStudy.interdisciplinaryAnalysis}`,
      });
    }
    if (ch.actionProtocol) {
      const stepsTxt = (ch.actionProtocol.steps ?? []).join('. ');
      blocks.push({
        heading: `${ch.chapterTitle} — ${ch.actionProtocol.pillarTitle}`,
        text: `${stepsTxt}${ch.actionProtocol.socraticQuestion ? ` Socratic question: ${ch.actionProtocol.socraticQuestion}` : ''}`,
      });
    }
  }

  const override = book.language === 'trilingual' ? 'auto' : book.language;
  const segments = buildSegmentsFromParagraphs(blocks, override, speechRate);
  const primaryLanguage: SupportedLanguage =
    book.language === 'trilingual' ? 'om' : book.language;
  const characterCast = extractCharacterCastFromTexts(
    blocks.map((b) => b.text),
    book.characterCast ?? []
  );

  const titleSuffix =
    chapterFilterNumber !== undefined ? ` (Chapter ${chapterFilterNumber})` : '';

  return {
    id: `doc_book_${Date.now().toString(36)}`,
    title: `${book.title}${titleSuffix}`,
    sourceFileName: `${book.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'generated-book'}.docx`,
    sourceFileSize: new Blob([JSON.stringify(book)]).size,
    sourceFormat: 'ai-book',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    primaryLanguage,
    segments,
    characterCast,
  };
}

const CHAPTER_HEADING_RE =
  /^(?:chapter|boqonnaa|part|kutaa|act|ምዕራፍ|ክፍል)\s+(?:\d+|[IVXLCDM]+)\b/i;

export function projectToGeneratedBook(
  project: DocumentProject,
  opts?: {
    genre?: string;
    narrativePov?: string;
    personalDevMode?: boolean;
  }
): GeneratedBook {
  const isPersonalDev = Boolean(opts?.personalDevMode);
  const genre =
    opts?.genre ||
    (isPersonalDev ? 'Personal Development & Interdisciplinary Mastery' : 'Literary Fiction');
  const narrativePov = isPersonalDev
    ? opts?.narrativePov || 'Expository / Instructional'
    : opts?.narrativePov && /^third\s*person/i.test(opts.narrativePov)
      ? opts.narrativePov
      : 'Third Person Limited';

  const chapters: GeneratedChapter[] = [];
  let currentTitle = '';
  let currentHeading = '';
  let currentParagraphs: string[] = [];

  const flushChapter = () => {
    const cleanParagraphs = currentParagraphs.map((p) => p.trim()).filter(Boolean);
    if (cleanParagraphs.length === 0) return;
    const chNum = chapters.length + 1;
    chapters.push({
      chapterNumber: chNum,
      chapterTitle: currentTitle || `Boqonnaa ${chNum}`,
      targetPagesForChapter: Math.max(1, Math.round(cleanParagraphs.length / 3)),
      continuitySummary: cleanParagraphs[0].slice(0, 240),
      sections: [
        {
          heading: currentHeading || (currentTitle ? currentTitle : `Section ${chNum}`),
          paragraphs: cleanParagraphs,
        },
      ],
    });
    currentParagraphs = [];
  };

  for (const seg of project.segments) {
    const heading = (seg.heading || '').trim();
    const text = (seg.text || '').trim();
    if (!text) continue;

    const looksLikeNewChapter =
      (heading && heading !== currentHeading && CHAPTER_HEADING_RE.test(heading)) ||
      (heading && heading !== currentHeading && currentParagraphs.length >= 6) ||
      (!heading && currentParagraphs.length >= 8);

    if (looksLikeNewChapter && currentParagraphs.length > 0) {
      flushChapter();
    }
    if (heading && heading !== currentHeading) {
      currentHeading = heading;
      if (!currentTitle || CHAPTER_HEADING_RE.test(heading) || currentParagraphs.length === 0) {
        currentTitle = heading;
      }
    }
    if (CHAPTER_HEADING_RE.test(text) && text.length <= 120 && currentParagraphs.length > 0) {
      flushChapter();
      currentTitle = text;
      currentHeading = text;
      continue;
    }
    currentParagraphs.push(text);
  }
  flushChapter();

  if (chapters.length === 0) {
    chapters.push({
      chapterNumber: 1,
      chapterTitle: project.title || 'Chapter 1',
      targetPagesForChapter: 1,
      continuitySummary: 'Imported manuscript opening.',
      sections: [
        {
          heading: project.title || 'Opening',
          paragraphs: [''],
        },
      ],
    });
  }

  const now = new Date().toISOString();
  const safeId = `book_upload_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cast = extractCharacterCastFromTexts(
    chapters.flatMap((c) => c.sections.flatMap((s) => s.paragraphs)),
    project.characterCast ?? []
  );

  return {
    id: safeId,
    promptInput: `Imported manuscript: ${project.sourceFileName || project.title}`,
    title: project.title || 'Uploaded Manuscript',
    subtitle: `Imported from ${project.sourceFileName || 'document'}`,
    synopsis:
      chapters[0]?.sections[0]?.paragraphs[0]?.slice(0, 280) ||
      `Imported manuscript from ${project.sourceFileName || 'document'}.`,
    language: project.primaryLanguage || 'om',
    genre,
    narrativePov,
    literaryRegister: 'classical-literary',
    literaryDepth: 'sophisticated',
    personalDevTrack: isPersonalDev,
    targetPages: Math.max(1, Math.ceil(chapters.length * 2.5)),
    provider: 'gemini-free',
    chapters,
    characterCast: cast,
    createdAt: now,
    updatedAt: now,
  };
}

export async function autoEditBookWithAi(
  book: GeneratedBook,
  opts: {
    mode: ChapterTransformMode;
    targetLanguage: SupportedLanguage;
    enforceThirdPerson?: boolean;
    editNotes?: string;
    preferredModel?: GeminiTextModelId;
    quotaMode?: GeminiQuotaMode;
    onProgress?: (info: {
      completed: number;
      total: number;
      chapterTitle: string;
      updatedBook: GeneratedBook;
    }) => void;
  },
  signal?: AbortSignal
): Promise<GeneratedBook> {
  const {
    mode,
    targetLanguage,
    enforceThirdPerson,
    editNotes,
    preferredModel,
    quotaMode = 'max-daily',
    onProgress,
  } = opts;

  const shouldEnforceThird =
    !book.personalDevTrack &&
    (mode === 'third-person' ||
      Boolean(enforceThirdPerson) ||
      /^third\s*person/i.test(String(book.narrativePov || '')));

  let workingBook: GeneratedBook = {
    ...book,
    chapters: book.chapters.map((c) => ({ ...c })),
  };

  const total = workingBook.chapters.length;
  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      throw new DOMException('Auto-edit aborted', 'AbortError');
    }
    const ch = workingBook.chapters[i];
    const transformed = await transformChapterWithAi(
      {
        chapter: ch,
        mode,
        targetLanguage,
        bookTitle: workingBook.title,
        characterCast: workingBook.characterCast ?? [],
        literaryRegister: workingBook.literaryRegister ?? 'classical-literary',
        enforceThirdPerson: shouldEnforceThird,
        editNotes,
        preferredModel,
        quotaMode,
      },
      signal
    );

    const nextChapters = workingBook.chapters.map((c, idx) =>
      idx === i ? transformed : c
    );
    const nextCast = extractCharacterCastFromTexts(
      nextChapters.flatMap((c) => c.sections.flatMap((s) => s.paragraphs)),
      workingBook.characterCast ?? []
    );

    workingBook = {
      ...workingBook,
      narrativePov: shouldEnforceThird ? 'Third Person Limited' : workingBook.narrativePov,
      chapters: nextChapters,
      characterCast: nextCast,
      updatedAt: new Date().toISOString(),
    };

    onProgress?.({
      completed: i + 1,
      total,
      chapterTitle: transformed.chapterTitle,
      updatedBook: workingBook,
    });
  }

  return workingBook;
}

