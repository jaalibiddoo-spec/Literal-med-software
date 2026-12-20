import type {
  CharacterVoiceProfile,
  ExportSettings,
  GeminiVoiceName,
  SegmentItem,
  SupportedLanguage,
  VoiceAvailability,
} from '../types/studio';
import {
  extractCharacterCastFromTexts,
  formatCharacterBadge,
  pickOsVoiceForTurn,
  splitSegmentIntoVoiceTurns,
  type VoiceTurn,
} from './characterVoiceEngine';
import { LANGUAGE_LABELS } from './languageEngine';
import {
  applyPronunciationLexicon,
  getLexiconFingerprint,
} from './lexiconEngine';
import { buildReaderSpeechStyle } from './oromoReaderProfile';
import { Mp3Encoder } from '@breezystack/lamejs';
import {
  buildSegmentCacheKey,
  getCachedSegmentAudio,
  putCachedSegmentAudio,
} from './segmentAudioCache';

export const OROMO_OS_BUILTIN_NEURAL = 'builtin-om-neural-os';
export const OROMO_OS_BUILTIN_FORMANT = 'builtin-om-formant-os';

/** Maximum supported long-form audio/video runtime: 6 hours 59 minutes 00 seconds (25,140s) */
export const MAX_LONG_FORM_DURATION_SEC = 6 * 3600 + 59 * 60;

export function formatAudioClock(seconds: number, forceHours = false): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0 || forceHours) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface SegmentTiming {
  segmentId: string;
  startSec: number;
  endSec: number;
  wordTimings: WordTiming[];
}

export interface LongFormAudioSlice {
  startSec: number;
  durationSec: number;
  sampleRate: number;
  pcmInt16Blob: Blob;
}

export interface RenderedAudioResult {
  audioBuffer: AudioBuffer;
  wavBlob: Blob;
  durationSec: number;
  segmentTimings: SegmentTiming[];
  isLongForm?: boolean;
  sampleRate?: number;
  pcmSlices?: LongFormAudioSlice[];
}

const VOWEL_FORMANTS: Record<string, { f1: number; f2: number }> = {
  a: { f1: 730, f2: 1090 },
  e: { f1: 530, f2: 1840 },
  i: { f1: 280, f2: 2250 },
  o: { f1: 570, f2: 840 },
  u: { f1: 310, f2: 870 },
};

export function activatePhoneSpeakerSession(title = 'Qubee & Fidel Studio'): void {
  if (typeof navigator === 'undefined') return;
  try {
    const navWithSession = navigator as Navigator & {
      audioSession?: { type: string };
    };
    if (navWithSession.audioSession) {
      navWithSession.audioSession.type = 'playback';
    }
  } catch {
    // ignore unsupported audioSession API
  }
  try {
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: 'Qubee & Fidel Studio',
      });
    }
  } catch {
    // ignore mediaSession metadata error
  }
}

export interface MediaSessionControlCallbacks {
  onPlay?: () => void;
  onPause?: () => void;
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
}

export function setMediaSessionHandlers(
  title: string,
  subtitle: string,
  playbackState: 'playing' | 'paused' | 'none',
  callbacks?: MediaSessionControlCallbacks
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: subtitle || 'Qubee & Fidel Studio',
        album: 'Qubee & Fidel Studio',
      });
    }
    navigator.mediaSession.playbackState = playbackState;
    if (callbacks) {
      navigator.mediaSession.setActionHandler('play', callbacks.onPlay ?? null);
      navigator.mediaSession.setActionHandler('pause', callbacks.onPause ?? null);
      navigator.mediaSession.setActionHandler(
        'previoustrack',
        callbacks.onPreviousTrack ?? null
      );
      navigator.mediaSession.setActionHandler(
        'nexttrack',
        callbacks.onNextTrack ?? null
      );
    }
  } catch {
    // ignore unsupported mediaSession actions
  }
}

export async function playMediaElementOnSpeaker(
  el: HTMLMediaElement,
  title?: string
): Promise<void> {
  activatePhoneSpeakerSession(title);
  el.muted = false;
  el.volume = 1.0;
  await el.play();
}

export function getVoiceKey(v: SpeechSynthesisVoice): string {
  return `${v.voiceURI}::${v.name}::${v.lang}`;
}

export function getAvailableVoices(): VoiceAvailability {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { om: [], am: [], ti: [], sid: [], wal: [], aa: [], en: [], all: [] };
  }
  const raw = window.speechSynthesis.getVoices();
  const seen = new Set<string>();
  const all: SpeechSynthesisVoice[] = [];
  for (const voice of raw) {
    const k = getVoiceKey(voice);
    if (!seen.has(k)) {
      seen.add(k);
      all.push(voice);
    }
  }
  const om = all.filter((v) => v.lang.toLowerCase().startsWith('om'));
  const am = all.filter((v) => v.lang.toLowerCase().startsWith('am'));
  const ti = all.filter((v) => v.lang.toLowerCase().startsWith('ti'));
  const sid = all.filter((v) => v.lang.toLowerCase().startsWith('sid'));
  const wal = all.filter((v) => v.lang.toLowerCase().startsWith('wal'));
  const aa = all.filter((v) => v.lang.toLowerCase().startsWith('aa'));
  const en = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  return { om, am, ti, sid, wal, aa, en, all };
}

export function isVowelPureLatinVoice(voice: SpeechSynthesisVoice | null): boolean {
  if (!voice?.lang) return false;
  return /^(sw|id|ms|es|it|pt|fi|hr|pl|ro|tr|eu)\b/i.test(voice.lang.trim());
}

