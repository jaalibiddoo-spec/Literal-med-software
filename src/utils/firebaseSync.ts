import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type {
  DailyBookCheckpointDraft,
  DocumentProject,
  GeneratedBook,
  GeneratedChapter,
  LexiconEntry,
  PublicShareBlock,
  PublicShareRecord,
} from '../types/studio';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseNetworkError,
} from './firebaseClient';
import { sanitizeSafeHttpUrl } from './citationEngine';

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampStr(raw: string | undefined, maxLen: number): string {
  return (raw ?? '').slice(0, maxLen);
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMsg = error instanceof Error ? error.message : String(error ?? '');
  if (code === 'auth/network-request-failed' || isFirebaseNetworkError(error)) {
    return 'Unable to reach Google Sign-In or Cloud Sync right now. Please check your internet connection, VPN, or browser ad-blocker, then try again. Your local studio files remain safe on this device.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not yet listed in Firebase Authorized Domains.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return '';
  }
  return rawMsg || 'Google Sign-In failed.';
}

export async function signInWithGooglePopup(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    const friendly = formatFirebaseAuthError(error);
    if (friendly) {
      throw new Error(friendly);
    }
    throw error;
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb, (error) => {
    if (isFirebaseNetworkError(error)) {
      console.warn('Auth state refresh deferred due to temporary network outage.');
    } else {
      console.warn('Auth observer error:', error);
    }
    cb(null);
  });
}

