import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Cloud,
  CloudUpload,
  Copy,
  Check,
  Globe,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  BookMarked,
} from 'lucide-react';
import type {
  DocumentProject,
  GeneratedBook,
  LexiconEntry,
  PublicShareBlock,
  PublicShareRecord,
  SupportedLanguage,
} from '../types/studio';
import {
  deleteCloudLexiconEntry,
  deletePublicShareById,
  fetchCloudBooks,
  fetchCloudLexicon,
  fetchCloudProjects,
  formatFirebaseAuthError,
  listPublicShares,
  publishPublicShare,
  signInWithGooglePopup,
  signOutAccount,
  syncBookToCloud,
  syncLexiconEntryToCloud,
  syncProjectToCloud,
} from '../utils/firebaseSync';
import { isFirebaseNetworkError } from '../utils/firebaseClient';
import { LANGUAGE_LABELS } from '../utils/languageEngine';
import { DEFAULT_LEXICON_ENTRIES } from '../utils/lexiconEngine';

interface CloudLibraryViewProps {
  user: User | null;
  projects: DocumentProject[];
  books: GeneratedBook[];
  activeProject: DocumentProject;
  activeBook: GeneratedBook | null;
  lexicon: LexiconEntry[];
  onChangeLexicon: (entries: LexiconEntry[]) => void;
  onMergeCloudData: (payload: {
    projects: DocumentProject[];
    books: GeneratedBook[];
    lexicon: LexiconEntry[];
  }) => void;
  onOpenSharedRecord: (share: PublicShareRecord) => void;
}