function transliterateOromoWordForTts(
  word: string,
  mode: 'english' | 'vowel-pure'
): string {
  const lower = word.toLowerCase();
  let out = '';
  let i = 0;

  while (i < lower.length) {
    const ch = lower[i];
    const next = lower[i + 1] ?? '';

    if (ch === "'" || ch === '’') {
      out += '-';
      i += 1;
      continue;
    }

    // Qubee digraphs
    if (ch === 'c' && next === 'h') {
      out += 'ch';
      i += 2;
      continue;
    }
    if (ch === 's' && next === 'h') {
      out += 'sh';
      i += 2;
      continue;
    }
    if (ch === 'n' && next === 'y') {
      out += 'ny';
      i += 2;
      continue;
    }
    if (ch === 'd' && next === 'h') {
      out += 'd';
      i += 2;
      continue;
    }
    if (ch === 'p' && next === 'h') {
      out += 'p';
      i += 2;
      continue;
    }

    // Qubee single consonants needing phonetic adjustment
    if (ch === 'c') {
      out += 'ch';
      i += 1;
      continue;
    }
    if (ch === 'q') {
      out += 'k';
      i += 1;
      continue;
    }
    if (ch === 'x') {
      out += 't';
      i += 1;
      continue;
    }

    if (mode === 'vowel-pure') {
      // Vowel-pure OS voices (Swahili/Indonesian/Spanish/Italian) read single & doubled Qubee vowels cleanly
      out += ch;
      i += 1;
      continue;
    }

    // English OS voice phonetic vowel preservation (prevents silent final -e and English diphthongs)
    if (ch === 'a' && next === 'a') {
      out += 'ah';
      i += 2;
      continue;
    }
    if (ch === 'e' && next === 'e') {
      out += 'eh';
      i += 2;
      continue;
    }
    if (ch === 'i' && next === 'i') {
      out += 'ee';
      i += 2;
      continue;
    }
    if (ch === 'o' && next === 'o') {
      out += 'oh';
      i += 2;
      continue;
    }
    if (ch === 'u' && next === 'u') {
      out += 'oo';
      i += 2;
      continue;
    }

    if (ch === 'a') {
      out += 'ah';
      i += 1;
      continue;
    }
    if (ch === 'e') {
      out += 'eh';
      i += 1;
      continue;
    }
    if (ch === 'i') {
      const isLast = i === lower.length - 1;
      const prev = i > 0 ? lower[i - 1] : '';
      const isConsonantAfter = next !== '' && !'aeiou'.includes(next);
      const isEndAfterSingleCons =
        isConsonantAfter && i + 2 >= lower.length;
      out += isLast || !isEndAfterSingleCons ? (prev ? 'ee' : 'ee') : 'ih';
      i += 1;
      continue;
    }
    if (ch === 'o') {
      out += 'oh';
      i += 1;
      continue;
    }
    if (ch === 'u') {
      out += 'oo';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

export function normalizeOromoForTts(
  text: string,
  mode: 'english' | 'vowel-pure' = 'english'
): string {
  return text.replace(/[A-Za-z'’]+/g, (token) => {
    if (!/[A-Za-z]/.test(token)) return token;
    return transliterateOromoWordForTts(token, mode);
  });
}

export function pickPreferredVowelPureVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const priorityPrefixes = ['sw', 'id', 'it', 'es', 'pt', 'fi'];
  for (const prefix of priorityPrefixes) {
    const found = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (found) return found;
  }
  return null;
}

export function pickVoiceForLanguage(
  lang: SupportedLanguage,
  voices: VoiceAvailability,
  preferredVoiceUri?: string
): { voice: SpeechSynthesisVoice | null; usePhoneticFallback: boolean } {
  if (
    preferredVoiceUri &&
    preferredVoiceUri !== OROMO_OS_BUILTIN_NEURAL &&
    preferredVoiceUri !== OROMO_OS_BUILTIN_FORMANT
  ) {
    const match = voices.all.find(
      (v) => getVoiceKey(v) === preferredVoiceUri || v.voiceURI === preferredVoiceUri
    );
    if (match) {
      const matchLang = match.lang.toLowerCase();
      const isNative =
        (lang === 'am' && matchLang.startsWith('am')) ||
        (lang === 'ti' && matchLang.startsWith('ti')) ||
        (lang === 'om' && matchLang.startsWith('om')) ||
        (lang === 'sid' && matchLang.startsWith('sid')) ||
        (lang === 'wal' && matchLang.startsWith('wal')) ||
        (lang === 'aa' && matchLang.startsWith('aa')) ||
        (lang === 'en' && matchLang.startsWith('en'));
      return { voice: match, usePhoneticFallback: !isNative && lang !== 'en' };
    }
  }

  const bucket = voices[lang] ?? [];
  if (bucket.length > 0) {
    return { voice: bucket[0], usePhoneticFallback: false };
  }
  if (lang === 'ti' && voices.am.length > 0) {
    return { voice: voices.am[0], usePhoneticFallback: false };
  }
  if (lang === 'om' || lang === 'sid' || lang === 'wal' || lang === 'aa') {
    const vowelPure = pickPreferredVowelPureVoice(voices.all);
    if (vowelPure) {
      return { voice: vowelPure, usePhoneticFallback: true };
    }
  }
  return {
    voice: voices.en[0] ?? voices.all[0] ?? null,
    usePhoneticFallback: lang !== 'en',
  };
}

export function speakSegmentsWithBrowserTts(
  segments: SegmentItem[],
  settings: ExportSettings,
  preferredVoiceUri: Record<SupportedLanguage, string>,
  callbacks: {
    onSegmentStart?: (index: number, segment: SegmentItem) => void;
    onTurnStart?: (segmentIndex: number, turn: VoiceTurn) => void;
    onWordBoundary?: (segmentIndex: number, charIndex: number) => void;
    onComplete?: () => void;
    onError?: (message: string) => void;
  },
  characterCast?: CharacterVoiceProfile[]
): () => void {
  const hasWebSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const omPref = preferredVoiceUri.om;
  const usesBuiltinAudioVoice =
    omPref === OROMO_OS_BUILTIN_NEURAL || omPref === OROMO_OS_BUILTIN_FORMANT;

  if (typeof window === 'undefined' || (!hasWebSpeech && !usesBuiltinAudioVoice && segments.every((s) => s.language !== 'om'))) {
    callbacks.onError?.('Web Speech Synthesis is not available in this browser.');
    return () => {};
  }

  let cancelled = false;
  activatePhoneSpeakerSession('Live Narration');
  const synth = hasWebSpeech ? window.speechSynthesis : null;
  const wasActive = Boolean(synth && (synth.speaking || synth.pending));
  if (synth && wasActive) {
    synth.cancel();
  }

  let keepAliveTimer: number | null = null;
  let activeAudio: HTMLAudioElement | null = null;
  let activeAudioUrl: string | null = null;
  let activeAbort: AbortController | null = null;

  const cleanupActiveBuiltinAudio = () => {
    activeAbort?.abort();
    activeAbort = null;
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.src = '';
      activeAudio = null;
    }
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl);
      activeAudioUrl = null;
    }
  };

  const clearKeepAlive = () => {
    if (keepAliveTimer !== null) {
      window.clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  const voices = getAvailableVoices();
  const useCast = settings.enableCharacterVoices !== false;
  const resolvedCast = useCast
    ? extractCharacterCastFromTexts(
        segments.map((s) => s.text),
        characterCast ?? [],
        settings.geminiVoiceName
      )
    : [];

  interface QueuedUtterance {
    segmentIndex: number;
    segment: SegmentItem;
    turn: VoiceTurn;
    isFirstInSegment: boolean;
    isLastInSegment: boolean;
  }

  const forceOromoNative = settings.audioMode === 'afaan-oromoo-native';
  const queue: QueuedUtterance[] = [];
  segments.forEach((seg, segIdx) => {
    if (!seg.text.trim()) return;
    const effectiveSeg: SegmentItem = forceOromoNative ? { ...seg, language: 'om' } : seg;
    if (!useCast) {
      queue.push({
        segmentIndex: segIdx,
        segment: effectiveSeg,
        isFirstInSegment: true,
        isLastInSegment: true,
        turn: {
          id: `${seg.id}_t0`,
          speakerName: 'Narrator',
          isNarrator: true,
          gender: 'neutral',
          ageGroup: 'adult',
          voiceName: settings.geminiVoiceName,
          voiceStyle: settings.geminiNarrationStyle,
          pitchHz: 148,
          formantScale: 1.0,
          browserPitch: 1.0,
          browserRate: 1.0,
          text: seg.text,
          language: effectiveSeg.language,
        },
      });
      return;
    }
    const turns = splitSegmentIntoVoiceTurns(effectiveSeg, resolvedCast, settings.geminiVoiceName, {
      oromoTonePreset: settings.oromoTonePreset,
      customNarratorStyle: settings.geminiNarrationStyle,
    });
    turns.forEach((turn, tIdx) => {
      queue.push({
        segmentIndex: segIdx,
        segment: effectiveSeg,
        turn,
        isFirstInSegment: tIdx === 0,
        isLastInSegment: tIdx === turns.length - 1,
      });
    });
  });

  let currentIdx = 0;

  const advanceQueue = (isLastInSegment: boolean) => {
    if (cancelled) return;
    currentIdx++;
    const pauseMs = isLastInSegment
      ? Math.max(140, settings.pauseBetweenSegmentsMs)
      : 120;
    window.setTimeout(speakNext, pauseMs);
  };

  const playBlobForQueueItem = async (
    blob: Blob,
    title: string,
    rate: number,
    isLastInSegment: boolean
  ) => {
    if (cancelled) return;
    cleanupActiveBuiltinAudio();
    const url = URL.createObjectURL(blob);
    activeAudioUrl = url;
    const el = new Audio(url);
    activeAudio = el;
    el.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    el.onended = () => {
      cleanupActiveBuiltinAudio();
      advanceQueue(isLastInSegment);
    };
    el.onerror = () => {
      cleanupActiveBuiltinAudio();
      callbacks.onError?.('Could not play built-in Afaan Oromoo OS Voice clip.');
    };
    await playMediaElementOnSpeaker(el, title);
  };

  const speakWithOsUtterance = (
    item: QueuedUtterance,
    voice: SpeechSynthesisVoice | null,
    usePhoneticFallback: boolean
  ) => {
    const { segmentIndex, segment: seg, turn, isLastInSegment } = item;
    if (!synth) {
      clearKeepAlive();
      callbacks.onError?.('Web Speech Synthesis is not available on this device.');
      return;
    }

    const lexedText = applyPronunciationLexicon(turn.text, seg.language);
    let spokenText = lexedText;
    if (usePhoneticFallback) {
      const phoneticMode = isVowelPureLatinVoice(voice) ? 'vowel-pure' : 'english';
      spokenText =
        seg.language === 'am' || seg.language === 'ti'
          ? seg.phoneticText
          : seg.language === 'om' || seg.language === 'sid' || seg.language === 'wal' || seg.language === 'aa'
            ? normalizeOromoForTts(lexedText, phoneticMode)
            : lexedText;
    }

    const utterance = new SpeechSynthesisUtterance(spokenText);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang =
        seg.language === 'am'
          ? 'am-ET'
          : seg.language === 'ti'
            ? 'ti-ET'
            : seg.language === 'en'
              ? 'en-US'
              : `${seg.language}-ET`;
    }
    utterance.volume = 1.0;
    utterance.rate = Math.max(0.25, Math.min(4.0, settings.speechRate * turn.browserRate));
    utterance.pitch = Math.max(0.5, Math.min(2.0, settings.speechPitch * turn.browserPitch));

    utterance.onboundary = (event) => {
      if (!cancelled && typeof event.charIndex === 'number') {
        callbacks.onWordBoundary?.(segmentIndex, event.charIndex);
      }
    };

    utterance.onend = () => {
      advanceQueue(isLastInSegment);
    };

    utterance.onerror = (event) => {
      if (cancelled) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      clearKeepAlive();
      callbacks.onError?.(`Browser speech error (${LANGUAGE_LABELS[seg.language]}): ${event.error}`);
    };

    synth.speak(utterance);
  };

  const speakNext = () => {
    if (cancelled) return;
    if (currentIdx >= queue.length) {
      clearKeepAlive();
      cleanupActiveBuiltinAudio();
      callbacks.onComplete?.();
      return;
    }

    const item = queue[currentIdx];
    const { segmentIndex, segment: seg, turn, isFirstInSegment, isLastInSegment } = item;
    if (isFirstInSegment) {
      callbacks.onSegmentStart?.(segmentIndex, seg);
    }
    callbacks.onTurnStart?.(segmentIndex, turn);

    const pref = preferredVoiceUri[seg.language];
    const { voice, usePhoneticFallback } = useCast
      ? pickOsVoiceForTurn(turn, voices.all, seg.language, pref)
      : pickVoiceForLanguage(seg.language, voices, pref);

    const wantsBuiltinNeural = seg.language === 'om' && pref === OROMO_OS_BUILTIN_NEURAL;
    const wantsBuiltinFormant =
      seg.language === 'om' &&
      (pref === OROMO_OS_BUILTIN_FORMANT || (!voice && (!hasWebSpeech || voices.all.length === 0)));

    if (wantsBuiltinNeural) {
      const controller = new AbortController();
      activeAbort = controller;
      const lexed = applyPronunciationLexicon(turn.text, 'om', undefined, {
        forNeuralTts: true,
      });
      const isLowData =
        settings.dataUsageMode === 'low' ||
        (Boolean(settings.lowDataMode) && settings.dataUsageMode !== 'unlimited');
      const style = buildReaderSpeechStyle('om', settings.oromoTonePreset);
      void synthesizeGeminiTtsClip(
        lexed,
        turn.voiceName || settings.geminiVoiceName,
        style,
        controller.signal,
        undefined,
        true,
        isLowData,
        2,
        'om'
      )
        .then((blob) =>
          playBlobForQueueItem(
            blob,
            'Afaan Oromoo Native OS Voice',
            settings.speechRate * turn.browserRate,
            isLastInSegment
          )
        )
        .catch(() => {
          if (cancelled) return;
          // Graceful fallback to OS phonetic or built-in offline Qubee formant when offline
          if (hasWebSpeech && voice) {
            speakWithOsUtterance(item, voice, true);
          } else {
            const turnSeg: SegmentItem = {
              ...seg,
              id: turn.id,
              text: turn.text,
              phoneticText: applyPronunciationLexicon(turn.text, 'om'),
              language: 'om',
            };
            void renderOfflineFormantAudio([turnSeg], settings)
              .then((res) =>
                playBlobForQueueItem(
                  res.wavBlob,
                  'Afaan Oromoo Offline OS Voice',
                  settings.speechRate * turn.browserRate,
                  isLastInSegment
                )
              )
              .catch(() => {
                clearKeepAlive();
                callbacks.onError?.('Unable to play Afaan Oromoo OS Voice.');
              });
          }
        });
      return;
    }

    if (wantsBuiltinFormant) {
      const turnSeg: SegmentItem = {
        ...seg,
        id: turn.id,
        text: turn.text,
        phoneticText: applyPronunciationLexicon(turn.text, 'om'),
        language: 'om',
      };
      void renderOfflineFormantAudio([turnSeg], settings)
        .then((res) =>
          playBlobForQueueItem(
            res.wavBlob,
            'Afaan Oromoo Offline OS Voice',
            1.0,
            isLastInSegment
          )
        )
        .catch(() => {
          if (cancelled) return;
          if (hasWebSpeech && voice) {
            speakWithOsUtterance(item, voice, true);
          } else {
            clearKeepAlive();
            callbacks.onError?.('Unable to synthesize offline Afaan Oromoo OS Voice.');
          }
        });
      return;
    }

    speakWithOsUtterance(item, voice, usePhoneticFallback);
  };

  // Delay slightly if cancel() was issued so mobile/Chrome WebViews do not cancel the new utterance
  const startTimer = window.setTimeout(() => {
    if (cancelled) return;
    if (synth) {
      keepAliveTimer = window.setInterval(() => {
        if (synth.paused) {
          synth.resume();
        }
      }, 8000);
    }
    speakNext();
  }, wasActive ? 60 : 0);

  return () => {
    cancelled = true;
    window.clearTimeout(startTimer);
    clearKeepAlive();
    cleanupActiveBuiltinAudio();
    synth?.cancel();
  };
}

function createPlaceholderAudioBuffer(sampleRate = 24000): AudioBuffer {
  return new AudioBuffer({
    numberOfChannels: 1,
    length: 1,
    sampleRate: Math.max(8000, sampleRate),
  });
}

function float32ToInt16PcmBytes(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return new Uint8Array(out.buffer);
}

function int16BytesToFloat32(bytes: ArrayBuffer): Float32Array {
  const alignedLen = Math.floor(bytes.byteLength / 2) * 2;
  const view = new Int16Array(bytes, 0, alignedLen / 2);
  const out = new Float32Array(view.length);
  for (let i = 0; i < view.length; i++) {
    const s = view[i];
    out[i] = s < 0 ? s / 0x8000 : s / 0x7fff;
  }
  return out;
}

function createRiffWavHeader(
  sampleRate: number,
  dataLength: number,
  junkPayloadLen = 0
): Uint8Array<ArrayBuffer> {
  const safeJunk = junkPayloadLen > 0 ? Math.floor(junkPayloadLen / 2) * 2 : 0;
  const headerLen = 44 + (safeJunk > 0 ? 8 + safeJunk : 0);
  const buf = new ArrayBuffer(headerLen);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };
  const totalBytes = Math.min(0xffffffff, headerLen + dataLength);
  writeStr(0, 'RIFF');
  view.setUint32(4, Math.max(36, totalBytes - 8), true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  let pos = 36;
  if (safeJunk > 0) {
    writeStr(pos, 'JUNK');
    view.setUint32(pos + 4, safeJunk, true);
    pos += 8 + safeJunk;
  }
  writeStr(pos, 'data');
  view.setUint32(pos + 4, Math.min(0xffffffff, dataLength), true);
  return new Uint8Array(buf);
}