export async function syncProjectToCloud(uid: string, project: DocumentProject): Promise<void> {
  const safeId = sanitizeId(project.id, 'proj');
  const docPath = `users/${uid}/projects/${safeId}`;
  const ref = doc(db, 'users', uid, 'projects', safeId);

  const compactSegments = project.segments.slice(0, 250).map((seg, idx) => ({
    id: clampStr(seg.id || `seg_${idx}`, 64),
    index: idx,
    heading: clampStr(seg.heading, 200),
    text: clampStr(seg.text, 2400),
    language: seg.language,
    confidence: Number(seg.confidence || 0.9),
    phoneticText: clampStr(seg.phoneticText, 2400),
    wordCount: Number(seg.wordCount || 1),
    estimatedDurationSec: Number(seg.estimatedDurationSec || 2.5),
  }));

  const basePayload = {
    ownerId: uid,
    title: clampStr(project.title || 'Untitled Project', 240),
    sourceFileName: clampStr(project.sourceFileName || 'project.txt', 200),
    sourceFormat: project.sourceFormat,
    primaryLanguage: project.primaryLanguage,
    segments: compactSegments,
    ...(project.characterCast && project.characterCast.length > 0
      ? {
          characterCast: project.characterCast.slice(0, 25).map((c) => ({
            id: clampStr(c.id, 64),
            name: clampStr(c.name, 80),
            gender: c.gender,
            ageGroup: c.ageGroup,
            voiceName: c.voiceName,
          })),
        }
      : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...basePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

function isMissingIndexError(err: unknown): boolean {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'failed-precondition' || /requires an index/i.test(msg);
}

export async function fetchCloudProjects(uid: string): Promise<DocumentProject[]> {
  const colPath = `users/${uid}/projects`;
  const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): DocumentProject => {
    const data = d.data();
    return {
      id: d.id,
      title: String(data.title ?? 'Synced Project'),
      sourceFileName: String(data.sourceFileName ?? 'synced.txt'),
      sourceFileSize: 0,
      sourceFormat: (data.sourceFormat as DocumentProject['sourceFormat']) ?? 'manual',
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
      primaryLanguage: (data.primaryLanguage as DocumentProject['primaryLanguage']) ?? 'om',
      segments: Array.isArray(data.segments) ? (data.segments as DocumentProject['segments']) : [],
      characterCast: Array.isArray(data.characterCast)
        ? (data.characterCast as DocumentProject['characterCast'])
        : undefined,
    };
  };

  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDoc);
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackQ = query(
          collection(db, 'users', uid, 'projects'),
          where('ownerId', '==', uid),
          limit(30)
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map(mapDoc)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, colPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

function sanitizeChapterForFirestore(
  uid: string,
  parentId: string,
  ch: GeneratedChapter
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    parentId,
    chapterNumber: Math.max(1, Math.min(200, Number(ch.chapterNumber || 1))),
    chapterTitle: clampStr(ch.chapterTitle || `Chapter ${ch.chapterNumber || 1}`, 240),
    targetPagesForChapter: Math.max(1, Math.min(50, Number(ch.targetPagesForChapter || 2))),
    continuitySummary: clampStr(ch.continuitySummary, 2400),
    sections: (ch.sections ?? []).slice(0, 40).map((sec) => ({
      heading: clampStr(sec.heading, 200),
      paragraphs: (sec.paragraphs ?? []).slice(0, 40).map((p) => clampStr(p, 4000)),
    })),
  };

  if (ch.settingCue?.trim()) {
    payload.settingCue = clampStr(ch.settingCue.trim(), 400);
  }
  if (ch.narrativeArcBeat?.trim()) {
    payload.narrativeArcBeat = clampStr(ch.narrativeArcBeat.trim(), 300);
  }
  if (ch.epigraph && ch.epigraph.quote?.trim()) {
    payload.epigraph = {
      quote: clampStr(ch.epigraph.quote.trim(), 600),
      ...(ch.epigraph.attribution?.trim()
        ? { attribution: clampStr(ch.epigraph.attribution.trim(), 200) }
        : {}),
    };
  }
  if (Array.isArray(ch.disciplineInsights) && ch.disciplineInsights.length > 0) {
    payload.disciplineInsights = ch.disciplineInsights.slice(0, 10).map((d) => ({
      discipline: clampStr(d.discipline, 80),
      conceptName: clampStr(d.conceptName, 160),
      ...(d.keyThinkerOrTheory
        ? { keyThinkerOrTheory: clampStr(d.keyThinkerOrTheory, 160) }
        : {}),
      explanation: clampStr(d.explanation, 1500),
      practicalApplication: clampStr(d.practicalApplication, 1200),
    }));
  }
  if (ch.caseStudy && ch.caseStudy.scenario?.trim()) {
    payload.caseStudy = {
      title: clampStr(ch.caseStudy.title || 'Case Study', 200),
      scenario: clampStr(ch.caseStudy.scenario, 2400),
      interdisciplinaryAnalysis: clampStr(ch.caseStudy.interdisciplinaryAnalysis, 2400),
    };
  }
  if (ch.actionProtocol && (ch.actionProtocol.pillarTitle || ch.actionProtocol.steps?.length)) {
    payload.actionProtocol = {
      pillarTitle: clampStr(ch.actionProtocol.pillarTitle || 'Mastery Protocol', 200),
      steps: (ch.actionProtocol.steps ?? []).slice(0, 12).map((s) => clampStr(s, 500)),
      socraticQuestion: clampStr(ch.actionProtocol.socraticQuestion, 600),
    };
  }
  if (Array.isArray(ch.culturalNotes) && ch.culturalNotes.length > 0) {
    payload.culturalNotes = ch.culturalNotes.slice(0, 25).map((n) => ({
      term: clampStr(n.term, 120),
      meaning: clampStr(n.meaning, 600),
    }));
  }
  if (ch.evidencePack && typeof ch.evidencePack === 'object') {
    const ep = ch.evidencePack;
    payload.evidencePack = {
      searchGrounded: Boolean(ep.searchGrounded),
      ...(ep.groundedAtIso ? { groundedAtIso: clampStr(ep.groundedAtIso, 48) } : {}),
      claims: (ep.claims ?? []).slice(0, 8).map((c) => ({
        claim: clampStr(c.claim, 420),
        status:
          c.status === 'supported' || c.status === 'contested' ? c.status : 'conceptual',
        evidenceSummary: clampStr(c.evidenceSummary, 600),
      })),
      counterArguments: (ep.counterArguments ?? []).slice(0, 6).map((s) => clampStr(s, 500)),
      limitations: (ep.limitations ?? []).slice(0, 6).map((s) => clampStr(s, 500)),
      sources: (ep.sources ?? []).slice(0, 14).map((s) => {
        const safeUrl = sanitizeSafeHttpUrl(s.url);
        return {
          id: clampStr(s.id || 'src', 64),
          title: clampStr(s.title, 260),
          ...(s.authors ? { authors: clampStr(s.authors, 180) } : {}),
          ...(s.year ? { year: clampStr(s.year, 16) } : {}),
          ...(s.publisherOrVenue ? { publisherOrVenue: clampStr(s.publisherOrVenue, 180) } : {}),
          ...(safeUrl ? { url: clampStr(safeUrl, 800) } : {}),
          sourceType: s.sourceType || 'web',
          verifiedBySearch: Boolean(s.verifiedBySearch && safeUrl),
          ...(s.chapterNumber ? { chapterNumber: Number(s.chapterNumber) } : {}),
          ...(Array.isArray(s.citedInChapters)
            ? { citedInChapters: s.citedInChapters.slice(0, 50).map((n) => Number(n)) }
            : {}),
          confidence: s.confidence || 'moderate',
        };
      }),
    };
  }
  return payload;
}

function mapChapterDocToGeneratedChapter(data: Record<string, unknown>): GeneratedChapter {
  return {
    chapterNumber: Number(data.chapterNumber ?? 1),
    chapterTitle: String(data.chapterTitle ?? 'Chapter'),
    targetPagesForChapter: Number(data.targetPagesForChapter ?? 2),
    continuitySummary: String(data.continuitySummary ?? ''),
    ...(data.settingCue ? { settingCue: String(data.settingCue) } : {}),
    ...(data.narrativeArcBeat ? { narrativeArcBeat: String(data.narrativeArcBeat) } : {}),
    ...(data.epigraph && typeof data.epigraph === 'object'
      ? { epigraph: data.epigraph as GeneratedChapter['epigraph'] }
      : {}),
    sections: Array.isArray(data.sections)
      ? (data.sections as GeneratedChapter['sections'])
      : [],
    ...(Array.isArray(data.disciplineInsights)
      ? { disciplineInsights: data.disciplineInsights as GeneratedChapter['disciplineInsights'] }
      : {}),
    ...(data.caseStudy && typeof data.caseStudy === 'object'
      ? { caseStudy: data.caseStudy as GeneratedChapter['caseStudy'] }
      : {}),
    ...(data.actionProtocol && typeof data.actionProtocol === 'object'
      ? { actionProtocol: data.actionProtocol as GeneratedChapter['actionProtocol'] }
      : {}),
    ...(Array.isArray(data.culturalNotes)
      ? { culturalNotes: data.culturalNotes as GeneratedChapter['culturalNotes'] }
      : {}),
    ...(data.evidencePack && typeof data.evidencePack === 'object'
      ? { evidencePack: data.evidencePack as GeneratedChapter['evidencePack'] }
      : {}),
  };
}

export async function syncBookToCloud(uid: string, book: GeneratedBook): Promise<void> {
  const safeId = sanitizeId(book.id, 'book');
  const docPath = `users/${uid}/books/${safeId}`;
  const ref = doc(db, 'users', uid, 'books', safeId);

  const useSubcollection =
    book.chapters.length > 10 ||
    Boolean(book.dailyEditionDateKey) ||
    (Array.isArray(book.bibliography) && book.bibliography.length > 0) ||
    book.chapters.some(
      (ch) =>
        (ch.disciplineInsights?.length ?? 0) > 0 ||
        Boolean(ch.caseStudy) ||
        Boolean(ch.actionProtocol) ||
        Boolean(ch.evidencePack)
    );

  const compactChapters = useSubcollection
    ? []
    : book.chapters.slice(0, 40).map((ch) => ({
        chapterNumber: Number(ch.chapterNumber),
        chapterTitle: clampStr(ch.chapterTitle, 200),
        targetPagesForChapter: Number(ch.targetPagesForChapter || 2),
        continuitySummary: clampStr(ch.continuitySummary, 600),
        sections: ch.sections.slice(0, 20).map((sec) => ({
          heading: clampStr(sec.heading, 200),
          paragraphs: sec.paragraphs.slice(0, 30).map((p) => clampStr(p, 2400)),
        })),
      }));

  const basePayload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(book.title || 'Untitled Book', 240),
    subtitle: clampStr(book.subtitle, 360),
    synopsis: clampStr(book.synopsis, 2400),
    language: book.language,
    genre: clampStr(book.genre || 'Literary Fiction', 120),
    targetPages: Math.max(1, Math.min(500, Number(book.targetPages || 10))),
    provider: book.provider,
    chapters: compactChapters,
    storageMode: useSubcollection ? 'subcollection' : 'inline',
    chapterCount: Math.max(0, Math.min(200, book.chapters.length)),
    ...(book.narrativePov ? { narrativePov: clampStr(book.narrativePov, 80) } : {}),
    ...(book.tone ? { tone: clampStr(book.tone, 80) } : {}),
    ...(book.formatStyle ? { formatStyle: clampStr(book.formatStyle, 80) } : {}),
    ...(book.literaryRegister ? { literaryRegister: clampStr(book.literaryRegister, 80) } : {}),
    ...(book.literaryDepth ? { literaryDepth: clampStr(book.literaryDepth, 80) } : {}),
    ...(book.themesOrMotifs ? { themesOrMotifs: clampStr(book.themesOrMotifs, 600) } : {}),
    ...(typeof book.personalDevTrack === 'boolean'
      ? { personalDevTrack: book.personalDevTrack }
      : {}),
    ...(Array.isArray(book.disciplinesIncluded) && book.disciplinesIncluded.length > 0
      ? {
          disciplinesIncluded: book.disciplinesIncluded
            .slice(0, 10)
            .map((d) => clampStr(String(d), 40)),
        }
      : {}),
    ...(book.citationStyle ? { citationStyle: book.citationStyle } : {}),
    ...(typeof book.evidenceGroundingEnabled === 'boolean'
      ? { evidenceGroundingEnabled: book.evidenceGroundingEnabled }
      : {}),
    ...(Array.isArray(book.bibliography) && book.bibliography.length > 0
      ? {
          bibliography: book.bibliography.slice(0, 150).map((s) => {
            const safeUrl = sanitizeSafeHttpUrl(s.url);
            return {
              id: clampStr(s.id || 'src', 64),
              title: clampStr(s.title, 260),
              ...(s.authors ? { authors: clampStr(s.authors, 180) } : {}),
              ...(s.year ? { year: clampStr(s.year, 16) } : {}),
              ...(s.publisherOrVenue
                ? { publisherOrVenue: clampStr(s.publisherOrVenue, 180) }
                : {}),
              ...(safeUrl ? { url: clampStr(safeUrl, 800) } : {}),
              sourceType: s.sourceType || 'web',
              verifiedBySearch: Boolean(s.verifiedBySearch && safeUrl),
              ...(Array.isArray(s.citedInChapters)
                ? { citedInChapters: s.citedInChapters.slice(0, 50).map((n) => Number(n)) }
                : {}),
              confidence: s.confidence || 'moderate',
            };
          }),
        }
      : {}),
    ...(book.dailyEditionDateKey
      ? { dailyEditionDateKey: sanitizeId(book.dailyEditionDateKey, 'daily').slice(0, 32) }
      : {}),
    ...(book.dailyEditionTrack ? { dailyEditionTrack: book.dailyEditionTrack } : {}),
    ...(book.characterCast && book.characterCast.length > 0
      ? {
          characterCast: book.characterCast.slice(0, 25).map((c) => ({
            id: clampStr(c.id, 64),
            name: clampStr(c.name, 80),
            gender: c.gender,
            ageGroup: c.ageGroup,
            voiceName: c.voiceName,
          })),
        }
      : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...basePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (useSubcollection && book.chapters.length > 0) {
      const chaptersToWrite = book.chapters.slice(0, 200);
      const BATCH_LIMIT = 40;
      for (let start = 0; start < chaptersToWrite.length; start += BATCH_LIMIT) {
        const chunk = chaptersToWrite.slice(start, start + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const ch of chunk) {
          const chId = `ch_${Math.max(1, Number(ch.chapterNumber || 1))}`;
          const chRef = doc(db, 'users', uid, 'books', safeId, 'chapters', chId);
          batch.set(chRef, {
            ...sanitizeChapterForFirestore(uid, safeId, ch),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

async function fetchBookChaptersSubcollection(
  uid: string,
  bookId: string
): Promise<GeneratedChapter[]> {
  const chColPath = `users/${uid}/books/${bookId}/chapters`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books', bookId, 'chapters'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapChapterDocToGeneratedChapter(d.data()))
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chColPath);
  }
}

export async function fetchCloudBooks(uid: string): Promise<GeneratedBook[]> {
  const colPath = `users/${uid}/books`;
  const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): GeneratedBook => {
    const data = d.data();
    return {
      id: d.id,
      promptInput: String(data.title ?? ''),
      title: String(data.title ?? 'Synced Book'),
      subtitle: String(data.subtitle ?? ''),
      synopsis: String(data.synopsis ?? ''),
      language: (data.language as GeneratedBook['language']) ?? 'om',
      genre: String(data.genre ?? 'Fiction'),
      targetPages: Number(data.targetPages ?? 10),
      provider: (data.provider as GeneratedBook['provider']) ?? 'gemini-free',
      chapters: Array.isArray(data.chapters) ? (data.chapters as GeneratedBook['chapters']) : [],
      ...(data.narrativePov ? { narrativePov: String(data.narrativePov) } : {}),
      ...(data.tone ? { tone: String(data.tone) } : {}),
      ...(data.formatStyle
        ? { formatStyle: data.formatStyle as GeneratedBook['formatStyle'] }
        : {}),
      ...(data.literaryRegister
        ? { literaryRegister: data.literaryRegister as GeneratedBook['literaryRegister'] }
        : {}),
      ...(data.literaryDepth
        ? { literaryDepth: data.literaryDepth as GeneratedBook['literaryDepth'] }
        : {}),
      ...(data.themesOrMotifs ? { themesOrMotifs: String(data.themesOrMotifs) } : {}),
      ...(typeof data.personalDevTrack === 'boolean'
        ? { personalDevTrack: data.personalDevTrack }
        : {}),
      ...(Array.isArray(data.disciplinesIncluded)
        ? { disciplinesIncluded: data.disciplinesIncluded as GeneratedBook['disciplinesIncluded'] }
        : {}),
      ...(data.citationStyle
        ? { citationStyle: data.citationStyle as GeneratedBook['citationStyle'] }
        : {}),
      ...(typeof data.evidenceGroundingEnabled === 'boolean'
        ? { evidenceGroundingEnabled: data.evidenceGroundingEnabled }
        : {}),
      ...(Array.isArray(data.bibliography)
        ? { bibliography: data.bibliography as GeneratedBook['bibliography'] }
        : {}),
      ...(data.dailyEditionDateKey
        ? { dailyEditionDateKey: String(data.dailyEditionDateKey) }
        : {}),
      ...(data.dailyEditionTrack
        ? { dailyEditionTrack: data.dailyEditionTrack as GeneratedBook['dailyEditionTrack'] }
        : {}),
      characterCast: Array.isArray(data.characterCast)
        ? (data.characterCast as GeneratedBook['characterCast'])
        : undefined,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
  };

  let books: Array<{ book: GeneratedBook; needsSubcollection: boolean }> = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'books'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    books = snap.docs.map((d) => {
      const data = d.data();
      return {
        book: mapDoc(d),
        needsSubcollection:
          data.storageMode === 'subcollection' ||
          (!Array.isArray(data.chapters) || data.chapters.length === 0),
      };
    });
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackQ = query(
          collection(db, 'users', uid, 'books'),
          where('ownerId', '==', uid),
          limit(25)
        );
        const snap = await getDocs(fallbackQ);
        books = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              book: mapDoc(d),
              needsSubcollection:
                data.storageMode === 'subcollection' ||
                (!Array.isArray(data.chapters) || data.chapters.length === 0),
            };
          })
          .sort((a, b) => b.book.updatedAt.localeCompare(a.book.updatedAt));
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, colPath);
      }
    } else {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  }

  return Promise.all(
    books.map(async ({ book, needsSubcollection }) => {
      if (!needsSubcollection) return book;
      try {
        const subChapters = await fetchBookChaptersSubcollection(uid, book.id);
        return subChapters.length > 0 ? { ...book, chapters: subChapters } : book;
      } catch {
        return book;
      }
    })
  );
}

export async function syncDailyCheckpointToCloud(
  uid: string,
  draft: DailyBookCheckpointDraft,
  previouslySyncedChapterCount = 0
): Promise<number> {
  const safeDateKey = sanitizeId(draft.dateKey, 'daily').slice(0, 32);
  const docPath = `users/${uid}/daily_checkpoints/${safeDateKey}`;
  const ref = doc(db, 'users', uid, 'daily_checkpoints', safeDateKey);

  const compactPlanned = (draft.plannedChapters ?? []).slice(0, 120).map((p) => ({
    chapterNumber: Number(p.chapterNumber || 1),
    chapterTitle: clampStr(p.chapterTitle || 'Chapter', 200),
    summary: clampStr(p.summary, 600),
    ...(p.narrativeArcBeat ? { narrativeArcBeat: clampStr(p.narrativeArcBeat, 200) } : {}),
    ...(p.settingCue ? { settingCue: clampStr(p.settingCue, 240) } : {}),
    ...(p.epigraphPrompt ? { epigraphPrompt: clampStr(p.epigraphPrompt, 240) } : {}),
    targetPagesForChapter: Math.max(1, Math.min(50, Number(p.targetPagesForChapter || 8))),
    sections: (p.sections ?? []).slice(0, 16).map((s) => clampStr(s, 180)),
  }));

  const payload: Record<string, unknown> = {
    ownerId: uid,
    dateKey: safeDateKey,
    blueprintSeedId: clampStr(draft.blueprintSeedId || 'daily-seed', 120),
    resolvedTrack: draft.resolvedTrack,
    language: draft.language,
    targetPages: Math.max(1, Math.min(500, Number(draft.targetPages || 220))),
    title: clampStr(draft.title, 240),
    subtitle: clampStr(draft.subtitle, 360),
    synopsis: clampStr(draft.synopsis, 2400),
    previousSummary: clampStr(draft.previousSummary, 2400),
    plannedPagesSoFar: Math.max(0, Math.min(1500, Number(draft.plannedPagesSoFar || 0))),
    completedCount: Math.max(0, Math.min(200, draft.completedChapters.length)),
    volumeNumber: Math.max(0, Math.min(30, Number(draft.volumeNumber || 0))),
    status: draft.status === 'completed' ? 'completed' : 'in_progress',
    plannedChapters: compactPlanned,
    ...(draft.characterCast && draft.characterCast.length > 0
      ? {
          characterCast: draft.characterCast.slice(0, 25).map((c) => ({
            id: clampStr(c.id, 64),
            name: clampStr(c.name, 80),
            gender: c.gender,
            ageGroup: c.ageGroup,
            voiceName: c.voiceName,
          })),
        }
      : {}),
    ...(draft.publishedBookId ? { publishedBookId: sanitizeId(draft.publishedBookId, 'book') } : {}),
    ...(draft.publishedShareId
      ? { publishedShareId: sanitizeId(draft.publishedShareId, 'share') }
      : {}),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      // Obey terminal state locking: delete and recreate only if starting a fresh forced run
      if (existingData.status === 'completed' && payload.status === 'in_progress') {
        await deleteCloudDailyCheckpoint(uid, safeDateKey);
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (existingData.status !== 'completed') {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const startIdx = Math.max(0, previouslySyncedChapterCount);
    const chaptersToPersist =
      startIdx < draft.completedChapters.length
        ? draft.completedChapters.slice(startIdx, 200)
        : [];
    if (chaptersToPersist.length > 0) {
      const BATCH_LIMIT = 40;
      for (let i = 0; i < chaptersToPersist.length; i += BATCH_LIMIT) {
        const chunk = chaptersToPersist.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const ch of chunk) {
          const chId = `ch_${Math.max(1, Number(ch.chapterNumber || 1))}`;
          const chRef = doc(db, 'users', uid, 'daily_checkpoints', safeDateKey, 'chapters', chId);
          batch.set(chRef, {
            ...sanitizeChapterForFirestore(uid, safeDateKey, ch),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
    return draft.completedChapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function markCloudDailyCheckpointCompleted(
  uid: string,
  dateKey: string,
  publishedBookId: string,
  publishedShareId?: string
): Promise<void> {
  const safeDateKey = sanitizeId(dateKey, 'daily').slice(0, 32);
  const docPath = `users/${uid}/daily_checkpoints/${safeDateKey}`;
  const ref = doc(db, 'users', uid, 'daily_checkpoints', safeDateKey);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (snap.data().status === 'completed') return;
    await updateDoc(ref, {
      status: 'completed',
      publishedBookId: sanitizeId(publishedBookId, 'book'),
      ...(publishedShareId
        ? { publishedShareId: sanitizeId(publishedShareId, 'share') }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function fetchCloudDailyCheckpoint(
  uid: string,
  dateKey: string
): Promise<DailyBookCheckpointDraft | null> {
  const safeDateKey = sanitizeId(dateKey, 'daily').slice(0, 32);
  const docPath = `users/${uid}/daily_checkpoints/${safeDateKey}`;
  const ref = doc(db, 'users', uid, 'daily_checkpoints', safeDateKey);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();

    const chCol = query(
      collection(db, 'users', uid, 'daily_checkpoints', safeDateKey, 'chapters'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const chSnap = await getDocs(chCol);
    const completedChapters = chSnap.docs
      .map((d) => mapChapterDocToGeneratedChapter(d.data()))
      .sort((a, b) => a.chapterNumber - b.chapterNumber);

    return {
      dateKey: String(data.dateKey ?? safeDateKey),
      blueprintSeedId: String(data.blueprintSeedId ?? ''),
      resolvedTrack: (data.resolvedTrack as DailyBookCheckpointDraft['resolvedTrack']) ?? 'alternating',
      language: (data.language as DailyBookCheckpointDraft['language']) ?? 'om',
      targetPages: Number(data.targetPages ?? 220),
      title: String(data.title ?? ''),
      subtitle: String(data.subtitle ?? ''),
      synopsis: String(data.synopsis ?? ''),
      characterCast: Array.isArray(data.characterCast)
        ? (data.characterCast as DailyBookCheckpointDraft['characterCast'])
        : undefined,
      plannedChapters: Array.isArray(data.plannedChapters)
        ? (data.plannedChapters as DailyBookCheckpointDraft['plannedChapters'])
        : [],
      completedChapters,
      previousSummary: String(data.previousSummary ?? ''),
      plannedPagesSoFar: Number(data.plannedPagesSoFar ?? 0),
      volumeNumber: Number(data.volumeNumber ?? 0),
      status: data.status === 'completed' ? 'completed' : 'in_progress',
      publishedBookId: data.publishedBookId ? String(data.publishedBookId) : undefined,
      publishedShareId: data.publishedShareId ? String(data.publishedShareId) : undefined,
      updatedAtIso: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function deleteCloudDailyCheckpoint(
  uid: string,
  dateKey: string
): Promise<void> {
  const safeDateKey = sanitizeId(dateKey, 'daily').slice(0, 32);
  const docPath = `users/${uid}/daily_checkpoints/${safeDateKey}`;
  try {
    const chQ = query(
      collection(db, 'users', uid, 'daily_checkpoints', safeDateKey, 'chapters'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const chSnap = await getDocs(chQ);
    if (!chSnap.empty) {
      const BATCH_LIMIT = 40;
      for (let i = 0; i < chSnap.docs.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        for (const d of chSnap.docs.slice(i, i + BATCH_LIMIT)) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, 'users', uid, 'daily_checkpoints', safeDateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncLexiconEntryToCloud(uid: string, entry: LexiconEntry): Promise<void> {
  const safeId = sanitizeId(entry.id, 'lex');
  const docPath = `users/${uid}/lexicon/${safeId}`;
  const ref = doc(db, 'users', uid, 'lexicon', safeId);

  const payload = {
    ownerId: uid,
    term: clampStr(entry.term, 120),
    phonetic: clampStr(entry.phonetic, 180),
    language: entry.language,
    ...(entry.notes ? { notes: clampStr(entry.notes, 240) } : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function fetchCloudLexicon(uid: string): Promise<LexiconEntry[]> {
  const colPath = `users/${uid}/lexicon`;
  try {
    const q = query(
      collection(db, 'users', uid, 'lexicon'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        term: String(data.term ?? ''),
        phonetic: String(data.phonetic ?? ''),
        language: data.language ?? 'om',
        notes: data.notes ? String(data.notes) : undefined,
      } as LexiconEntry;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudLexiconEntry(uid: string, entryId: string): Promise<void> {
  const safeId = sanitizeId(entryId, 'lex');
  const docPath = `users/${uid}/lexicon/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'lexicon', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function publishPublicShare(params: {
  uid: string;
  authorName: string;
  kind: 'book' | 'project';
  sourceId: string;
  title: string;
  subtitle: string;
  summary: string;
  language: PublicShareRecord['language'];
  genre: string;
  contentBlocks: PublicShareBlock[];
}): Promise<string> {
  const shareId = sanitizeId(`pub_${params.uid.slice(0, 10)}_${params.sourceId}`, 'share');
  const docPath = `public_shares/${shareId}`;
  const ref = doc(db, 'public_shares', shareId);

  const boundedBlocks = params.contentBlocks
    .filter((b) => b.text.trim().length > 0)
    .slice(0, 150)
    .map((b) => ({
      ...(b.heading ? { heading: clampStr(b.heading, 200) } : {}),
      text: clampStr(b.text.trim(), 2400),
    }));

  if (boundedBlocks.length === 0) {
    boundedBlocks.push({ text: clampStr(params.title || 'Shared Edition', 240) });
  }

  const payload = {
    ownerId: params.uid,
    authorName: clampStr(params.authorName.trim() || 'Community Author', 100),
    kind: params.kind,
    title: clampStr(params.title.trim() || 'Untitled Share', 240),
    subtitle: clampStr(params.subtitle, 360),
    summary: clampStr(params.summary, 1200),
    language: params.language,
    genre: clampStr(params.genre || 'Cultural Heritage', 120),
    isPublic: true,
    contentBlocks: boundedBlocks,
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return shareId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function listPublicShares(maxItems = 24): Promise<PublicShareRecord[]> {
  const colPath = 'public_shares';
  const clampedLimit = Math.min(50, maxItems);
  const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): PublicShareRecord => {
    const data = d.data();
    return {
      id: d.id,
      ownerId: String(data.ownerId ?? ''),
      authorName: String(data.authorName ?? 'Community Author'),
      kind: data.kind === 'book' ? 'book' : 'project',
      title: String(data.title ?? 'Shared Story'),
      subtitle: String(data.subtitle ?? ''),
      summary: String(data.summary ?? ''),
      language: (data.language as PublicShareRecord['language']) ?? 'om',
      genre: String(data.genre ?? 'Heritage'),
      isPublic: Boolean(data.isPublic),
      contentBlocks: Array.isArray(data.contentBlocks)
        ? (data.contentBlocks as PublicShareRecord['contentBlocks'])
        : [],
      createdAtIso: timestampToIso(data.createdAt),
      updatedAtIso: timestampToIso(data.updatedAt),
    };
  };

  try {
    const q = query(
      collection(db, 'public_shares'),
      where('isPublic', '==', true),
      orderBy('updatedAt', 'desc'),
      limit(clampedLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDoc);
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackQ = query(
          collection(db, 'public_shares'),
          where('isPublic', '==', true),
          limit(clampedLimit)
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map(mapDoc)
          .sort((a, b) => (b.updatedAtIso ?? '').localeCompare(a.updatedAtIso ?? ''));
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, colPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function getPublicShareById(shareId: string): Promise<PublicShareRecord | null> {
  const safeId = sanitizeId(shareId, 'share');
  const docPath = `public_shares/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'public_shares', safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      ownerId: String(data.ownerId ?? ''),
      authorName: String(data.authorName ?? 'Community Author'),
      kind: data.kind === 'book' ? 'book' : 'project',
      title: String(data.title ?? 'Shared Story'),
      subtitle: String(data.subtitle ?? ''),
      summary: String(data.summary ?? ''),
      language: data.language ?? 'om',
      genre: String(data.genre ?? 'Heritage'),
      isPublic: Boolean(data.isPublic),
      contentBlocks: Array.isArray(data.contentBlocks) ? data.contentBlocks : [],
      createdAtIso: timestampToIso(data.createdAt),
      updatedAtIso: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function deletePublicShareById(shareId: string): Promise<void> {
  const safeId = sanitizeId(shareId, 'share');
  const docPath = `public_shares/${safeId}`;
  try {
    await deleteDoc(doc(db, 'public_shares', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncNarratorVideoMetaToCloud(
  userId: string,
  meta: import('../types/studio').NarratorVideoMeta
): Promise<void> {
  const safeUser = sanitizeId(userId, 'user');
  const safeId = sanitizeId(meta.id, 'nv');
  const docPath = `users/${safeUser}/narrator_videos/${safeId}`;
  const docRef = doc(db, 'users', safeUser, 'narrator_videos', safeId);

  const clampStr = (val: string | undefined, max: number, fallback = '') =>
    (val ?? fallback).trim().slice(0, max);

  const validLanguages = new Set(['om', 'am', 'ti', 'sid', 'wal', 'aa', 'en']);
  const language = validLanguages.has(meta.language) ? meta.language : 'om';
  const narratorPersona =
    meta.narratorPersona === 'female-birraa' ? 'female-birraa' : 'male-odaa';
  const aspectRatio = meta.aspectRatio === '9:16' ? '9:16' : '16:9';

  const baseFields: Record<string, unknown> = {
    title: clampStr(meta.title, 200, 'Afaan Oromoo Narrator Video'),
    scriptPreview: clampStr(meta.scriptPreview, 1200, ''),
    narratorPersona,
    voiceName: clampStr(meta.voiceName, 60, 'Charon'),
    language,
    aspectRatio,
    mimeType: clampStr(meta.mimeType, 80, 'video/webm'),
    fileName: clampStr(meta.fileName, 200, 'oromo-narrator.webm'),
    sizeBytes: Math.max(0, Math.min(500_000_000, Math.round(Number(meta.sizeBytes) || 0))),
    durationSec: Math.max(0, Math.min(14400, Number(meta.durationSec) || 0)),
    updatedAt: serverTimestamp(),
  };

  if (meta.sourceBookId) {
    baseFields.sourceBookId = clampStr(meta.sourceBookId, 128);
  }
  if (meta.sourceBookTitle) {
    baseFields.sourceBookTitle = clampStr(meta.sourceBookTitle, 240);
  }
  if (typeof meta.chapterNumber === 'number' && Number.isFinite(meta.chapterNumber)) {
    baseFields.chapterNumber = Math.max(1, Math.min(5000, Math.round(meta.chapterNumber)));
  }

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, baseFields);
    } else {
      await setDoc(docRef, {
        ...baseFields,
        ownerId: safeUser,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function fetchCloudNarratorVideos(
  userId: string,
  maxItems = 50
): Promise<import('../types/studio').NarratorVideoMeta[]> {
  const safeUser = sanitizeId(userId, 'user');
  const colPath = `users/${safeUser}/narrator_videos`;
  const clampedLimit = Math.max(1, Math.min(100, Math.round(maxItems)));

  const mapDoc = (snap: { id: string; data: () => Record<string, unknown> }) => {
    const d = snap.data();
    const createdAt = timestampToIso(d.createdAt) || new Date().toISOString();
    const updatedAt = timestampToIso(d.updatedAt) || createdAt;
    return {
      id: snap.id,
      ownerId: String(d.ownerId ?? safeUser),
      title: String(d.title ?? 'Afaan Oromoo Narrator Video'),
      scriptPreview: String(d.scriptPreview ?? ''),
      narratorPersona:
        d.narratorPersona === 'female-birraa' ? 'female-birraa' : 'male-odaa',
      voiceName: String(d.voiceName ?? 'Charon'),
      language: (d.language as import('../types/studio').SupportedLanguage) ?? 'om',
      aspectRatio: d.aspectRatio === '9:16' ? '9:16' : '16:9',
      mimeType: String(d.mimeType ?? 'video/webm'),
      fileName: String(d.fileName ?? 'oromo-narrator.webm'),
      sizeBytes: Number(d.sizeBytes ?? 0),
      durationSec: Number(d.durationSec ?? 0),
      sourceBookId: d.sourceBookId ? String(d.sourceBookId) : undefined,
      sourceBookTitle: d.sourceBookTitle ? String(d.sourceBookTitle) : undefined,
      chapterNumber:
        typeof d.chapterNumber === 'number' ? d.chapterNumber : undefined,
      hasLocalBlob: false,
      cloudSynced: true,
      createdAt,
      updatedAt,
    } satisfies import('../types/studio').NarratorVideoMeta;
  };

  try {
    const q = query(
      collection(db, 'users', safeUser, 'narrator_videos'),
      orderBy('updatedAt', 'desc'),
      limit(clampedLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDoc);
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackQ = query(
          collection(db, 'users', safeUser, 'narrator_videos'),
          limit(clampedLimit)
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map(mapDoc)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, colPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudNarratorVideo(
  userId: string,
  videoId: string
): Promise<void> {
  const safeUser = sanitizeId(userId, 'user');
  const safeId = sanitizeId(videoId, 'nv');
  const docPath = `users/${safeUser}/narrator_videos/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUser, 'narrator_videos', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncDramaSeriesToCloud(
  userId: string,
  series: import('../types/studio').DramaSeries
): Promise<void> {
  const safeUser = sanitizeId(userId, 'user');
  const safeId = sanitizeId(series.id, 'ser');
  const docPath = `users/${safeUser}/series/${safeId}`;
  const docRef = doc(db, 'users', safeUser, 'series', safeId);

  const validLanguages = new Set(['om', 'am', 'ti', 'sid', 'wal', 'aa', 'en']);
  const language = validLanguages.has(series.language) ? series.language : 'om';

  const compactBible = {
    seriesTitle: clampStr(series.bible.seriesTitle || series.title, 240),
    tagline: clampStr(series.bible.tagline, 300),
    logline: clampStr(series.bible.logline, 1200),
    worldSetting: clampStr(series.bible.worldSetting, 1000),
    visualStyle: clampStr(series.bible.visualStyle, 600),
    seasonArc: clampStr(series.bible.seasonArc, 1400),
    themeMotifs: (series.bible.themeMotifs ?? []).slice(0, 8).map((m) => clampStr(m, 120)),
    openingThreads: (series.bible.openingThreads ?? []).slice(0, 10).map((t) => clampStr(t, 280)),
    characters: (series.bible.characters ?? []).slice(0, 10).map((c) => ({
      name: clampStr(c.name, 80),
      role: clampStr(c.role, 120),
      gender: c.gender === 'female' ? 'female' : 'male',
      ageGroup: c.ageGroup,
      arcSummary: clampStr(c.arcSummary, 420),
      ...(c.secretOrFlaw ? { secretOrFlaw: clampStr(c.secretOrFlaw, 280) } : {}),
      voiceName: c.voiceName,
      ...(c.currentState ? { currentState: clampStr(c.currentState, 280) } : {}),
      ...(c.relationshipShift ? { relationshipShift: clampStr(c.relationshipShift, 220) } : {}),
    })),
    episodeRoadmap: (series.bible.episodeRoadmap ?? []).slice(0, 12).map((p, idx) => ({
      episodeNumber: Number(p.episodeNumber || idx + 1),
      title: clampStr(p.title, 180),
      premise: clampStr(p.premise, 400),
      arcTurn: clampStr(p.arcTurn, 280),
    })),
  };

  // Strip local poster data URLs and clamp scripts so the Firestore doc stays safely < 850 KB
  let compactEpisodes = (series.episodes ?? []).slice(-24).map((ep) => ({
    id: clampStr(ep.id, 80),
    seasonNumber: Math.max(1, Number(ep.seasonNumber || 1)),
    episodeNumber: Math.max(1, Number(ep.episodeNumber || 1)),
    title: clampStr(ep.title, 200),
    logline: clampStr(ep.logline, 500),
    ...(ep.previouslyOn ? { previouslyOn: clampStr(ep.previouslyOn, 700) } : {}),
    coldOpenHook: clampStr(ep.coldOpenHook, 500),
    estimatedMinutes: Math.max(1, Number(ep.estimatedMinutes || 12)),
    scenes: (ep.scenes ?? []).slice(0, 16).map((sc, sIdx) => ({
      sceneNumber: Number(sc.sceneNumber || sIdx + 1),
      slugline: clampStr(sc.slugline, 180),
      location: clampStr(sc.location, 120),
      timeOfDay: clampStr(sc.timeOfDay, 60),
      lightingMood: sc.lightingMood,
      backdropHint: sc.backdropHint === 'evening' ? 'evening' : 'highlands',
      cameraDirection: clampStr(sc.cameraDirection, 260),
      soundAndMusicCue: clampStr(sc.soundAndMusicCue, 260),
      actionSummary: clampStr(sc.actionSummary, 420),
      beats: (sc.beats ?? []).slice(0, 18).map((b) => ({
        type: b.type,
        ...(b.speaker ? { speaker: clampStr(b.speaker, 80) } : {}),
        ...(b.parenthetical ? { parenthetical: clampStr(b.parenthetical, 100) } : {}),
        ...(b.emotion ? { emotion: clampStr(b.emotion, 60) } : {}),
        text: clampStr(b.text, 850),
      })),
    })),
    cliffhangerEnding: clampStr(ep.cliffhangerEnding, 500),
    nextEpisodeBridge: clampStr(ep.nextEpisodeBridge, 450),
    episodeSummary: clampStr(ep.episodeSummary, 700),
    resolvedThreads: (ep.resolvedThreads ?? []).slice(0, 10).map((t) => clampStr(t, 240)),
    newThreads: (ep.newThreads ?? []).slice(0, 10).map((t) => clampStr(t, 240)),
    updatedCharacterArcs: (ep.updatedCharacterArcs ?? []).slice(0, 10).map((a) => ({
      name: clampStr(a.name, 80),
      currentState: clampStr(a.currentState, 260),
      ...(a.relationshipShift ? { relationshipShift: clampStr(a.relationshipShift, 220) } : {}),
    })),
    ...(ep.videoFileName ? { videoFileName: clampStr(ep.videoFileName, 200) } : {}),
    ...(ep.videoMimeType ? { videoMimeType: clampStr(ep.videoMimeType, 80) } : {}),
    ...(typeof ep.videoSizeBytes === 'number' ? { videoSizeBytes: ep.videoSizeBytes } : {}),
    ...(typeof ep.videoDurationSec === 'number' ? { videoDurationSec: ep.videoDurationSec } : {}),
    createdAt: ep.createdAt || new Date().toISOString(),
  }));

  while (compactEpisodes.length > 1 && JSON.stringify(compactEpisodes).length > 780_000) {
    compactEpisodes = compactEpisodes.slice(1);
  }

  const baseFields = {
    title: clampStr(series.title || 'Untitled Series', 240),
    premise: clampStr(series.premise, 2000),
    genre: clampStr(series.genre || 'Historical & Family Drama', 120),
    tone: clampStr(series.tone || 'Cinematic Prestige Drama', 120),
    eraSetting: clampStr(series.eraSetting || 'Oromia / Ethiopia', 240),
    language,
    currentSeason: Math.max(1, Math.min(50, Math.round(Number(series.currentSeason) || 1))),
    targetEpisodesPerSeason: Math.max(
      1,
      Math.min(24, Math.round(Number(series.targetEpisodesPerSeason) || 6))
    ),
    bible: compactBible,
    episodes: compactEpisodes,
    unresolvedThreads: (series.unresolvedThreads ?? [])
      .slice(0, 30)
      .map((t) => clampStr(t, 280)),
    resolvedThreads: (series.resolvedThreads ?? [])
      .slice(0, 60)
      .map((t) => clampStr(t, 280)),
    autoContinueEnabled: Boolean(series.autoContinueEnabled),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, baseFields);
    } else {
      await setDoc(docRef, {
        ...baseFields,
        ownerId: safeUser,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function fetchCloudDramaSeries(
  userId: string,
  maxItems = 25
): Promise<import('../types/studio').DramaSeries[]> {
  const safeUser = sanitizeId(userId, 'user');
  const colPath = `users/${safeUser}/series`;
  const clampedLimit = Math.max(1, Math.min(50, Math.round(maxItems)));

  const mapDoc = (snap: { id: string; data: () => Record<string, unknown> }) => {
    const d = snap.data();
    const createdAt = timestampToIso(d.createdAt);
    const updatedAt = timestampToIso(d.updatedAt);
    return {
      id: snap.id,
      ownerId: String(d.ownerId ?? safeUser),
      title: String(d.title ?? 'Untitled Series'),
      premise: String(d.premise ?? ''),
      genre: String(d.genre ?? 'Drama'),
      tone: String(d.tone ?? 'Cinematic'),
      eraSetting: String(d.eraSetting ?? ''),
      language: (d.language as import('../types/studio').SupportedLanguage) ?? 'om',
      currentSeason: Number(d.currentSeason ?? 1),
      targetEpisodesPerSeason: Number(d.targetEpisodesPerSeason ?? 6),
      bible: (d.bible as import('../types/studio').SeriesBible) ?? {
        seriesTitle: String(d.title ?? 'Series'),
        tagline: '',
        logline: '',
        worldSetting: '',
        visualStyle: '',
        seasonArc: '',
        themeMotifs: [],
        openingThreads: [],
        characters: [],
        episodeRoadmap: [],
      },
      episodes: Array.isArray(d.episodes)
        ? (d.episodes as import('../types/studio').DramaEpisode[]).map((ep) => ({
            ...ep,
            hasLocalVideo: false,
          }))
        : [],
      unresolvedThreads: Array.isArray(d.unresolvedThreads)
        ? (d.unresolvedThreads as string[])
        : [],
      resolvedThreads: Array.isArray(d.resolvedThreads) ? (d.resolvedThreads as string[]) : [],
      autoContinueEnabled: Boolean(d.autoContinueEnabled),
      cloudSynced: true,
      createdAt,
      updatedAt,
    } satisfies import('../types/studio').DramaSeries;
  };

  try {
    const q = query(
      collection(db, 'users', safeUser, 'series'),
      where('ownerId', '==', safeUser),
      orderBy('updatedAt', 'desc'),
      limit(clampedLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDoc);
  } catch (error) {
    if (isMissingIndexError(error)) {
      try {
        const fallbackQ = query(
          collection(db, 'users', safeUser, 'series'),
          where('ownerId', '==', safeUser),
          limit(clampedLimit)
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map(mapDoc)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, colPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudDramaSeries(
  userId: string,
  seriesId: string
): Promise<void> {
  const safeUser = sanitizeId(userId, 'user');
  const safeId = sanitizeId(seriesId, 'ser');
  const docPath = `users/${safeUser}/series/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUser, 'series', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}