export const CloudLibraryView: React.FC<CloudLibraryViewProps> = ({
  user,
  projects,
  books,
  activeProject,
  activeBook,
  lexicon,
  onChangeLexicon,
  onMergeCloudData,
  onOpenSharedRecord,
}) => {
  const [publicShares, setPublicShares] = useState<PublicShareRecord[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [newTerm, setNewTerm] = useState('');
  const [newPhonetic, setNewPhonetic] = useState('');
  const [newLang, setNewLang] = useState<SupportedLanguage>('om');
  const [newNotes, setNewNotes] = useState('');

  const formatUiError = (err: unknown, fallback: string): string => {
    if (isFirebaseNetworkError(err)) {
      return 'Cloud Sync is temporarily offline (network or firewall blocked the connection). Your local files remain saved—check your connection and retry.';
    }
    const raw = err instanceof Error ? err.message : fallback;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        if (isFirebaseNetworkError(parsed.error)) {
          return 'Cloud Sync is temporarily offline (network or firewall blocked the connection). Your local files remain saved—check your connection and retry.';
        }
        return parsed.error;
      }
    } catch {
      // plain string
    }
    return raw || fallback;
  };

  const loadPublicCatalog = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const rows = await listPublicShares(24);
      setPublicShares(rows);
    } catch (err) {
      setErrorMsg(formatUiError(err, 'Could not load public catalog.'));
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicCatalog();
  }, [loadPublicCatalog]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await signInWithGooglePopup();
      setStatusMsg('Signed in with Google. Your projects, books, and lexicon are ready to sync.');
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) {
        setErrorMsg(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await signOutAccount();
      setStatusMsg('Signed out. Local studio files remain cached on this device.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncAll = async () => {
    if (!user) {
      setErrorMsg('Sign in with Google first to sync your workspace.');
      return;
    }
    setSyncBusy(true);
    setErrorMsg(null);
    setStatusMsg('Syncing workspace, books, and pronunciation lexicon...');
    try {
      await Promise.all([
        ...projects.slice(0, 15).map((p) => syncProjectToCloud(user.uid, p)),
        ...books.slice(0, 15).map((b) => syncBookToCloud(user.uid, b)),
        ...lexicon.slice(0, 60).map((entry) => syncLexiconEntryToCloud(user.uid, entry)),
      ]);

      const [cloudProjects, cloudBooks, cloudLexicon] = await Promise.all([
        fetchCloudProjects(user.uid),
        fetchCloudBooks(user.uid),
        fetchCloudLexicon(user.uid),
      ]);

      onMergeCloudData({
        projects: cloudProjects,
        books: cloudBooks,
        lexicon: cloudLexicon,
      });

      setStatusMsg(
        `Synced cleanly (${cloudProjects.length} projects · ${cloudBooks.length} books · ${cloudLexicon.length} lexicon entries).`
      );
    } catch (err) {
      setErrorMsg(formatUiError(err, 'Workspace cloud sync failed.'));
      setStatusMsg(null);
    } finally {
      setSyncBusy(false);
    }
  };

  const copyShareUrl = async (shareId: string) => {
    const shareUrl = `${window.location.origin}/?share=${encodeURIComponent(shareId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(shareId);
      setTimeout(() => setCopiedId((curr) => (curr === shareId ? null : curr)), 2200);
    } catch {
      setStatusMsg(`Share link ready: ${shareUrl}`);
    }
  };

  const handlePublishItem = async (kind: 'book' | 'project') => {
    if (!user) {
      setErrorMsg('Sign in with Google first to publish to the Public Creator Catalog.');
      return;
    }
    setPublishBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const authorName = user.displayName?.trim() || 'Community Author';
      let shareId = '';
      if (kind === 'book' && activeBook) {
        const blocks: PublicShareBlock[] = activeBook.chapters.flatMap((ch) =>
          ch.sections.flatMap((sec) =>
            sec.paragraphs.map((p, idx) => ({
              heading:
                idx === 0
                  ? `${ch.chapterNumber}. ${ch.chapterTitle}${sec.heading ? ` — ${sec.heading}` : ''}`
                  : undefined,
              text: p,
            }))
          )
        );
        shareId = await publishPublicShare({
          uid: user.uid,
          authorName,
          kind: 'book',
          sourceId: activeBook.id,
          title: activeBook.title,
          subtitle: activeBook.subtitle,
          summary: activeBook.synopsis || activeBook.promptInput,
          language: activeBook.language,
          genre: activeBook.genre,
          contentBlocks: blocks,
        });
      } else {
        const blocks: PublicShareBlock[] = activeProject.segments.map((seg) => ({
          heading: seg.heading,
          text: seg.text,
        }));
        shareId = await publishPublicShare({
          uid: user.uid,
          authorName,
          kind: 'project',
          sourceId: activeProject.id,
          title: activeProject.title,
          subtitle: `${activeProject.segments.length} segments`,
          summary: activeProject.segments[0]?.text.slice(0, 220) || activeProject.title,
          language: activeProject.primaryLanguage,
          genre: 'Document Script',
          contentBlocks: blocks,
        });
      }

      await loadPublicCatalog();
      await copyShareUrl(shareId);
      setStatusMsg('Published to the Public Creator Catalog and copied share link.');
    } catch (err) {
      setErrorMsg(formatUiError(err, 'Failed to publish to Public Creator Catalog.'));
    } finally {
      setPublishBusy(false);
    }
  };

  const handleDeletePublicShare = async (shareId: string) => {
    setErrorMsg(null);
    try {
      await deletePublicShareById(shareId);
      setPublicShares((prev) => prev.filter((s) => s.id !== shareId));
      setStatusMsg('Removed public catalog listing.');
    } catch (err) {
      setErrorMsg(formatUiError(err, 'Failed to remove shared edition.'));
    }
  };

  const handleAddLexiconEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = newTerm.trim();
    const phonetic = newPhonetic.trim();
    if (!term || !phonetic) {
      setErrorMsg('Enter both the original Qubee/Fidel term and its spoken phonetic guide.');
      return;
    }

    const entry: LexiconEntry = {
      id: `lex_${Date.now().toString(36)}`,
      term,
      phonetic,
      language: newLang,
      notes: newNotes.trim() || undefined,
    };

    const next = [entry, ...lexicon];
    onChangeLexicon(next);
    setNewTerm('');
    setNewPhonetic('');
    setNewNotes('');
    setErrorMsg(null);

    if (user) {
      try {
        await syncLexiconEntryToCloud(user.uid, entry);
      } catch {
        // already saved locally; cloud sync button retries anytime
      }
    }
  };

  const handleRemoveLexiconEntry = async (id: string) => {
    const next = lexicon.filter((item) => item.id !== id);
    onChangeLexicon(next);
    if (user) {
      try {
        await deleteCloudLexiconEntry(user.uid, id);
      } catch {
        // ignore offline delete error
      }
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cloud Sync, Public Catalog &amp; Lexicon
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sync books, scripts, and custom Qubee &amp; Fidel pronunciations across your devices or share editions publicly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => void handleSyncAll()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                <span>{syncBusy ? 'Syncing...' : 'Sync Workspace Now'}</span>
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out ({user.displayName || 'Account'})</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleSignIn()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{authBusy ? 'Connecting...' : 'Sign In with Google'}</span>
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Account & Publish Strip */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-start gap-3">
            <Cloud className="mt-0.5 h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {user ? `Connected as ${user.displayName || 'Creator'}` : 'Cross-Device Cloud Library'}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {user
                  ? `${projects.length} local scripts · ${books.length} books · ${lexicon.length} pronunciation entries ready to sync across desktop and phone.`
                  : 'Sign in with Google to back up your books, scripts, and custom pronunciation rules across devices.'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {activeBook && (
              <button
                type="button"
                disabled={publishBusy}
                onClick={() => void handlePublishItem('book')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-200 whitespace-nowrap"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>Publish Active Book</span>
              </button>
            )}
            <button
              type="button"
              disabled={publishBusy}
              onClick={() => void handlePublishItem('project')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Publish Active Document</span>
            </button>
          </div>
        </section>

        {/* Pronunciation Lexicon Quick Add */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookMarked className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Custom Qubee &amp; Fidel Pronunciation Lexicon ({lexicon.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeLexicon(DEFAULT_LEXICON_ENTRIES)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Reset Defaults
            </button>
          </div>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Override how proper names, cities, or rare Qubee/Fidel terms are pronounced across live playback and WAV exports.
          </p>

          <form onSubmit={handleAddLexiconEntry} className="grid gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="Term (e.g. Finfinnee)"
              aria-label="Lexicon original term"
              className="sm:col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              type="text"
              value={newPhonetic}
              onChange={(e) => setNewPhonetic(e.target.value)}
              placeholder="Spoken guide (e.g. Fin-fin-neh)"
              aria-label="Lexicon phonetic pronunciation"
              className="sm:col-span-4 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <select
              aria-label="Lexicon language"
              value={newLang}
              onChange={(e) => setNewLang(e.target.value as SupportedLanguage)}
              className="sm:col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Optional note (e.g. glottal stop / long final vowel)"
              aria-label="Lexicon optional note"
              className="sm:col-span-12 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </form>

          <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {lexicon.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {entry.term}
                    </span>
                    <span className="text-slate-400">→</span>
                    <span className="font-mono text-teal-700 dark:text-teal-400">
                      {entry.phonetic}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      [{entry.language}]
                    </span>
                  </div>
                  {entry.notes && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {entry.notes}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${entry.term}`}
                  onClick={() => void handleRemoveLexiconEntry(entry.id)}
                  className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Public Creator Catalog */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Public Creator Catalog ({publicShares.length})
            </h2>
          </div>
          <button
            type="button"
            disabled={loadingPublic}
            onClick={() => void loadPublicCatalog()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPublic ? 'animate-spin' : ''}`} />
            <span>Refresh Catalog</span>
          </button>
        </div>

        {publicShares.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            No public community editions published yet. Sign in and publish a book or script above to create a shareable link.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {publicShares.map((item) => {
              const isOwner = user && item.ownerId === user.uid;
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>
                        {item.kind === 'book' ? 'Book' : 'Script'} · {item.language.toUpperCase()}
                      </span>
                      <span>{item.contentBlocks.length} sections</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      By {item.authorName} · {item.genre}
                    </p>
                    {item.summary && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                        {item.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenSharedRecord(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Open in Reader</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyShareUrl(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {copiedId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-teal-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === item.id ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        aria-label={`Unpublish ${item.title}`}
                        onClick={() => void handleDeletePublicShare(item.id)}
                        className="ml-auto text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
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