export function buildWavBlobFromPcmSlices(
  slices: LongFormAudioSlice[],
  sampleRate: number,
  junkPayloadLen = 0
): Blob {
  const dataLength = slices.reduce((sum, s) => sum + s.pcmInt16Blob.size, 0);
  const parts: BlobPart[] = [];
  if (junkPayloadLen > 0 && junkPayloadLen <= 8 * 1024 * 1024) {
    parts.push(createRiffWavHeader(sampleRate, dataLength, junkPayloadLen));
  } else if (junkPayloadLen > 8 * 1024 * 1024) {
    const safeJunk = Math.floor(junkPayloadLen / 2) * 2;
    const prefix = new ArrayBuffer(44);
    const view = new DataView(prefix);
    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    const totalBytes = Math.min(0xffffffff, 44 + safeJunk + dataLength);
    writeStr(0, 'RIFF');
    view.setUint32(4, Math.max(36, totalBytes - 8), true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'JUNK');
    view.setUint32(40, safeJunk, true);
    parts.push(new Uint8Array(prefix));
    const zeroBlock = new Uint8Array(Math.min(safeJunk, 4 * 1024 * 1024));
    let rem = safeJunk;
    while (rem > 0) {
      const take = Math.min(rem, zeroBlock.length);
      parts.push(take === zeroBlock.length ? zeroBlock : zeroBlock.subarray(0, take));
      rem -= take;
    }
    const dataHdr = new ArrayBuffer(8);
    const dView = new DataView(dataHdr);
    dView.setUint8(0, 0x64);
    dView.setUint8(1, 0x61);
    dView.setUint8(2, 0x74);
    dView.setUint8(3, 0x61);
    dView.setUint32(4, Math.min(0xffffffff, dataLength), true);
    parts.push(new Uint8Array(dataHdr));
  } else {
    parts.push(createRiffWavHeader(sampleRate, dataLength, 0));
  }
  for (const slice of slices) {
    parts.push(slice.pcmInt16Blob);
  }
  return new Blob(parts, { type: 'audio/wav' });
}

export async function resampleFloat32Slice(
  samples: Float32Array,
  sourceRate: number,
  targetRate: number
): Promise<Float32Array> {
  if (sourceRate === targetRate || samples.length === 0) {
    return samples;
  }
  const durationSec = samples.length / sourceRate;
  const targetLen = Math.max(1, Math.ceil(durationSec * targetRate));
  // Safely isolate small/medium slices with OfflineAudioContext (<= 180s at a time)
  if (targetLen <= targetRate * 180) {
    const srcBuf = new AudioBuffer({
      numberOfChannels: 1,
      length: samples.length,
      sampleRate: sourceRate,
    });
    srcBuf.getChannelData(0).set(samples);
    const offline = new OfflineAudioContext(1, targetLen, targetRate);
    const src = offline.createBufferSource();
    src.buffer = srcBuf;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  }
  // Linear interpolation fallback for arbitrarily huge buffers without OfflineAudioContext OOM
  const out = new Float32Array(targetLen);
  const ratio = sourceRate / targetRate;
  for (let i = 0; i < targetLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)] ?? 0;
    const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function isRenderedAudioResult(
  input: AudioBuffer | RenderedAudioResult
): input is RenderedAudioResult {
  return 'wavBlob' in input;
}

export async function streamRenderedAudioFloat32Chunks(
  input: AudioBuffer | RenderedAudioResult,
  targetSampleRate: number,
  onChunk: (chunk: Float32Array, startSec: number, durationSec: number) => Promise<void> | void
): Promise<void> {
  if (isRenderedAudioResult(input) && input.pcmSlices && input.pcmSlices.length > 0) {
    for (const slice of input.pcmSlices) {
      const rawBuf = await slice.pcmInt16Blob.arrayBuffer();
      const floats = int16BytesToFloat32(rawBuf);
      const resampled = await resampleFloat32Slice(floats, slice.sampleRate, targetSampleRate);
      await onChunk(resampled, slice.startSec, resampled.length / targetSampleRate);
    }
    return;
  }

  const audioBuffer = isRenderedAudioResult(input) ? input.audioBuffer : input;
  const srcRate = audioBuffer.sampleRate;
  const srcSamples = audioBuffer.getChannelData(0);
  const sliceSamples = srcRate * 60; // 60s max chunk keeps RAM tiny
  for (let offset = 0; offset < srcSamples.length; offset += sliceSamples) {
    const end = Math.min(srcSamples.length, offset + sliceSamples);
    const view = srcSamples.subarray(offset, end);
    const resampled = await resampleFloat32Slice(view, srcRate, targetSampleRate);
    await onChunk(resampled, offset / srcRate, resampled.length / targetSampleRate);
  }
}

export async function wavBlobToRenderedResult(
  blob: Blob,
  segmentTimings: SegmentTiming[],
  expectedDurationSec?: number
): Promise<RenderedAudioResult> {
  // Fast zero-AudioContext parse for PCM WAV blobs (handles multi-GB 6:59:00 WAVs cleanly!)
  if (blob.size >= 44) {
    try {
      const headerSlice = await blob.slice(0, Math.min(blob.size, 256)).arrayBuffer();
      const view = new DataView(headerSlice);
      const riff = String.fromCharCode(
        view.getUint8(0),
        view.getUint8(1),
        view.getUint8(2),
        view.getUint8(3)
      );
      const wave = String.fromCharCode(
        view.getUint8(8),
        view.getUint8(9),
        view.getUint8(10),
        view.getUint8(11)
      );
      if (riff === 'RIFF' && wave === 'WAVE') {
        let offset = 12;
        let channels = 1;
        let sampleRate = 24000;
        let bitsPerSample = 16;
        let audioFormat = 1;
        let dataOffset = -1;
        let dataSize = 0;
        while (offset + 8 <= headerSlice.byteLength) {
          const id = String.fromCharCode(
            view.getUint8(offset),
            view.getUint8(offset + 1),
            view.getUint8(offset + 2),
            view.getUint8(offset + 3)
          );
          const chunkSize = view.getUint32(offset + 4, true);
          if (id === 'fmt ' && offset + 8 + 16 <= headerSlice.byteLength) {
            audioFormat = view.getUint16(offset + 8, true);
            channels = view.getUint16(offset + 10, true);
            sampleRate = view.getUint32(offset + 12, true);
            bitsPerSample = view.getUint16(offset + 22, true);
          } else if (id === 'data') {
            dataOffset = offset + 8;
            dataSize = Math.max(0, blob.size - dataOffset);
            break;
          }
          offset += 8 + chunkSize + (chunkSize % 2);
        }

        if (
          audioFormat === 1 &&
          channels === 1 &&
          bitsPerSample === 16 &&
          dataOffset > 0 &&
          dataSize > 0 &&
          (blob.size > 48 * 1024 * 1024 || (expectedDurationSec ?? 0) > 600)
        ) {
          const bytesPerSec = sampleRate * 2;
          const durationSec = dataSize / bytesPerSec;
          const chunkByteSize = sampleRate * 60 * 2; // 60s slice
          const pcmSlices: LongFormAudioSlice[] = [];
          for (let pos = 0; pos < dataSize; pos += chunkByteSize) {
            const take = Math.min(chunkByteSize, dataSize - pos);
            pcmSlices.push({
              startSec: pos / bytesPerSec,
              durationSec: take / bytesPerSec,
              sampleRate,
              pcmInt16Blob: blob.slice(dataOffset + pos, dataOffset + pos + take),
            });
          }
          return {
            audioBuffer: createPlaceholderAudioBuffer(sampleRate),
            wavBlob: blob,
            durationSec,
            segmentTimings,
            isLongForm: true,
            sampleRate,
            pcmSlices,
          };
        }
      }
    } catch {
      // fall through to decodeAudioData
    }
  }

  const decoded = await decodeBlobToAudioBuffer(blob);
  return {
    audioBuffer: decoded,
    wavBlob: blob,
    durationSec: decoded.duration,
    segmentTimings,
    sampleRate: decoded.sampleRate,
  };
}

function concatenateAudioBuffers(
  buffers: AudioBuffer[],
  segments: SegmentItem[],
  settings: ExportSettings
): RenderedAudioResult {
  const sampleRate = buffers[0]?.sampleRate ?? 24000;
  const pauseSamples = Math.round((settings.pauseBetweenSegmentsMs / 1000) * sampleRate);
  const titleSamples = settings.includeTitleCard ? Math.round(2.0 * sampleRate) : 0;

  let totalSamples = titleSamples;
  for (const b of buffers) {
    totalSamples += b.length + pauseSamples;
  }

  const combined = new AudioBuffer({
    numberOfChannels: 1,
    length: Math.max(1, totalSamples),
    sampleRate,
  });
  const outChannel = combined.getChannelData(0);

  const segmentTimings: SegmentTiming[] = [];
  let offset = titleSamples;

  for (let i = 0; i < buffers.length; i++) {
    const b = buffers[i];
    const seg = segments[i];
    const src = b.getChannelData(0);
    outChannel.set(src, offset);

    const startSec = offset / sampleRate;
    const durSec = b.length / sampleRate;
    const words = seg.text.split(/\s+/).filter(Boolean);
    const totalChars = Math.max(
      1,
      words.reduce((acc, w) => acc + Math.max(2, w.length), 0)
    );
    let wordCursor = startSec;
    const wordTimings: WordTiming[] = words.map((w) => {
      const wDur = durSec * (Math.max(2, w.length) / totalChars);
      const item = { word: w, startSec: wordCursor, endSec: wordCursor + wDur };
      wordCursor += wDur;
      return item;
    });

    segmentTimings.push({
      segmentId: seg.id,
      startSec,
      endSec: startSec + durSec,
      wordTimings,
    });

    offset += b.length + pauseSamples;
  }

  if (settings.enableAmbientBed) {
    mixAmbientHarmonicBed(outChannel, sampleRate);
  }

  const wavBlob = encodeAudioBufferToWav(combined);
  return {
    audioBuffer: combined,
    wavBlob,
    durationSec: combined.duration,
    segmentTimings,
    sampleRate,
  };
}

function mixAmbientHarmonicBed(channel: Float32Array, sampleRate: number) {
  const len = channel.length;
  const fadeSamples = Math.min(Math.floor(sampleRate * 1.2), Math.floor(len / 4));
  // Gentle Ethiopian Bati/pentatonic warm drone at -26dB
  const f1 = 146.83; // D3
  const f2 = 220.0;  // A3
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const env =
      i < fadeSamples
        ? i / Math.max(1, fadeSamples)
        : i > len - fadeSamples
          ? (len - i) / Math.max(1, fadeSamples)
          : 1;
    const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.11 * t);
    const drone =
      (Math.sin(2 * Math.PI * f1 * t) * 0.65 + Math.sin(2 * Math.PI * f2 * t) * 0.35) *
      0.032 *
      env *
      swell;
    channel[i] = Math.max(-0.98, Math.min(0.98, channel[i] + drone));
  }
}

function splitTtsChunks(text: string, maxChars = 2400): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?።፧])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if ((current + ' ' + s).trim().length > maxChars && current) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = (current + ' ' + s).trim();
    }
  }
  if (current) chunks.push(current.trim());

  const finalChunks: string[] = [];
  for (const ch of chunks) {
    if (ch.length <= maxChars) {
      finalChunks.push(ch);
    } else {
      for (let idx = 0; idx < ch.length; idx += maxChars) {
        finalChunks.push(ch.slice(idx, idx + maxChars));
      }
    }
  }
  return finalChunks;
}

function mergeAudioBufferGroup(buffers: AudioBuffer[], gapMs = 0): AudioBuffer {
  if (buffers.length === 1 && gapMs === 0) return buffers[0];
  const sampleRate = buffers[0].sampleRate;
  const gapSamples = gapMs > 0 ? Math.round((gapMs / 1000) * sampleRate) : 0;
  const totalLen = buffers.reduce(
    (sum, b, idx) => sum + b.length + (idx < buffers.length - 1 ? gapSamples : 0),
    0
  );
  const merged = new AudioBuffer({
    numberOfChannels: 1,
    length: Math.max(1, totalLen),
    sampleRate,
  });
  const out = merged.getChannelData(0);
  let pos = 0;
  for (let idx = 0; idx < buffers.length; idx++) {
    const b = buffers[idx];
    out.set(b.getChannelData(0), pos);
    pos += b.length;
    if (idx < buffers.length - 1) {
      pos += gapSamples;
    }
  }
  return merged;
}

async function resampleMonoBuffer(
  source: AudioBuffer,
  targetSampleRate: number
): Promise<AudioBuffer> {
  if (source.sampleRate === targetSampleRate) return source;
  const targetLength = Math.max(
    1,
    Math.ceil(source.duration * targetSampleRate)
  );
  const offline = new OfflineAudioContext(1, targetLength, targetSampleRate);
  const srcNode = offline.createBufferSource();
  srcNode.buffer = source;
  srcNode.connect(offline.destination);
  srcNode.start(0);
  return offline.startRendering();
}

function assignWordTimingsForSegment(
  seg: SegmentItem,
  startSec: number,
  durSec: number
): SegmentTiming {
  const words = seg.text.split(/\s+/).filter(Boolean);
  const totalChars = Math.max(
    1,
    words.reduce((acc, w) => acc + Math.max(2, w.length), 0)
  );
  let wCursor = startSec;
  const wordTimings: WordTiming[] = words.map((w) => {
    const wDur = durSec * (Math.max(2, w.length) / totalChars);
    const item = { word: w, startSec: wCursor, endSec: wCursor + wDur };
    wCursor += wDur;
    return item;
  });
  return {
    segmentId: seg.id,
    startSec,
    endSec: startSec + durSec,
    wordTimings,
  };
}

export async function combineChapterAudioEntriesToWholeBook(
  chapters: Array<{
    wavBlob: Blob;
    segments: SegmentItem[];
    segmentTimings?: SegmentTiming[];
  }>,
  wholeSegments: SegmentItem[],
  settings: ExportSettings,
  onProgress?: (pct: number, label: string) => void
): Promise<RenderedAudioResult> {
  if (chapters.length === 0) {
    throw new Error('No chapter audio clips available to combine.');
  }

  let targetSampleRate = 24000;
  const pcmSlices: LongFormAudioSlice[] = [];
  const segmentTimings: SegmentTiming[] = [];
  let cursorSamples = 0;
  let wholeSegIdx = 0;
  let gapSamples = 0;
  let gapSilenceBlob: Blob | null = null;

  for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
      onProgress?.(
        Math.round(((cIdx + 0.4) / chapters.length) * 80),
        `Combining chapter ${cIdx + 1}/${chapters.length} into whole audio stream...`
      );
      const chInput = chapters[cIdx];
      const renderedCh = await wavBlobToRenderedResult(chInput.wavBlob, chInput.segmentTimings ?? []);
      if (cIdx === 0) {
        targetSampleRate = renderedCh.sampleRate ?? renderedCh.audioBuffer.sampleRate ?? 24000;
        gapSamples = Math.round(
          (Math.max(200, settings.pauseBetweenSegmentsMs) / 1000) * targetSampleRate
        );
        if (gapSamples > 0) {
          gapSilenceBlob = new Blob([new Uint8Array(gapSamples * 2)]);
        }
      }

      const leadStartSec =
        cIdx > 0 && chInput.segmentTimings && chInput.segmentTimings.length > 0
          ? Math.max(0, chInput.segmentTimings[0].startSec)
          : 0;
      const trimSamplesTarget = Math.floor(leadStartSec * targetSampleRate);
      let trimmedSoFar = 0;
      const chapterStartSample = cursorSamples;
      let chapterKeptSamples = 0;

      await streamRenderedAudioFloat32Chunks(renderedCh, targetSampleRate, (floats) => {
        let usable = floats;
        if (trimmedSoFar < trimSamplesTarget) {
          const needTrim = Math.min(usable.length, trimSamplesTarget - trimmedSoFar);
          usable = usable.subarray(needTrim);
          trimmedSoFar += needTrim;
        }
        if (usable.length === 0) return;

        // Enforce 06:59:00 maximum ceiling safely
        const maxSamplesCap = MAX_LONG_FORM_DURATION_SEC * targetSampleRate;
        const remainingAllowed = Math.max(0, maxSamplesCap - cursorSamples);
        if (remainingAllowed <= 0) return;
        if (usable.length > remainingAllowed) {
          usable = usable.subarray(0, remainingAllowed);
        }

        const startSec = cursorSamples / targetSampleRate;
        const durSec = usable.length / targetSampleRate;
        pcmSlices.push({
          startSec,
          durationSec: durSec,
          sampleRate: targetSampleRate,
          pcmInt16Blob: new Blob([float32ToInt16PcmBytes(usable)]),
        });
        cursorSamples += usable.length;
        chapterKeptSamples += usable.length;
      });

      const actualTrimSec = trimmedSoFar / targetSampleRate;
      const chapterOffsetSec = chapterStartSample / targetSampleRate - actualTrimSec;

      if (chInput.segmentTimings && chInput.segmentTimings.length > 0) {
        for (const st of chInput.segmentTimings) {
          const mappedId = wholeSegments[wholeSegIdx]?.id ?? st.segmentId;
          wholeSegIdx++;
          segmentTimings.push({
            segmentId: mappedId,
            startSec: Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(0, st.startSec + chapterOffsetSec)),
            endSec: Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(0, st.endSec + chapterOffsetSec)),
            wordTimings: st.wordTimings.map((wt) => ({
              word: wt.word,
              startSec: Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(0, wt.startSec + chapterOffsetSec)),
              endSec: Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(0, wt.endSec + chapterOffsetSec)),
            })),
          });
        }
      } else {
        const chDurSec = Math.max(0.2, chapterKeptSamples / targetSampleRate);
        const chStartSec = chapterStartSample / targetSampleRate;
        const totalChars = Math.max(
          1,
          chInput.segments.reduce((acc, s) => acc + Math.max(4, s.text.length), 0)
        );
        let segCursorSec = chStartSec;
        for (const seg of chInput.segments) {
          const mappedId = wholeSegments[wholeSegIdx]?.id ?? seg.id;
          wholeSegIdx++;
          const segDur = chDurSec * (Math.max(4, seg.text.length) / totalChars);
          segmentTimings.push({
            ...assignWordTimingsForSegment(seg, segCursorSec, segDur),
            segmentId: mappedId,
          });
          segCursorSec += segDur;
        }
      }

      if (cIdx < chapters.length - 1 && gapSilenceBlob && gapSamples > 0) {
        const startSec = cursorSamples / targetSampleRate;
        pcmSlices.push({
          startSec,
          durationSec: gapSamples / targetSampleRate,
          sampleRate: targetSampleRate,
          pcmInt16Blob: gapSilenceBlob,
        });
        cursorSamples += gapSamples;
      }
      if (cursorSamples >= MAX_LONG_FORM_DURATION_SEC * targetSampleRate) {
        break;
      }
    }

    const totalDurationSec = Math.max(0.5, cursorSamples / targetSampleRate);
    onProgress?.(90, `Building ${formatAudioClock(totalDurationSec)} WAV track...`);
    const wavBlob = buildWavBlobFromPcmSlices(pcmSlices, targetSampleRate);

    let audioBuffer: AudioBuffer;
    const isLongForm = totalDurationSec > 1200 || cursorSamples * 4 > 120 * 1024 * 1024;
    if (!isLongForm) {
      audioBuffer = new AudioBuffer({
        numberOfChannels: 1,
        length: Math.max(1, cursorSamples),
        sampleRate: targetSampleRate,
      });
      const out = audioBuffer.getChannelData(0);
      let pos = 0;
      for (const sl of pcmSlices) {
        const fl = int16BytesToFloat32(await sl.pcmInt16Blob.arrayBuffer());
        out.set(fl, pos);
        pos += fl.length;
      }
    } else {
      audioBuffer = createPlaceholderAudioBuffer(targetSampleRate);
    }

    onProgress?.(100, `Whole audio track ready (${formatAudioClock(totalDurationSec)})`);
    return {
      audioBuffer,
      wavBlob,
      durationSec: totalDurationSec,
      segmentTimings,
      isLongForm,
      sampleRate: targetSampleRate,
      pcmSlices,
    };
}

async function fetchGeminiTtsWav(
  payload: Record<string, unknown>,
  abortSignal?: AbortSignal,
  _onCooldown?: (remainingSec: number) => void,
  _maxAttempts = 1
): Promise<ArrayBuffer> {
  const cacheText =
    typeof payload.text === 'string'
      ? payload.text
      : Array.isArray(payload.turns)
        ? JSON.stringify(payload.turns)
        : JSON.stringify(payload);
  const cacheKey = await buildSegmentCacheKey({
    engine: 'gemini-tts',
    voice: String(payload.voiceName ?? 'multi'),
    language: String(payload.lowData ? 'low' : 'hq'),
    style: String(payload.style ?? ''),
    lexiconSig: getLexiconFingerprint(),
    text: cacheText,
  });

  const cachedBlob = await getCachedSegmentAudio(cacheKey);
  if (cachedBlob) {
    return cachedBlob.arrayBuffer();
  }

  if (abortSignal?.aborted) {
    throw new Error('Audio generation cancelled.');
  }

  const res = await fetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: abortSignal,
  });

  if (!res.ok) {
    const rawErr = await res.text().catch(() => '');
    let errMessage = `Gemini TTS failed (HTTP ${res.status}).`;
    try {
      const parsed = JSON.parse(rawErr) as { error?: string };
      if (parsed.error) errMessage = parsed.error;
    } catch {
      if (rawErr.trim()) errMessage = `${errMessage} ${rawErr.slice(0, 120)}`;
    }
    throw new Error(errMessage);
  }

  const wavBytes = await res.arrayBuffer();
  if (!wavBytes || wavBytes.byteLength < 44) {
    throw new Error('Gemini TTS returned an incomplete audio clip.');
  }
  void putCachedSegmentAudio(cacheKey, new Blob([wavBytes], { type: 'audio/wav' }));
  return wavBytes;
}

function createDecodeAudioContext(): {
  ctx: BaseAudioContext;
  close: () => Promise<void>;
} {
  if (typeof OfflineAudioContext !== 'undefined') {
    const offline = new OfflineAudioContext(1, 1, 24000);
    return { ctx: offline, close: async () => undefined };
  }
  const live = new AudioContext();
  return {
    ctx: live,
    close: async () => {
      if (live.state !== 'closed') {
        await live.close().catch(() => undefined);
      }
    },
  };
}

async function synthesizeTurnListToBuffers(
  turns: VoiceTurn[],
  tempCtx: BaseAudioContext,
  abortSignal?: AbortSignal,
  onCooldown?: (remainingSec: number) => void,
  onTurnLabel?: (turn: VoiceTurn) => void,
  lowData = false,
  maxAttempts = Number.POSITIVE_INFINITY
): Promise<AudioBuffer[]> {
  // Group adjacent turns into batches of up to 2 distinct speakers (<= 2200 chars)
  const batches: VoiceTurn[][] = [];
  let currentBatch: VoiceTurn[] = [];
  let currentChars = 0;
  let currentSpeakers = new Set<string>();

  for (const turn of turns) {
    const clean = turn.text.trim();
    if (!clean) continue;
    const spKey = turn.speakerName || 'Narrator';
    const nextSpeakers = new Set(currentSpeakers);
    nextSpeakers.add(spKey);

    if (
      currentBatch.length > 0 &&
      (nextSpeakers.size > 2 || currentChars + clean.length > 2200)
    ) {
      batches.push(currentBatch);
      currentBatch = [turn];
      currentChars = clean.length;
      currentSpeakers = new Set([spKey]);
    } else {
      currentBatch.push(turn);
      currentChars += clean.length;
      currentSpeakers = nextSpeakers;
    }
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  const buffers: AudioBuffer[] = [];

  for (const batch of batches) {
    if (abortSignal?.aborted) {
      throw new Error('Audio generation cancelled.');
    }
    const distinctSpeakers = new Set(batch.map((t) => t.speakerName || 'Narrator'));

    if (distinctSpeakers.size === 2 && batch.length >= 2) {
      onTurnLabel?.(batch[1]);
      try {
        const wavBytes = await fetchGeminiTtsWav(
          {
            turns: batch.map((t) => ({
              speaker: t.speakerName || 'Narrator',
              text: applyPronunciationLexicon(t.text, t.language, undefined, {
                forNeuralTts: true,
              }),
              voiceName: t.voiceName,
              style: t.voiceStyle,
            })),
            language: batch[0]?.language,
            lowData,
          },
          abortSignal,
          onCooldown,
          maxAttempts
        );
        buffers.push(await tempCtx.decodeAudioData(wavBytes.slice(0)));
        continue;
      } catch (err) {
        if (abortSignal?.aborted) throw err;
        // Fallback smoothly to single-speaker per turn so each character still keeps their exact gender & age voice
      }
    }

    for (const turn of batch) {
      onTurnLabel?.(turn);
      const lexedTurn = applyPronunciationLexicon(turn.text, turn.language, undefined, {
        forNeuralTts: true,
      });
      const textChunks = splitTtsChunks(lexedTurn, 2400);
      for (const chunk of textChunks) {
        const wavBytes = await fetchGeminiTtsWav(
          {
            text: chunk,
            voiceName: turn.voiceName,
            style: turn.voiceStyle,
            language: turn.language,
            useVoiceDesign:
              turn.language === 'om' ||
              !turn.isNarrator ||
              turn.ageGroup === 'child' ||
              turn.ageGroup === 'elder',
            lowData,
          },
          abortSignal,
          onCooldown,
          maxAttempts
        );
        buffers.push(await tempCtx.decodeAudioData(wavBytes.slice(0)));
      }
    }
  }

  return buffers;
}

export async function renderGeminiTtsAudio(
  segments: SegmentItem[],
  settings: ExportSettings,
  onProgress?: (pct: number, label: string) => void,
  abortSignal?: AbortSignal,
  characterCast?: CharacterVoiceProfile[]
): Promise<RenderedAudioResult> {
  const playableSegments = segments
    .filter((s) => s.text.trim().length > 0)
    .map((s) =>
      settings.audioMode === 'afaan-oromoo-native' ? { ...s, language: 'om' as const } : s
    );
  if (playableSegments.length === 0) {
    throw new Error('No readable text slides found to convert into audio.');
  }

  const isLowData =
    settings.dataUsageMode === 'low' ||
    (Boolean(settings.lowDataMode) && settings.dataUsageMode !== 'unlimited');
  const maxAttempts = Number.POSITIVE_INFINITY;
  const useCast = settings.enableCharacterVoices !== false;
  const resolvedCast = useCast
    ? extractCharacterCastFromTexts(
        playableSegments.map((s) => s.text),
        characterCast ?? [],
        settings.geminiVoiceName
      )
    : [];

  const estTotalSec = playableSegments.reduce(
    (s, seg) => s + seg.estimatedDurationSec / Math.max(0.5, settings.speechRate),
    0
  );
  // Stream directly to compact disk-backed Int16 Blob slices whenever large/long-form (>15 mins or >40 segments)
  const useStreamingSlices = estTotalSec > 900 || playableSegments.length > 40;

  const decodeHandle = createDecodeAudioContext();
  const tempCtx = decodeHandle.ctx;

  try {
    if (!useStreamingSlices) {
      const decodedBuffers: AudioBuffer[] = [];

      for (let i = 0; i < playableSegments.length; i++) {
        if (abortSignal?.aborted) {
          throw new Error('Audio generation cancelled.');
        }
        const seg = playableSegments[i];
        const basePct = Math.round(((i + 0.2) / playableSegments.length) * 90);

        if (useCast) {
          const turns = splitSegmentIntoVoiceTurns(
            seg,
            resolvedCast,
            settings.geminiVoiceName,
            {
              oromoTonePreset: settings.oromoTonePreset,
              customNarratorStyle: settings.geminiNarrationStyle,
            }
          );
          const turnBuffers = await synthesizeTurnListToBuffers(
            turns,
            tempCtx,
            abortSignal,
            (rem) =>
              onProgress?.(
                basePct,
                `Retrying Gemini Voice (${rem}s) — slide ${i + 1}/${playableSegments.length}...`
              ),
            (turn) => {
              const roleBadge = turn.isNarrator
                ? 'Narrator'
                : `${turn.speakerName} (${formatCharacterBadge(turn.gender, turn.ageGroup)})`;
              onProgress?.(
                basePct,
                `Narrating slide ${i + 1}/${playableSegments.length} · ${roleBadge} (${LANGUAGE_LABELS[seg.language]})...`
              );
            },
            isLowData,
            maxAttempts
          );
          decodedBuffers.push(mergeAudioBufferGroup(turnBuffers, 95));
        } else {
          const lexedSegText = applyPronunciationLexicon(seg.text, seg.language, undefined, {
            forNeuralTts: true,
          });
          const textChunks = splitTtsChunks(lexedSegText, 2400);
          const subBuffers: AudioBuffer[] = [];

          const customCue = /Warm, expressive fiction storyteller/i.test(
            settings.geminiNarrationStyle
          )
            ? undefined
            : settings.geminiNarrationStyle;
          const resolvedStyle =
            seg.language === 'om' || langOrFallbackStyle(seg.language)
              ? buildReaderSpeechStyle(seg.language, settings.oromoTonePreset, customCue)
              : `${settings.geminiNarrationStyle}. Language: ${LANGUAGE_LABELS[seg.language]}.`;

          for (let cIdx = 0; cIdx < textChunks.length; cIdx++) {
            const pct = Math.round(
              ((i + (cIdx + 0.3) / textChunks.length) / playableSegments.length) * 90
            );
            onProgress?.(
              pct,
              `Narrating slide ${i + 1}/${playableSegments.length} (${LANGUAGE_LABELS[seg.language]}) with ${
                settings.audioMode === 'afaan-oromoo-native' ? 'Afaan Oromoo Native Voice' : 'Gemini Voice'
              }...`
            );

            const wavBytes = await fetchGeminiTtsWav(
              {
                text: textChunks[cIdx],
                voiceName: settings.geminiVoiceName,
                style: resolvedStyle,
                language: seg.language,
                useVoiceDesign: seg.language === 'om' || seg.language === 'am',
                lowData: isLowData,
              },
              abortSignal,
              (rem) =>
                onProgress?.(
                  pct,
                  `Retrying Gemini Voice (${rem}s) — slide ${i + 1}/${playableSegments.length}...`
                ),
              maxAttempts
            );
            subBuffers.push(await tempCtx.decodeAudioData(wavBytes.slice(0)));
          }

          decodedBuffers.push(mergeAudioBufferGroup(subBuffers));
        }
      }

      onProgress?.(95, 'Assembling master WAV audio track...');
      const result = concatenateAudioBuffers(decodedBuffers, playableSegments, settings);
      onProgress?.(100, 'Quality AI narration ready');
      return result;
    }

    // Long-form progressive PCM slice path (supports up to 06:59:00 without holding giant AudioBuffers in heap)
    const targetSampleRate = isLowData ? 16000 : 24000;
    const pauseSamples = Math.round((settings.pauseBetweenSegmentsMs / 1000) * targetSampleRate);
    const titleSamples = settings.includeTitleCard ? Math.round(2.0 * targetSampleRate) : 0;
    const maxSamplesCap = MAX_LONG_FORM_DURATION_SEC * targetSampleRate;
    const pcmSlices: LongFormAudioSlice[] = [];
    const segmentTimings: SegmentTiming[] = [];
    let cursorSamples = 0;

    if (titleSamples > 0) {
      pcmSlices.push({
        startSec: 0,
        durationSec: titleSamples / targetSampleRate,
        sampleRate: targetSampleRate,
        pcmInt16Blob: new Blob([new Uint8Array(titleSamples * 2)]),
      });
      cursorSamples += titleSamples;
    }

    const pauseBlob = pauseSamples > 0 ? new Blob([new Uint8Array(pauseSamples * 2)]) : null;

    for (let i = 0; i < playableSegments.length; i++) {
      if (abortSignal?.aborted) {
        throw new Error('Audio generation cancelled.');
      }
      if (cursorSamples >= maxSamplesCap) break;

      const seg = playableSegments[i];
      const basePct = Math.round(((i + 0.2) / playableSegments.length) * 90);
      let segBuf: AudioBuffer;

      if (useCast) {
        const turns = splitSegmentIntoVoiceTurns(
          seg,
          resolvedCast,
          settings.geminiVoiceName,
          {
            oromoTonePreset: settings.oromoTonePreset,
            customNarratorStyle: settings.geminiNarrationStyle,
          }
        );
        const turnBuffers = await synthesizeTurnListToBuffers(
          turns,
          tempCtx,
          abortSignal,
          (rem) =>
            onProgress?.(
              basePct,
              `Retrying Gemini Voice (${rem}s) — slide ${i + 1}/${playableSegments.length}...`
            ),
          (turn) => {
            const roleBadge = turn.isNarrator
              ? 'Narrator'
              : `${turn.speakerName} (${formatCharacterBadge(turn.gender, turn.ageGroup)})`;
            onProgress?.(
              basePct,
              `Long-form AI narration ${i + 1}/${playableSegments.length} · ${roleBadge} (${formatAudioClock(cursorSamples / targetSampleRate)})`
            );
          },
          isLowData,
          maxAttempts
        );
        segBuf = mergeAudioBufferGroup(turnBuffers, 95);
      } else {
        const lexedSegText = applyPronunciationLexicon(seg.text, seg.language, undefined, {
          forNeuralTts: true,
        });
        const textChunks = splitTtsChunks(lexedSegText, 2400);
        const subBuffers: AudioBuffer[] = [];
        const customCue = /Warm, expressive fiction storyteller/i.test(
          settings.geminiNarrationStyle
        )
          ? undefined
          : settings.geminiNarrationStyle;
        const resolvedStyle =
          seg.language === 'om' || langOrFallbackStyle(seg.language)
            ? buildReaderSpeechStyle(seg.language, settings.oromoTonePreset, customCue)
            : `${settings.geminiNarrationStyle}. Language: ${LANGUAGE_LABELS[seg.language]}.`;

        for (let cIdx = 0; cIdx < textChunks.length; cIdx++) {
          const pct = Math.round(
            ((i + (cIdx + 0.3) / textChunks.length) / playableSegments.length) * 90
          );
          onProgress?.(
            pct,
            `Long-form AI narration ${i + 1}/${playableSegments.length} (${formatAudioClock(cursorSamples / targetSampleRate)})...`
          );
          const wavBytes = await fetchGeminiTtsWav(
            {
              text: textChunks[cIdx],
              voiceName: settings.geminiVoiceName,
              style: resolvedStyle,
              language: seg.language,
              useVoiceDesign: seg.language === 'om' || seg.language === 'am',
              lowData: isLowData,
            },
            abortSignal,
            (rem) =>
              onProgress?.(
                pct,
                `Retrying Gemini Voice (${rem}s) — slide ${i + 1}/${playableSegments.length}...`
              ),
            maxAttempts
          );
          subBuffers.push(await tempCtx.decodeAudioData(wavBytes.slice(0)));
        }
        segBuf = mergeAudioBufferGroup(subBuffers);
      }

      const normFloats = await resampleFloat32Slice(
        segBuf.getChannelData(0),
        segBuf.sampleRate,
        targetSampleRate
      );
      const remainingCap = Math.max(0, maxSamplesCap - cursorSamples);
      const clipped =
        normFloats.length > remainingCap ? normFloats.subarray(0, remainingCap) : normFloats;

      if (clipped.length > 0) {
        const segStartSec = cursorSamples / targetSampleRate;
        const segDurSec = clipped.length / targetSampleRate;
        pcmSlices.push({
          startSec: segStartSec,
          durationSec: segDurSec,
          sampleRate: targetSampleRate,
          pcmInt16Blob: new Blob([float32ToInt16PcmBytes(clipped)]),
        });
        segmentTimings.push(assignWordTimingsForSegment(seg, segStartSec, segDurSec));
        cursorSamples += clipped.length;
      }

      if (pauseBlob && pauseSamples > 0 && i < playableSegments.length - 1 && cursorSamples < maxSamplesCap) {
        pcmSlices.push({
          startSec: cursorSamples / targetSampleRate,
          durationSec: pauseSamples / targetSampleRate,
          sampleRate: targetSampleRate,
          pcmInt16Blob: pauseBlob,
        });
        cursorSamples += pauseSamples;
      }
    }

    const totalDurationSec = Math.max(0.5, cursorSamples / targetSampleRate);
    onProgress?.(95, `Assembling ${formatAudioClock(totalDurationSec)} WAV track...`);
    const wavBlob = buildWavBlobFromPcmSlices(pcmSlices, targetSampleRate);
    onProgress?.(100, `AI narration ready (${formatAudioClock(totalDurationSec)})`);

    return {
      audioBuffer: createPlaceholderAudioBuffer(targetSampleRate),
      wavBlob,
      durationSec: totalDurationSec,
      segmentTimings,
      isLongForm: true,
      sampleRate: targetSampleRate,
      pcmSlices,
    };
  } finally {
    await decodeHandle.close();
  }
}

function langOrFallbackStyle(lang: SupportedLanguage): lang is 'om' | 'am' | 'en' {
  return lang === 'om' || lang === 'am' || lang === 'en';
}

export async function synthesizeCharacterParagraphClip(
  text: string,
  lang: SupportedLanguage,
  cast: CharacterVoiceProfile[],
  settings: ExportSettings,
  abortSignal?: AbortSignal,
  onCooldown?: (remainingSec: number) => void,
  onSpeakerChange?: (turn: VoiceTurn) => void
): Promise<Blob> {
  const clean = text.trim();
  if (!clean) {
    throw new Error('Cannot synthesize empty text.');
  }

  const fakeSegment: SegmentItem = {
    id: `clip_${Date.now()}`,
    index: 1,
    text: clean,
    language: lang,
    confidence: 1,
    phoneticText: clean,
    wordCount: clean.split(/\s+/).length,
    estimatedDurationSec: 3,
  };

  const isLowData =
    settings.dataUsageMode === 'low' ||
    (Boolean(settings.lowDataMode) && settings.dataUsageMode !== 'unlimited');
  const maxAttempts = Number.POSITIVE_INFINITY;
  const turns = splitSegmentIntoVoiceTurns(
    fakeSegment,
    cast,
    settings.geminiVoiceName,
    {
      oromoTonePreset: settings.oromoTonePreset,
      customNarratorStyle: settings.geminiNarrationStyle,
    }
  );
  const decodeHandle = createDecodeAudioContext();
  try {
    const buffers = await synthesizeTurnListToBuffers(
      turns,
      decodeHandle.ctx,
      abortSignal,
      onCooldown,
      onSpeakerChange,
      isLowData,
      maxAttempts
    );
    return encodeAudioBufferToWav(mergeAudioBufferGroup(buffers, 95));
  } finally {
    await decodeHandle.close();
  }
}

export async function synthesizeGeminiTtsClip(
  text: string,
  voiceName: GeminiVoiceName,
  style: string,
  abortSignal?: AbortSignal,
  onCooldown?: (remainingSec: number) => void,
  useVoiceDesign = false,
  lowData = false,
  maxAttempts = Number.POSITIVE_INFINITY,
  language?: SupportedLanguage
): Promise<Blob> {
  const clean = text.trim();
  if (!clean) {
    throw new Error('Cannot synthesize empty text.');
  }

  const chunks = splitTtsChunks(clean, 2400);
  const clipBuffers: ArrayBuffer[] = [];

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const wavBytes = await fetchGeminiTtsWav(
      {
        text: chunks[cIdx],
        voiceName,
        style,
        useVoiceDesign: useVoiceDesign || language === 'om' || language === 'am',
        language,
        lowData,
      },
      abortSignal,
      onCooldown,
      maxAttempts
    );
    clipBuffers.push(wavBytes);
  }

  if (clipBuffers.length === 1) {
    return new Blob([clipBuffers[0]], { type: 'audio/wav' });
  }

  const decodeHandle = createDecodeAudioContext();
  try {
    const decoded: AudioBuffer[] = [];
    for (const buf of clipBuffers) {
      decoded.push(await decodeHandle.ctx.decodeAudioData(buf.slice(0)));
    }
    return encodeAudioBufferToWav(mergeAudioBufferGroup(decoded));
  } finally {
    await decodeHandle.close();
  }
}

export async function synthesizeAfaanOromooSampleAudio(
  settings: ExportSettings,
  sampleText = 'Baga nagaan dhuftan. Afaan Oromoo dubbisuu fi dhaggeeffachuun gammachuu guddaadha.',
  abortSignal?: AbortSignal
): Promise<Blob> {
  const customCue = /Warm, expressive fiction storyteller/i.test(settings.geminiNarrationStyle)
    ? undefined
    : settings.geminiNarrationStyle;
  const cleanSample = applyPronunciationLexicon(sampleText, 'om', undefined, {
    forNeuralTts: true,
  });

  if (settings.audioMode === 'offline-formant') {
    const offlineSeg: SegmentItem = {
      id: 'oromo_sample_offline',
      index: 1,
      text: sampleText,
      language: 'om',
      confidence: 1,
      phoneticText: cleanSample,
      wordCount: sampleText.split(/\s+/).filter(Boolean).length,
      estimatedDurationSec: 4,
    };
    const res = await renderOfflineFormantAudio([offlineSeg], settings);
    return res.wavBlob;
  }

  const style = buildReaderSpeechStyle('om', settings.oromoTonePreset, customCue);
  const isLowData =
    settings.dataUsageMode === 'low' ||
    (Boolean(settings.lowDataMode) && settings.dataUsageMode !== 'unlimited');
  return synthesizeGeminiTtsClip(
    cleanSample,
    settings.geminiVoiceName,
    style,
    abortSignal,
    undefined,
    true,
    isLowData,
    2,
    'om'
  );
}

export interface ContinuousChapterAudioResult {
  wavBlob: Blob;
  durationSec: number;
  segmentTimings: SegmentTiming[];
}

function parseWavDurationSec(wavBytes: ArrayBuffer): number | null {
  if (wavBytes.byteLength < 44) return null;
  try {
    const view = new DataView(wavBytes);
    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
    if (riff !== 'RIFF') return null;
    const byteRate = view.getUint32(28, true);
    if (!byteRate || !Number.isFinite(byteRate)) return null;
    return Math.max(0.4, (wavBytes.byteLength - 44) / byteRate);
  } catch {
    return null;
  }
}

function buildProportionalSegmentTimings(
  segments: SegmentItem[],
  totalDurationSec: number
): SegmentTiming[] {
  const safeDur = Math.max(0.4, totalDurationSec);
  const weights = segments.map((s) => Math.max(8, s.phoneticText?.length || s.text.length));
  const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
  let cursor = 0;
  return segments.map((seg, idx) => {
    const segDur = safeDur * (weights[idx] / totalWeight);
    const words = seg.text.split(/\s+/).filter(Boolean);
    const wordTotalChars = Math.max(
      1,
      words.reduce((acc, w) => acc + Math.max(2, w.length), 0)
    );
    let wCursor = cursor;
    const wordTimings: WordTiming[] = words.map((w) => {
      const wDur = segDur * (Math.max(2, w.length) / wordTotalChars);
      const item = { word: w, startSec: wCursor, endSec: wCursor + wDur };
      wCursor += wDur;
      return item;
    });
    const timing: SegmentTiming = {
      segmentId: seg.id,
      startSec: cursor,
      endSec: cursor + segDur,
      wordTimings,
    };
    cursor += segDur;
    return timing;
  });
}

export async function synthesizeContinuousChapterAudio(
  segments: SegmentItem[],
  lang: SupportedLanguage,
  cast: CharacterVoiceProfile[],
  settings: ExportSettings,
  abortSignal?: AbortSignal,
  onCooldown?: (remainingSec: number) => void,
  onSpeakerChange?: (turn: VoiceTurn) => void
): Promise<ContinuousChapterAudioResult> {
  const playable = segments.filter((s) => s.text.trim().length > 0);
  if (playable.length === 0) {
    throw new Error('Cannot synthesize empty chapter.');
  }

  const isLowData =
    settings.dataUsageMode === 'low' ||
    (Boolean(settings.lowDataMode) && settings.dataUsageMode !== 'unlimited');
  const maxAttempts = Number.POSITIVE_INFINITY;
  const useCast = settings.enableCharacterVoices !== false;

  const perSegTurns = useCast
    ? playable.map((seg) =>
        splitSegmentIntoVoiceTurns(seg, cast, settings.geminiVoiceName, {
          oromoTonePreset: settings.oromoTonePreset,
          customNarratorStyle: settings.geminiNarrationStyle,
        })
      )
    : [];

  const hasNonNarratorDialogue =
    useCast && perSegTurns.some((turns) => turns.some((t) => !t.isNarrator));

  if (!hasNonNarratorDialogue) {
    const joinedProse = playable.map((s) => s.text.trim()).join('\n\n');
    const lexedProse = applyPronunciationLexicon(joinedProse, lang, undefined, {
      forNeuralTts: true,
    });
    const customCue = /Warm, expressive fiction storyteller/i.test(
      settings.geminiNarrationStyle
    )
      ? undefined
      : settings.geminiNarrationStyle;
    const style =
      lang === 'om' || lang === 'am' || lang === 'en'
        ? buildReaderSpeechStyle(lang, settings.oromoTonePreset, customCue)
        : `${settings.geminiNarrationStyle}. Language: ${LANGUAGE_LABELS[lang]}.`;

    const chunks = splitTtsChunks(lexedProse, 2400);
    const clipBuffers: ArrayBuffer[] = [];
    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const wavBytes = await fetchGeminiTtsWav(
        {
          text: chunks[cIdx],
          voiceName: settings.geminiVoiceName,
          style,
          useVoiceDesign: lang === 'om' || lang === 'am',
          language: lang,
          lowData: isLowData,
        },
        abortSignal,
        onCooldown,
        maxAttempts
      );
      clipBuffers.push(wavBytes);
    }

    if (clipBuffers.length === 1) {
      const wavBlob = new Blob([clipBuffers[0]], { type: 'audio/wav' });
      const parsedDur = parseWavDurationSec(clipBuffers[0]);
      let durationSec = parsedDur ?? 0;
      if (!durationSec) {
        const decodeHandle = createDecodeAudioContext();
        try {
          const decoded = await decodeHandle.ctx.decodeAudioData(clipBuffers[0].slice(0));
          durationSec = decoded.duration;
        } finally {
          await decodeHandle.close();
        }
      }
      return {
        wavBlob,
        durationSec,
        segmentTimings: buildProportionalSegmentTimings(playable, durationSec),
      };
    }

    const decodeHandle = createDecodeAudioContext();
    try {
      const decoded: AudioBuffer[] = [];
      for (const buf of clipBuffers) {
        decoded.push(await decodeHandle.ctx.decodeAudioData(buf.slice(0)));
      }
      const merged = mergeAudioBufferGroup(decoded, 65);
      return {
        wavBlob: encodeAudioBufferToWav(merged),
        durationSec: merged.duration,
        segmentTimings: buildProportionalSegmentTimings(playable, merged.duration),
      };
    } finally {
      await decodeHandle.close();
    }
  }

  const flatTurns = perSegTurns.flat();
  const decodeHandle = createDecodeAudioContext();
  try {
    const buffers = await synthesizeTurnListToBuffers(
      flatTurns,
      decodeHandle.ctx,
      abortSignal,
      onCooldown,
      onSpeakerChange,
      isLowData,
      maxAttempts
    );
    const merged = mergeAudioBufferGroup(buffers, 75);
    return {
      wavBlob: encodeAudioBufferToWav(merged),
      durationSec: merged.duration,
      segmentTimings: buildProportionalSegmentTimings(playable, merged.duration),
    };
  } finally {
    await decodeHandle.close();
  }
}

function extractVowelSequence(phoneticWord: string): string[] {
  const vowels = phoneticWord.toLowerCase().match(/[aeiou]/g);
  return vowels && vowels.length > 0 ? vowels : ['a'];
}

export async function renderOfflineFormantAudio(
  segments: SegmentItem[],
  settings: ExportSettings,
  onProgress?: (pct: number, label: string) => void,
  characterCast?: CharacterVoiceProfile[]
): Promise<RenderedAudioResult> {
  const playableSegments = segments.filter((s) => s.text.trim().length > 0);
  if (playableSegments.length === 0) {
    throw new Error('No readable text slides found to synthesize.');
  }

  const useCast = settings.enableCharacterVoices !== false;
  const resolvedCast = useCast
    ? extractCharacterCastFromTexts(
        playableSegments.map((s) => s.text),
        characterCast ?? [],
        settings.geminiVoiceName
      )
    : [];

  const sampleRate = 22050;
  const pauseSec = Math.max(0.2, settings.pauseBetweenSegmentsMs / 1000);
  const titleOffsetSec = settings.includeTitleCard ? 2.2 : 0.3;

  const segmentTimings: SegmentTiming[] = [];
  const segmentTurnSpecs: Array<Array<{ wordEndIdx: number; turn: VoiceTurn }>> = [];
  const activeSegments: SegmentItem[] = [];
  let cursorSec = titleOffsetSec;

  for (const seg of playableSegments) {
    if (cursorSec >= MAX_LONG_FORM_DURATION_SEC - 1) {
      break;
    }
    const words = seg.text.split(/\s+/).filter(Boolean);
    const phoneticWords = seg.phoneticText.split(/\s+/).filter(Boolean);
    const rawSegDur = Math.max(
      1.8,
      seg.estimatedDurationSec / Math.max(0.5, settings.speechRate)
    );
    const segDuration = Math.min(rawSegDur, Math.max(0.5, MAX_LONG_FORM_DURATION_SEC - cursorSec));
    const wordTimings: WordTiming[] = [];

    const totalChars = Math.max(
      1,
      words.reduce((acc, w) => acc + Math.max(2, w.length), 0)
    );

    let wordCursor = cursorSec;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const weight = Math.max(2, w.length) / totalChars;
      const wDur = segDuration * weight;
      wordTimings.push({
        word: phoneticWords[i] ?? w,
        startSec: wordCursor,
        endSec: wordCursor + wDur,
      });
      wordCursor += wDur;
    }

    activeSegments.push(seg);
    segmentTimings.push({
      segmentId: seg.id,
      startSec: cursorSec,
      endSec: cursorSec + segDuration,
      wordTimings,
    });

    if (useCast) {
      const turns = splitSegmentIntoVoiceTurns(seg, resolvedCast, settings.geminiVoiceName);
      const turnWordCounts = turns.map((t) => Math.max(1, t.text.split(/\s+/).filter(Boolean).length));
      const totalTurnWords = Math.max(1, turnWordCounts.reduce((a, b) => a + b, 0));
      let running = 0;
      const turnRanges = turns.map((turn, tIdx) => {
        running += turnWordCounts[tIdx];
        const wordEndIdx =
          tIdx === turns.length - 1
            ? words.length
            : Math.round((running / totalTurnWords) * words.length);
        return { wordEndIdx, turn };
      });
      segmentTurnSpecs.push(turnRanges);
    } else {
      segmentTurnSpecs.push([]);
    }

    cursorSec += segDuration + pauseSec;
  }

  const totalDurationSec = Math.min(MAX_LONG_FORM_DURATION_SEC, Math.max(2.5, cursorSec + 0.5));
  const userPitchFactor = Math.max(0.65, Math.min(1.5, settings.speechPitch));
  const defaultBasePitchHz = 148 * userPitchFactor;

  const scheduleSegmentSyllablesIntoWindow = (
    offline: OfflineAudioContext,
    masterGain: GainNode,
    windowStartSec: number,
    windowEndSec: number,
    segIdxStart: number
  ) => {
    for (let sIdx = segIdxStart; sIdx < segmentTimings.length; sIdx++) {
      const segTiming = segmentTimings[sIdx];
      if (segTiming.startSec > windowEndSec) break;
      if (segTiming.endSec < windowStartSec) continue;

      const seg = activeSegments[sIdx];
      const turnRanges = segmentTurnSpecs[sIdx];

      const chimeT = Math.max(0.05, segTiming.startSec - 0.12);
      if (chimeT >= windowStartSec && chimeT < windowEndSec - 0.05) {
        scheduleSoftChime(offline, masterGain, chimeT - windowStartSec, 440);
      }

      const wordsCount = segTiming.wordTimings.length;
      for (let wIdx = 0; wIdx < wordsCount; wIdx++) {
        const wt = segTiming.wordTimings[wIdx];
        if (wt.endSec < windowStartSec || wt.startSec > windowEndSec) continue;

        const vowels = extractVowelSequence(wt.word);
        const wordDur = Math.max(0.08, wt.endSec - wt.startSec);
        const syllDur = Math.max(0.05, (wordDur * 0.84) / vowels.length);

        const activeTurn = turnRanges.find((tr) => wIdx < tr.wordEndIdx)?.turn;
        const basePitchHz = activeTurn
          ? activeTurn.pitchHz * userPitchFactor
          : defaultBasePitchHz;
        const formantScale = activeTurn ? activeTurn.formantScale : 1.0;

        const segProgress = wIdx / Math.max(1, wordsCount - 1);
        const isQuestion = seg.text.trim().endsWith('?') || seg.text.trim().endsWith('፧');
        const prosodyMult = isQuestion
          ? 0.96 + segProgress * 0.18
          : 1.06 - segProgress * 0.12;

        for (let vIdx = 0; vIdx < vowels.length; vIdx++) {
          const vChar = vowels[vIdx];
          const formant = VOWEL_FORMANTS[vChar] ?? VOWEL_FORMANTS.a;
          const absStart = wt.startSec + vIdx * syllDur;
          const absEnd = absStart + syllDur * 0.9;
          if (absEnd <= windowStartSec || absStart >= windowEndSec) continue;

          const startT = Math.max(0, absStart - windowStartSec);
          const endT = Math.min(windowEndSec - windowStartSec - 0.012, Math.max(startT + 0.03, absEnd - windowStartSec));
          if (endT <= startT) continue;

          const osc = offline.createOscillator();
          osc.type = 'sawtooth';
          const jitter = ((wIdx + vIdx) % 3 - 1) * 3.5;
          osc.frequency.setValueAtTime(basePitchHz * prosodyMult + jitter, startT);
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(75, basePitchHz * prosodyMult * 0.94),
            endT
          );

          const f1Filter = offline.createBiquadFilter();
          f1Filter.type = 'bandpass';
          f1Filter.frequency.setValueAtTime(formant.f1 * formantScale, startT);
          f1Filter.Q.value = 5.5;

          const f2Filter = offline.createBiquadFilter();
          f2Filter.type = 'bandpass';
          f2Filter.frequency.setValueAtTime(formant.f2 * formantScale, startT);
          f2Filter.Q.value = 6.5;

          const env = offline.createGain();
          env.gain.setValueAtTime(0.0001, startT);
          env.gain.linearRampToValueAtTime(0.28, startT + 0.015);
          env.gain.exponentialRampToValueAtTime(0.001, endT);

          osc.connect(f1Filter);
          osc.connect(f2Filter);
          f1Filter.connect(env);
          f2Filter.connect(env);
          env.connect(masterGain);

          osc.start(startT);
          osc.stop(endT + 0.01);
        }
      }
    }
  };

  // Standard single-buffer synthesis for <= 18 minutes
  if (totalDurationSec <= 1080) {
    const totalSamples = Math.ceil(totalDurationSec * sampleRate);
    const offline = new OfflineAudioContext(1, totalSamples, sampleRate);
    const masterGain = offline.createGain();
    masterGain.gain.value = 0.72;
    masterGain.connect(offline.destination);

    if (settings.includeTitleCard) {
      scheduleSoftChime(offline, masterGain, 0.15, 523.25);
      scheduleSoftChime(offline, masterGain, 0.35, 659.25);
    }

    onProgress?.(35, `Scheduling ${segmentTimings.length} narration segments...`);
    scheduleSegmentSyllablesIntoWindow(offline, masterGain, 0, totalDurationSec, 0);

    onProgress?.(85, 'Rendering PCM WAV buffer locally...');
    const audioBuffer = await offline.startRendering();
    const wavBlob = encodeAudioBufferToWav(audioBuffer);
    onProgress?.(100, 'Audio ready');

    return {
      audioBuffer,
      wavBlob,
      durationSec: audioBuffer.duration,
      segmentTimings,
      sampleRate,
    };
  }

  // Long-form chunked OfflineAudioContext pipeline (18 min up to 06:59:00)
  const longFormRate = 16000;
  const SLICE_SEC = 90;
  const pcmSlices: LongFormAudioSlice[] = [];
  let segCursorIdx = 0;

  for (let winStart = 0; winStart < totalDurationSec; winStart += SLICE_SEC) {
    const winEnd = Math.min(totalDurationSec, winStart + SLICE_SEC);
    const winDur = Math.max(0.25, winEnd - winStart);
    const sliceSamples = Math.max(1, Math.round(winDur * longFormRate));

    while (segCursorIdx < segmentTimings.length && segmentTimings[segCursorIdx].endSec < winStart) {
      segCursorIdx++;
    }

    const offline = new OfflineAudioContext(1, sliceSamples, longFormRate);
    const masterGain = offline.createGain();
    masterGain.gain.value = 0.72;
    masterGain.connect(offline.destination);

    if (winStart === 0 && settings.includeTitleCard) {
      scheduleSoftChime(offline, masterGain, 0.15, 523.25);
      scheduleSoftChime(offline, masterGain, 0.35, 659.25);
    }

    scheduleSegmentSyllablesIntoWindow(offline, masterGain, winStart, winEnd, segCursorIdx);
    const sliceBuf = await offline.startRendering();
    pcmSlices.push({
      startSec: winStart,
      durationSec: winDur,
      sampleRate: longFormRate,
      pcmInt16Blob: new Blob([float32ToInt16PcmBytes(sliceBuf.getChannelData(0))]),
    });

    const pct = Math.min(94, Math.round((winEnd / totalDurationSec) * 94));
    onProgress?.(
      pct,
      `Synthesizing long-form offline track (${formatAudioClock(winEnd, true)} / ${formatAudioClock(totalDurationSec, true)})...`
    );
    await new Promise((r) => setTimeout(r, 0));
  }

  onProgress?.(97, `Finalizing ${formatAudioClock(totalDurationSec)} WAV container...`);
  const wavBlob = buildWavBlobFromPcmSlices(pcmSlices, longFormRate);
  onProgress?.(100, `Audio ready (${formatAudioClock(totalDurationSec)})`);

  return {
    audioBuffer: createPlaceholderAudioBuffer(longFormRate),
    wavBlob,
    durationSec: totalDurationSec,
    segmentTimings,
    isLongForm: true,
    sampleRate: longFormRate,
    pcmSlices,
  };
}

export async function renderLocalTtsServerAudio(
  segments: SegmentItem[],
  settings: ExportSettings,
  onProgress?: (pct: number, label: string) => void
): Promise<RenderedAudioResult> {
  const endpoint = settings.localServerUrl.trim();
  if (!endpoint) {
    throw new Error('Local TTS server URL is empty.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    throw new Error('Invalid TTS endpoint URL.');
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('TTS server endpoint URL must start with http:// or https://.');
  }

  const decodeHandle = createDecodeAudioContext();
  const decodedBuffers: AudioBuffer[] = [];

  try {
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      onProgress?.(
        Math.round(((i + 0.5) / segments.length) * 80),
        `Requesting local TTS (${seg.language.toUpperCase()}) ${i + 1}/${segments.length}`
      );
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: seg.text,
          phoneticText: seg.phoneticText,
          language: seg.language,
          rate: settings.speechRate,
          pitch: settings.speechPitch,
        }),
      });
      if (!res.ok) {
        throw new Error(`Local TTS server returned HTTP ${res.status}`);
      }
      const buf = await res.arrayBuffer();
      const decoded = await decodeHandle.ctx.decodeAudioData(buf);
      decodedBuffers.push(decoded);
    }

    const result = concatenateAudioBuffers(decodedBuffers, segments, settings);
    onProgress?.(100, 'Local TTS audio ready');
    return result;
  } finally {
    await decodeHandle.close();
  }
}

function scheduleSoftChime(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  startSec: number,
  freqHz: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqHz, startSec);
  gain.gain.setValueAtTime(0.0001, startSec);
  gain.gain.linearRampToValueAtTime(0.08, startSec + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.22);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(startSec);
  osc.stop(startSec + 0.24);
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataLength = samples.length * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export interface FixedSizeAudioOptions {
  targetSizeBytes?: number;
  exactByteLock?: boolean;
  preferredKbps?: number;
}

export interface EncodedMp3Result {
  mp3Blob: Blob;
  bitrateKbps: number;
  sampleRate: number;
  actualBytes: number;
  exactLocked: boolean;
}

export interface EncodedFixedWavResult {
  wavBlob: Blob;
  sampleRate: number;
  actualBytes: number;
  exactLocked: boolean;
}

const MPEG1_CBR_BITRATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG2_CBR_BITRATES = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

export function computeChapterAudioBitrateKbps(
  durationSec: number,
  targetSizeBytes?: number
): { sampleRate: number; kbps: number } {
  const safeDur = Math.max(0.5, durationSec);
  if (!targetSizeBytes || targetSizeBytes <= 0) {
    // Sensible auto bitrate: crisp 192 kbps for standard lengths, 64–96 kbps for multi-hour audiobooks
    if (safeDur >= 7200) return { sampleRate: 44100, kbps: 64 };
    if (safeDur >= 1800) return { sampleRate: 44100, kbps: 96 };
    return { sampleRate: 44100, kbps: 192 };
  }
  const headroom = Math.min(8192, Math.max(2048, Math.round(targetSizeBytes * 0.025)));
  const usableBytes = Math.max(4096, targetSizeBytes - headroom);
  const rawKbps = (usableBytes * 8) / (safeDur * 1000);

  if (rawKbps >= 48) {
    let chosen = 32;
    for (const candidate of MPEG1_CBR_BITRATES) {
      if (candidate <= rawKbps) {
        chosen = candidate;
      }
    }
    return { sampleRate: 44100, kbps: chosen };
  }

  let chosen = 8;
  for (const candidate of MPEG2_CBR_BITRATES) {
    if (candidate <= rawKbps) {
      chosen = candidate;
    }
  }
  return { sampleRate: 24000, kbps: Math.max(8, chosen) };
}

export async function resampleMonoAudioBuffer(
  buffer: AudioBuffer,
  targetSampleRate: number
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetSampleRate && buffer.numberOfChannels === 1) {
    return buffer;
  }
  const length = Math.max(1, Math.ceil(buffer.duration * targetSampleRate));
  const offline = new OfflineAudioContext(1, length, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

export async function decodeBlobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const decodeHandle = createDecodeAudioContext();
  try {
    const arr = await blob.arrayBuffer();
    return await decodeHandle.ctx.decodeAudioData(arr);
  } finally {
    await decodeHandle.close();
  }
}

function buildId3v2PaddingHeader(padBytesTotal: number): Uint8Array<ArrayBuffer> | null {
  if (padBytesTotal < 10) return null;
  const payloadLen = padBytesTotal - 10;
  // ID3v2.3 synchsafe integer supports up to ~256 MiB
  if (payloadLen > 0x0fffffff) return null;
  const header = new Uint8Array(padBytesTotal);
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 0x03; // v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  header[6] = (payloadLen >> 21) & 0x7f;
  header[7] = (payloadLen >> 14) & 0x7f;
  header[8] = (payloadLen >> 7) & 0x7f;
  header[9] = payloadLen & 0x7f;
  return header;
}

export async function encodeAudioBufferToFixedSizeMp3(
  input: AudioBuffer | RenderedAudioResult,
  options: FixedSizeAudioOptions = {}
): Promise<EncodedMp3Result> {
  const { targetSizeBytes, exactByteLock = false, preferredKbps } = options;
  const durationSec = isRenderedAudioResult(input) ? input.durationSec : input.duration;

  const plan = preferredKbps
    ? { sampleRate: preferredKbps >= 32 ? 44100 : 24000, kbps: preferredKbps }
    : computeChapterAudioBitrateKbps(durationSec, targetSizeBytes);

  const encoder = new Mp3Encoder(1, plan.sampleRate, plan.kbps);
  const blockSize = 1152;
  const mp3Parts: BlobPart[] = [];
  let totalRawBytes = 0;

  await streamRenderedAudioFloat32Chunks(input, plan.sampleRate, async (floatSamples) => {
    const int16 = new Int16Array(floatSamples.length);
    for (let i = 0; i < floatSamples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
      int16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }

    const sliceParts: Uint8Array[] = [];
    let blocksSinceYield = 0;
    for (let i = 0; i < int16.length; i += blockSize) {
      const slice = int16.subarray(i, Math.min(int16.length, i + blockSize));
      const encoded = encoder.encodeBuffer(slice);
      if (encoded.length > 0) {
        const copy = new Uint8Array(encoded);
        sliceParts.push(copy);
        totalRawBytes += copy.length;
      }
      blocksSinceYield += 1;
      if (blocksSinceYield >= 160) {
        blocksSinceYield = 0;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (sliceParts.length > 0) {
      let chunkLen = 0;
      for (const p of sliceParts) chunkLen += p.length;
      const mergedSlice = new Uint8Array(chunkLen);
      let cursor = 0;
      for (const p of sliceParts) {
        mergedSlice.set(p, cursor);
        cursor += p.length;
      }
      mp3Parts.push(mergedSlice);
    }
    // Yield thread between chunks on multi-hour 6:59:00 encodes
    await new Promise((r) => setTimeout(r, 0));
  });

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    const flushCopy = new Uint8Array(flushed);
    mp3Parts.push(flushCopy);
    totalRawBytes += flushCopy.length;
  }

  let exactLocked = false;
  const finalParts: BlobPart[] = [];
  if (exactByteLock && targetSizeBytes && totalRawBytes <= targetSizeBytes) {
    if (totalRawBytes === targetSizeBytes) {
      exactLocked = true;
      finalParts.push(...mp3Parts);
    } else if (targetSizeBytes - totalRawBytes >= 10) {
      const padNeeded = targetSizeBytes - totalRawBytes;
      const id3Header = buildId3v2PaddingHeader(Math.min(padNeeded, 10 + 0x0fffffff));
      if (id3Header && padNeeded <= 10 + 0x0fffffff) {
        finalParts.push(id3Header, ...mp3Parts);
        exactLocked = true;
      } else {
        // Beyond 256 MiB ID3v2 synchsafe header cap, stream raw MP3 + trailing null pad
        finalParts.push(...mp3Parts);
        const tailPad = new Uint8Array(Math.min(padNeeded, 4 * 1024 * 1024));
        let rem = padNeeded;
        while (rem > 0) {
          const take = Math.min(rem, tailPad.length);
          finalParts.push(take === tailPad.length ? tailPad : tailPad.subarray(0, take));
          rem -= take;
        }
        exactLocked = true;
      }
    } else {
      finalParts.push(...mp3Parts);
    }
  } else {
    finalParts.push(...mp3Parts);
  }

  const mp3Blob = new Blob(finalParts, { type: 'audio/mpeg' });
  return {
    mp3Blob,
    bitrateKbps: plan.kbps,
    sampleRate: plan.sampleRate,
    actualBytes: mp3Blob.size,
    exactLocked,
  };
}

export async function encodeAudioBufferToFixedSizeWav(
  input: AudioBuffer | RenderedAudioResult,
  options: FixedSizeAudioOptions = {}
): Promise<EncodedFixedWavResult> {
  const { targetSizeBytes, exactByteLock = false } = options;
  const durationSec = isRenderedAudioResult(input) ? input.durationSec : input.duration;
  const baseRate = isRenderedAudioResult(input)
    ? (input.sampleRate ?? input.audioBuffer.sampleRate ?? 24000)
    : input.sampleRate;

  let chosenRate = baseRate;
  if (targetSizeBytes && targetSizeBytes > 0) {
    const candidates = [24000, 22050, 16000, 12000, 8000];
    chosenRate = 8000;
    for (const sr of candidates) {
      const estSize = 44 + Math.ceil(durationSec * sr) * 2;
      if (estSize <= targetSizeBytes) {
        chosenRate = sr;
        break;
      }
    }
  }

  const pcmSlices: LongFormAudioSlice[] = [];
  let totalDataBytes = 0;
  let runningSec = 0;

  await streamRenderedAudioFloat32Chunks(input, chosenRate, async (floats) => {
    const pcmBytes = float32ToInt16PcmBytes(floats);
    const sliceDur = floats.length / chosenRate;
    pcmSlices.push({
      startSec: runningSec,
      durationSec: sliceDur,
      sampleRate: chosenRate,
      pcmInt16Blob: new Blob([pcmBytes]),
    });
    totalDataBytes += pcmBytes.byteLength;
    runningSec += sliceDur;
    await new Promise((r) => setTimeout(r, 0));
  });

  const rawWavSize = 44 + totalDataBytes;
  let junkPayloadLen = 0;
  if (exactByteLock && targetSizeBytes && rawWavSize <= targetSizeBytes - 8) {
    const diff = targetSizeBytes - rawWavSize;
    junkPayloadLen = diff - 8;
    if (junkPayloadLen % 2 === 1 && junkPayloadLen > 0) {
      junkPayloadLen -= 1;
    }
  }

  const wavBlob = buildWavBlobFromPcmSlices(pcmSlices, chosenRate, junkPayloadLen);
  const exactLocked = Boolean(targetSizeBytes && wavBlob.size === targetSizeBytes);

  return {
    wavBlob,
    sampleRate: chosenRate,
    actualBytes: wavBlob.size,
    exactLocked,
  };
}

