import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { MedicalDiscipline } from '../data/medicalStudioData';
import type {
  AlternativeBookOption,
  CurriculumChapter,
  CurriculumCourse,
  CurriculumStudioPrefs,
  LastOpenedSession,
  UploadedBookRecord,
} from '../data/medicalCurriculumTypes';
import {
  ALL_DISCIPLINES,
  MEDICAL_CURRICULUM_COURSES,
  getCourseById,
  getCoursesByDiscipline,
  getDisciplineCourseSummary,
  getNextCourseInDiscipline,
} from '../data/medicalCurriculumBooks';
import {
  deleteGeneratedChaptersForCourse,
  deleteUploadedBook,
  loadAllGeneratedChapters,
  loadAllUploadedBooks,
  loadCurriculumPrefs,
  saveCurriculumPrefs,
  saveGeneratedChaptersForCourse,
  saveUploadedBook,
} from '../utils/curriculumReadingStore';
import {
  buildAllDisciplinesMasterPdfBlob,
  buildCourseTextbookPdfBlob,
  buildDisciplineCurriculumPdfBlob,
} from '../utils/curriculumPdf';

export interface CurriculumLaunchTarget {
  discipline?: MedicalDiscipline;
  courseId?: string;
  viewMode?: 'studio' | 'pdf';
  compileFullDiscipline?: boolean;
  compileMasterAll?: boolean;
  nonce: number;
}

interface CurriculumReaderPanelProps {
  launchTarget?: CurriculumLaunchTarget | null;
  onClearLaunchTarget?: () => void;
  onLastOpenedChange?: (session: LastOpenedSession | null) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function CurriculumReaderPanel({
  launchTarget,
  onClearLaunchTarget,
  onLastOpenedChange,
}: CurriculumReaderPanelProps) {
  const [prefs, setPrefs] = useState<CurriculumStudioPrefs>(loadCurriculumPrefs);
  const [generatedMap, setGeneratedMap] = useState<Record<string, CurriculumChapter[]>>({});
  const [uploadedBooks, setUploadedBooks] = useState<UploadedBookRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const initialCourse = useMemo(() => {
    if (prefs.autoOpenLast && prefs.lastOpened?.courseId) {
      const found = getCourseById(prefs.lastOpened.courseId);
      if (found) return found;
    }
    return getCoursesByDiscipline('Medicine')[0];
  }, []); // intentionally only read initial state on mount

  const [discipline, setDiscipline] = useState<MedicalDiscipline>(
    () => (prefs.autoOpenLast && prefs.lastOpened?.discipline) || initialCourse.discipline
  );
  const [activeCourseId, setActiveCourseId] = useState<string>(initialCourse.id);
  const [viewMode, setViewMode] = useState<'studio' | 'pdf'>(
    () => (prefs.autoOpenLast && prefs.lastOpened?.viewMode) || 'studio'
  );
  const [pdfScope, setPdfScope] = useState<'course' | 'discipline' | 'all' | 'uploaded'>(() =>
    prefs.autoOpenLast && prefs.lastOpened?.kind === 'master-pdf'
      ? 'all'
      : prefs.autoOpenLast && prefs.lastOpened?.kind === 'discipline-pdf'
        ? 'discipline'
        : prefs.autoOpenLast && prefs.lastOpened?.kind === 'uploaded-pdf'
          ? 'uploaded'
          : 'course'
  );
  const [focusFullscreen, setFocusFullscreen] = useState(false);
  const [unboundedScroll, setUnboundedScroll] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});

  // PDF generation & viewer state
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string>('curriculum-textbook.pdf');
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfBuilding, setPdfBuilding] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfUrlRef = useRef<string | null>(null);
  const builtPdfSignatureRef = useRef<string>('');

  // AI batch chapter expansion & custom offline chapter state
  const [genTopic, setGenTopic] = useState('');
  const [genBatchCount, setGenBatchCount] = useState<1 | 3 | 5>(1);
  const [genProgressText, setGenProgressText] = useState('');
  const [genBusy, setGenBusy] = useState(false);
  const [genNotice, setGenNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [customChTitle, setCustomChTitle] = useState('');
  const [customChBody, setCustomChBody] = useState('');
  const [showCustomChForm, setShowCustomChForm] = useState(false);

  // Scroll continuous tracking refs
  const readerScrollRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollKeyRef = useRef<string>('');
  const saveScrollTimerRef = useRef<number | null>(null);

  // Upload custom alternative PDF modal/bar feedback
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAuthor, setUploadAuthor] = useState('');

  // Persist prefs on change
  useEffect(() => {
    saveCurriculumPrefs(prefs);
    onLastOpenedChange?.(prefs.lastOpened);
  }, [prefs, onLastOpenedChange]);

  // Hydrate IndexedDB generated chapters & uploaded PDFs
  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadAllGeneratedChapters(), loadAllUploadedBooks()]).then(
      ([gen, uploads]) => {
        if (cancelled) return;
        setGeneratedMap(gen);
        setUploadedBooks(uploads);
        setHydrated(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Revoke PDF object URL on unmount
  useEffect(() => {
    return () => {
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      if (saveScrollTimerRef.current !== null) window.clearTimeout(saveScrollTimerRef.current);
    };
  }, []);

  // Handle explicit external launch targets (from Courses tab or Continue Reading banner)
  useEffect(() => {
    if (!launchTarget) return;
    const targetDisc = launchTarget.discipline ?? discipline;
    const courses = getCoursesByDiscipline(targetDisc);
    const targetCourse =
      (launchTarget.courseId ? getCourseById(launchTarget.courseId) : undefined) ?? courses[0];
    if (targetCourse) {
      setDiscipline(targetCourse.discipline);
      setActiveCourseId(targetCourse.id);
    } else {
      setDiscipline(targetDisc);
    }
    if (launchTarget.compileMasterAll) {
      setPdfScope('all');
      setViewMode('pdf');
      builtPdfSignatureRef.current = '';
    } else if (launchTarget.compileFullDiscipline) {
      setPdfScope('discipline');
      setViewMode('pdf');
      builtPdfSignatureRef.current = '';
    } else if (launchTarget.viewMode) {
      setPdfScope('course');
      setViewMode(launchTarget.viewMode);
    }
    onClearLaunchTarget?.();
  }, [launchTarget, discipline, onClearLaunchTarget]);

  const disciplineCourses = useMemo(() => getCoursesByDiscipline(discipline), [discipline]);
  const activeCourse: CurriculumCourse = useMemo(
    () =>
      disciplineCourses.find((c) => c.id === activeCourseId) ??
      getCourseById(activeCourseId) ??
      disciplineCourses[0],
    [disciplineCourses, activeCourseId]
  );

  // Merge built-in alternative books + custom uploaded PDFs for the active course
  const courseUploadedBooks = useMemo(
    () => uploadedBooks.filter((u) => u.courseId === activeCourse.id),
    [uploadedBooks, activeCourse.id]
  );

  const allAlternativeBooks: AlternativeBookOption[] = useMemo(() => {
    const customOptions: AlternativeBookOption[] = courseUploadedBooks.map((u) => ({
      id: `upload:${u.id}`,
      title: u.title,
      authorOrOrg: u.authorOrOrg || 'Personal PDF Library',
      editionNote: `${formatSize(u.sizeBytes)} · Local PDF`,
      style: 'Custom Uploaded PDF',
      summary: `Your uploaded alternative PDF (${u.fileName}) saved offline on this device.`,
      whyChoose: 'Opens directly in the continuous in-studio PDF reader and auto-resumes.',
      isCustomUpload: true,
    }));
    return [...activeCourse.alternativeBooks, ...customOptions];
  }, [activeCourse.alternativeBooks, courseUploadedBooks]);

  const selectedBookId =
    prefs.selectedBookByCourse[activeCourse.id] &&
    allAlternativeBooks.some((b) => b.id === prefs.selectedBookByCourse[activeCourse.id])
      ? prefs.selectedBookByCourse[activeCourse.id]
      : allAlternativeBooks[0].id;

  const selectedBook =
    allAlternativeBooks.find((b) => b.id === selectedBookId) ?? allAlternativeBooks[0];

  const isCustomPdfActive = selectedBook.id.startsWith('upload:');
  const activeUploadedRecord = useMemo(
    () =>
      isCustomPdfActive
        ? courseUploadedBooks.find((u) => `upload:${u.id}` === selectedBook.id) ?? null
        : null,
    [isCustomPdfActive, courseUploadedBooks, selectedBook.id]
  );

  const courseKey = `${activeCourse.id}::${selectedBook.id}`;
  const generatedChapters = generatedMap[courseKey] ?? [];
  const allChapters: CurriculumChapter[] = useMemo(
    () => [...activeCourse.chapters, ...generatedChapters],
    [activeCourse.chapters, generatedChapters]
  );

  const activeProgress = prefs.progressByCourse[activeCourse.id] ?? {
    completedChapterIds: [],
    lastChapterIndex: 0,
    scrollRatio: 0,
    lastReadAt: new Date().toISOString(),
  };

  const nextCourse = useMemo(() => getNextCourseInDiscipline(activeCourse.id), [activeCourse.id]);

  // Save lastOpened session whenever active course/book/mode changes
  useEffect(() => {
    if (!hydrated) return;
    const nextKind: LastOpenedSession['kind'] =
      pdfScope === 'all' && viewMode === 'pdf'
        ? 'master-pdf'
        : pdfScope === 'discipline' && viewMode === 'pdf'
          ? 'discipline-pdf'
          : (pdfScope === 'uploaded' && viewMode === 'pdf') || (isCustomPdfActive && viewMode === 'pdf' && pdfScope !== 'course')
            ? 'uploaded-pdf'
            : 'course';
    setPrefs((prev) => {
      const existing = prev.lastOpened;
      if (
        existing &&
        existing.courseId === activeCourse.id &&
        existing.bookId === selectedBook.id &&
        existing.viewMode === viewMode &&
        existing.kind === nextKind
      ) {
        return prev;
      }
      return {
        ...prev,
        lastOpened: {
          kind: nextKind,
          discipline: activeCourse.discipline,
          courseId: activeCourse.id,
          chapterIndex: prev.progressByCourse[activeCourse.id]?.lastChapterIndex ?? 0,
          bookId: selectedBook.id,
          viewMode,
          scrollRatio: prev.progressByCourse[activeCourse.id]?.scrollRatio ?? 0,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, [hydrated, activeCourse.id, activeCourse.discipline, selectedBook.id, viewMode, pdfScope, isCustomPdfActive]);

  // Auto-restore scroll position when opening a course in Studio Continuous mode
  useEffect(() => {
    if (viewMode !== 'studio' || !hydrated) return;
    const key = `${activeCourse.id}::${selectedBook.id}`;
    if (restoredScrollKeyRef.current === key) return;
    const ratio = prefs.progressByCourse[activeCourse.id]?.scrollRatio ?? 0;
    const el = readerScrollRef.current;
    if (el && ratio > 0.02) {
      window.setTimeout(() => {
        const targetScroll = Math.max(0, (el.scrollHeight - el.clientHeight) * ratio);
        el.scrollTo({ top: targetScroll, behavior: 'auto' });
      }, 120);
    }
    restoredScrollKeyRef.current = key;
  }, [viewMode, hydrated, activeCourse.id, selectedBook.id, prefs.progressByCourse]);

  const handleReaderScroll = () => {
    const el = readerScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0;

    if (saveScrollTimerRef.current !== null) window.clearTimeout(saveScrollTimerRef.current);
    saveScrollTimerRef.current = window.setTimeout(() => {
      const approxIdx = Math.min(
        Math.max(0, allChapters.length - 1),
        Math.floor(ratio * allChapters.length)
      );
      setPrefs((prev) => ({
        ...prev,
        progressByCourse: {
          ...prev.progressByCourse,
          [activeCourse.id]: {
            completedChapterIds: prev.progressByCourse[activeCourse.id]?.completedChapterIds ?? [],
            lastChapterIndex: approxIdx,
            scrollRatio: ratio,
            lastReadAt: new Date().toISOString(),
          },
        },
        lastOpened: prev.lastOpened
          ? {
              ...prev.lastOpened,
              chapterIndex: approxIdx,
              scrollRatio: ratio,
              updatedAt: new Date().toISOString(),
            }
          : prev.lastOpened,
      }));
    }, 300);
  };

  const replacePdfPreview = useCallback((blob: Blob, fileName: string, pageCount: number) => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    const nextUrl = URL.createObjectURL(blob);
    pdfUrlRef.current = nextUrl;
    setPdfUrl(nextUrl);
    setPdfBlob(blob);
    setPdfFileName(fileName);
    setPdfPageCount(pageCount);
  }, []);

  const buildAllBundles = useCallback(() => {
    return MEDICAL_CURRICULUM_COURSES.map((c) => {
      const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
      const book = c.alternativeBooks.find((b) => b.id === bid) ?? c.alternativeBooks[0];
      const extra = generatedMap[`${c.id}::${book.id}`] ?? [];
      return { course: c, selectedBook: book, chapters: [...c.chapters, ...extra] };
    });
  }, [prefs.selectedBookByCourse, generatedMap]);

  const buildPdfNow = useCallback(
    async (scope: 'course' | 'discipline' | 'all' | 'uploaded', force = false) => {
      if (scope === 'uploaded' && activeUploadedRecord) {
        const sig = `upload:${activeUploadedRecord.id}`;
        if (!force && builtPdfSignatureRef.current === sig && pdfUrlRef.current) return;
        replacePdfPreview(activeUploadedRecord.blob, activeUploadedRecord.fileName, 0);
        builtPdfSignatureRef.current = sig;
        setPdfError(null);
        return;
      }

      const genSig =
        scope === 'all'
          ? `all:${MEDICAL_CURRICULUM_COURSES.map((c) => {
              const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
              const gc = generatedMap[`${c.id}::${bid}`]?.length ?? 0;
              return `${c.id}-${bid}-${gc}`;
            }).join('|')}`
          : scope === 'discipline'
            ? `disc:${discipline}:${disciplineCourses
                .map((c) => {
                  const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
                  const gc = generatedMap[`${c.id}::${bid}`]?.length ?? 0;
                  return `${c.id}-${bid}-${gc}`;
                })
                .join('|')}`
            : `course:${activeCourse.id}:${selectedBook.id}:${allChapters.length}`;

      if (!force && builtPdfSignatureRef.current === genSig && pdfUrlRef.current) return;

      setPdfBuilding(true);
      setPdfError(null);
      try {
        if (scope === 'all') {
          const built = await buildAllDisciplinesMasterPdfBlob(buildAllBundles());
          replacePdfPreview(built.blob, built.fileName, built.pageCount);
        } else if (scope === 'discipline') {
          const bundles = disciplineCourses.map((c) => {
            const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
            const book = c.alternativeBooks.find((b) => b.id === bid) ?? c.alternativeBooks[0];
            const extra = generatedMap[`${c.id}::${book.id}`] ?? [];
            return { course: c, selectedBook: book, chapters: [...c.chapters, ...extra] };
          });
          const built = await buildDisciplineCurriculumPdfBlob(discipline, bundles);
          replacePdfPreview(built.blob, built.fileName, built.pageCount);
        } else {
          const built = await buildCourseTextbookPdfBlob(activeCourse, selectedBook, allChapters);
          replacePdfPreview(built.blob, built.fileName, built.pageCount);
        }
        builtPdfSignatureRef.current = genSig;
      } catch (err) {
        setPdfError(err instanceof Error ? err.message : 'Could not build curriculum PDF.');
      } finally {
        setPdfBuilding(false);
      }
    },
    [
      activeUploadedRecord,
      discipline,
      disciplineCourses,
      prefs.selectedBookByCourse,
      generatedMap,
      activeCourse,
      selectedBook,
      allChapters,
      buildAllBundles,
      replacePdfPreview,
    ]
  );

  // Auto-build PDF whenever PDF view mode is active (auto-open PDF!)
  useEffect(() => {
    if (!hydrated || viewMode !== 'pdf') return;
    if (pdfScope === 'all') {
      void buildPdfNow('all');
    } else if (pdfScope === 'discipline') {
      void buildPdfNow('discipline');
    } else if (pdfScope === 'uploaded' && activeUploadedRecord) {
      void buildPdfNow('uploaded');
    } else {
      void buildPdfNow('course');
    }
  }, [hydrated, viewMode, pdfScope, activeUploadedRecord, buildPdfNow]);

  const handleSelectCourse = (course: CurriculumCourse, openMode?: 'studio' | 'pdf') => {
    setDiscipline(course.discipline);
    setActiveCourseId(course.id);
    setPdfScope('course');
    restoredScrollKeyRef.current = '';
    setGenNotice(null);
    if (openMode) setViewMode(openMode);
  };

  const handleSelectBook = (bookId: string) => {
    setPrefs((prev) => ({
      ...prev,
      selectedBookByCourse: {
        ...prev.selectedBookByCourse,
        [activeCourse.id]: bookId,
      },
    }));
    restoredScrollKeyRef.current = '';
    builtPdfSignatureRef.current = '';
    if (bookId.startsWith('upload:')) {
      setPdfScope('uploaded');
      setViewMode('pdf');
    } else if (pdfScope === 'uploaded') {
      setPdfScope('course');
    }
  };

  const handleToggleChapterDone = (chapterId: string) => {
    setPrefs((prev) => {
      const current = prev.progressByCourse[activeCourse.id]?.completedChapterIds ?? [];
      const nextDone = current.includes(chapterId)
        ? current.filter((id) => id !== chapterId)
        : [...current, chapterId];
      return {
        ...prev,
        progressByCourse: {
          ...prev.progressByCourse,
          [activeCourse.id]: {
            completedChapterIds: nextDone,
            lastChapterIndex: prev.progressByCourse[activeCourse.id]?.lastChapterIndex ?? 0,
            scrollRatio: prev.progressByCourse[activeCourse.id]?.scrollRatio ?? 0,
            lastReadAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleGenerateChapter = async (count = genBatchCount) => {
    setGenBusy(true);
    setGenNotice(null);
    let currentExtra = [...generatedChapters];
    let addedCount = 0;
    let lastTitle = '';
    try {
      for (let i = 0; i < count; i++) {
        setGenProgressText(
          count > 1 ? `Writing chapter ${i + 1} of ${count}...` : 'Writing chapter...'
        );
        const existingAll = [...activeCourse.chapters, ...currentExtra];
        const existingTitles = existingAll.map((c) => c.title);
        const nextNum =
          existingAll.reduce((max, c) => (c.number > max ? c.number : max), 0) + 1;
        const resp = await fetch('/api/medical/generate-course-chapter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseCode: activeCourse.code,
            courseTitle: activeCourse.title,
            discipline: activeCourse.discipline,
            topic: i === 0 ? genTopic.trim() : '',
            bookTitle: selectedBook.title,
            editionStyle: selectedBook.editionPromptStyle || selectedBook.summary,
            existingChapterTitles: existingTitles,
            chapterNumber: nextNum,
          }),
        });
        const json = (await resp.json()) as {
          ok?: boolean;
          chapter?: CurriculumChapter;
          error?: string;
        };
        if (!resp.ok || !json.ok || !json.chapter) {
          throw new Error(json.error || 'Could not generate detailed chapter.');
        }
        currentExtra = [...currentExtra, json.chapter];
        setGeneratedMap((prev) => ({ ...prev, [courseKey]: currentExtra }));
        await saveGeneratedChaptersForCourse(activeCourse.id, selectedBook.id, currentExtra);
        builtPdfSignatureRef.current = '';
        addedCount += 1;
        lastTitle = json.chapter.title;
      }
      setGenTopic('');
      setGenNotice({
        type: 'success',
        text:
          addedCount > 1
            ? `Added ${addedCount} new detailed chapters (latest: "${lastTitle}"). Ready in Studio Reader & unlimited PDF!`
            : `Added Chapter ${currentExtra.length + activeCourse.chapters.length}: "${lastTitle}" (ready in Studio Reader & PDF).`,
      });
    } catch (err) {
      setGenNotice({
        type: 'error',
        text:
          addedCount > 0
            ? `Saved ${addedCount} chapter(s) before stopping: ${err instanceof Error ? err.message : 'Generation error.'}`
            : err instanceof Error
              ? err.message
              : 'Chapter generation failed.',
      });
    } finally {
      setGenBusy(false);
      setGenProgressText('');
    }
  };

  const handleAddCustomChapter = async () => {
    const title = customChTitle.trim();
    const rawBody = customChBody.trim();
    if (!title || !rawBody) {
      setGenNotice({ type: 'error', text: 'Enter both a chapter title and reading content.' });
      return;
    }
    const paragraphs = rawBody
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const nextNum = allChapters.reduce((max, c) => (c.number > max ? c.number : max), 0) + 1;
    const newChapter: CurriculumChapter = {
      id: `custom_ch_${Date.now().toString(36)}_${nextNum}`,
      number: nextNum,
      title,
      readMinutes: Math.max(2, Math.ceil(rawBody.split(/\s+/).length / 200)),
      objectives: [`Master key concepts and notes added for ${title}.`],
      sections: paragraphs.map((p, idx) => ({
        heading: paragraphs.length > 1 ? `Section ${idx + 1}` : title,
        body: p,
      })),
      isGenerated: true,
      bookEditionLabel: 'Personal Offline Chapter',
    };
    const nextExtra = [...generatedChapters, newChapter];
    setGeneratedMap((prev) => ({ ...prev, [courseKey]: nextExtra }));
    await saveGeneratedChaptersForCourse(activeCourse.id, selectedBook.id, nextExtra);
    builtPdfSignatureRef.current = '';
    setCustomChTitle('');
    setCustomChBody('');
    setShowCustomChForm(false);
    setGenNotice({
      type: 'success',
      text: `Added personal offline Chapter ${nextNum}: "${title}" (immediately available in Studio Reader & all PDF exports).`,
    });
  };

  const handleDeleteGeneratedChapter = async (chapterId: string) => {
    const nextExtra = generatedChapters.filter((c) => c.id !== chapterId);
    setGeneratedMap((prev) => ({ ...prev, [courseKey]: nextExtra }));
    if (nextExtra.length === 0) {
      await deleteGeneratedChaptersForCourse(activeCourse.id, selectedBook.id);
    } else {
      await saveGeneratedChaptersForCourse(activeCourse.id, selectedBook.id, nextExtra);
    }
    builtPdfSignatureRef.current = '';
  };

  const handleUploadCustomPdf = async (file: File) => {
    setUploadError(null);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Please select a PDF (.pdf) book file.');
      return;
    }
    try {
      const record: UploadedBookRecord = {
        id: `pdf_${Date.now().toString(36)}`,
        courseId: activeCourse.id,
        discipline: activeCourse.discipline,
        title: uploadTitle.trim() || file.name.replace(/\.pdf$/i, ''),
        authorOrOrg: uploadAuthor.trim() || 'Uploaded Alternative Book',
        fileName: file.name,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString(),
        blob: file,
      };
      await saveUploadedBook(record);
      setUploadedBooks((prev) => [record, ...prev]);
      setUploadTitle('');
      setUploadAuthor('');
      handleSelectBook(`upload:${record.id}`);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not save PDF locally (check available browser disk space).'
      );
    }
  };

  const handleDeleteUploadedPdf = async (uploadId: string) => {
    await deleteUploadedBook(uploadId);
    setUploadedBooks((prev) => prev.filter((u) => u.id !== uploadId));
    if (selectedBook.id === `upload:${uploadId}`) {
      handleSelectBook(activeCourse.alternativeBooks[0].id);
    }
  };

  const handleQuickDownload = async (scope: 'course' | 'discipline' | 'all') => {
    if (scope === 'course' && isCustomPdfActive && activeUploadedRecord) {
      triggerBlobDownload(activeUploadedRecord.blob, activeUploadedRecord.fileName);
      return;
    }
    setPdfBuilding(true);
    setPdfError(null);
    try {
      if (scope === 'all') {
        const built = await buildAllDisciplinesMasterPdfBlob(buildAllBundles());
        replacePdfPreview(built.blob, built.fileName, built.pageCount);
        triggerBlobDownload(built.blob, built.fileName);
      } else if (scope === 'discipline') {
        const bundles = disciplineCourses.map((c) => {
          const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
          const book = c.alternativeBooks.find((b) => b.id === bid) ?? c.alternativeBooks[0];
          const extra = generatedMap[`${c.id}::${book.id}`] ?? [];
          return { course: c, selectedBook: book, chapters: [...c.chapters, ...extra] };
        });
        const built = await buildDisciplineCurriculumPdfBlob(discipline, bundles);
        replacePdfPreview(built.blob, built.fileName, built.pageCount);
        triggerBlobDownload(built.blob, built.fileName);
      } else {
        const built = await buildCourseTextbookPdfBlob(activeCourse, selectedBook, allChapters);
        replacePdfPreview(built.blob, built.fileName, built.pageCount);
        triggerBlobDownload(built.blob, built.fileName);
      }
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setPdfBuilding(false);
    }
  };

  const scrollToChapter = (chapterId: string, idx: number) => {
    const el = document.getElementById(`curr-ch-${chapterId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setPrefs((prev) => ({
      ...prev,
      progressByCourse: {
        ...prev.progressByCourse,
        [activeCourse.id]: {
          completedChapterIds: prev.progressByCourse[activeCourse.id]?.completedChapterIds ?? [],
          lastChapterIndex: idx,
          scrollRatio: prev.progressByCourse[activeCourse.id]?.scrollRatio ?? 0,
          lastReadAt: new Date().toISOString(),
        },
      },
    }));
  };

  const fontClasses =
    prefs.fontScale === 'sm'
      ? 'text-[13px] leading-relaxed'
      : prefs.fontScale === 'lg'
        ? 'text-[16px] leading-loose'
        : 'text-[14.5px] leading-7';

  const completedInCourse = allChapters.filter((c) =>
    activeProgress.completedChapterIds.includes(c.id)
  ).length;
  const coursePct = allChapters.length
    ? Math.round((completedInCourse / allChapters.length) * 100)
    : 0;

  return (
    <div
      className={
        focusFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950 sm:p-6'
          : 'space-y-5'
      }
    >
      {/* Top Bar: Discipline Switcher + Auto-Open Toggle + Full Discipline PDF */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <BookMarked className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>Curriculum Books, Alternative Editions &amp; Continuous PDF Reader</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All 25 required core courses across 5 disciplines with offline chapters, alternative
              books per subject, auto-resume, and multi-page vector PDF downloads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={prefs.autoOpenLast}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, autoOpenLast: e.target.checked }))
                }
                className="accent-teal-600"
              />
              <span>Auto-open last book</span>
            </label>
            <button
              type="button"
              disabled={pdfBuilding}
              onClick={() => void handleQuickDownload('discipline')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950"
            >
              {pdfBuilding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Download Full {discipline} PDF</span>
            </button>
            <button
              type="button"
              disabled={pdfBuilding}
              onClick={() => {
                setPdfScope('all');
                setViewMode('pdf');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>All 5 Disciplines Master PDF</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {ALL_DISCIPLINES.map((d) => {
            const summary = getDisciplineCourseSummary(d);
            const active = discipline === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDiscipline(d);
                  const first = getCoursesByDiscipline(d)[0];
                  if (first) {
                    setActiveCourseId(first.id);
                    setPdfScope('course');
                    restoredScrollKeyRef.current = '';
                  }
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-teal-600 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <span>{d}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {summary.courseCount} courses · {summary.totalCredits} cr
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[295px_1fr]">
        {/* Left Sidebar: Required Courses + Alternative Books */}
        <aside className="space-y-4">
          {/* Required Courses List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Required {discipline} Courses ({disciplineCourses.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setPdfScope('discipline');
                  setViewMode('pdf');
                }}
                className="text-[11px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                Read Full Volume
              </button>
            </div>
            <div className="space-y-1.5">
              {disciplineCourses.map((c) => {
                const selected = c.id === activeCourse.id;
                const bid = prefs.selectedBookByCourse[c.id] || c.alternativeBooks[0].id;
                const extraCount = generatedMap[`${c.id}::${bid}`]?.length ?? 0;
                const totalCh = c.chapters.length + extraCount;
                const doneCh = (prefs.progressByCourse[c.id]?.completedChapterIds ?? []).length;
                const pct = totalCh ? Math.min(100, Math.round((doneCh / totalCh) * 100)) : 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCourse(c)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-amber-500 bg-amber-50/80 dark:border-amber-400 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-slate-50/50 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-teal-700 dark:text-teal-400">
                        {c.code} · {c.stage}
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-slate-500">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                      {c.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span>
                        {totalCh} ch · {c.alternativeBooks.length} books
                      </span>
                      <span>{c.credits} cr</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alternative Books Switcher for Active Subject */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
            <div className="px-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Alternative Books — {activeCourse.code}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Pick the book edition or free textbook you want to read for this subject.
              </p>
            </div>
            <div className="space-y-1.5">
              {allAlternativeBooks.map((book) => {
                const isSelected = book.id === selectedBook.id;
                const uploadId = book.isCustomUpload ? book.id.replace('upload:', '') : null;
                return (
                  <div
                    key={book.id}
                    className={`rounded-xl border p-2.5 transition ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/35'
                        : 'border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectBook(book.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                          {book.style}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                        )}
                      </div>
                      <div className="mt-0.5 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                        {book.title}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {book.authorOrOrg} · {book.editionNote}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                        {book.whyChoose}
                      </p>
                    </button>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {book.externalUrl ? (
                        <a
                          href={book.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
                        >
                          <span>Open Free Book / Portal</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      ) : (
                        <span className="text-[10px] text-slate-400">
                          {book.isCustomUpload ? 'Offline Local PDF' : 'Built-in Offline'}
                        </span>
                      )}
                      {uploadId && (
                        <button
                          type="button"
                          aria-label="Delete uploaded PDF book"
                          onClick={() => void handleDeleteUploadedPdf(uploadId)}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Upload Your Own Alternative PDF */}
            <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Add Your Own PDF Book (Offline)
              </div>
              <input
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Book title (optional)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={uploadAuthor}
                onChange={(e) => setUploadAuthor(e.target.value)}
                placeholder="Author / Edition (optional)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
              />
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-teal-500 bg-teal-50/50 px-3 py-2 text-[11px] font-semibold text-teal-800 hover:bg-teal-100/70 dark:bg-teal-950/30 dark:text-teal-300">
                <FileUp className="h-3.5 w-3.5" />
                <span>Upload Alternative PDF (Unlimited Size)</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadCustomPdf(file);
                    e.target.value = '';
                  }}
                />
              </label>
              {uploadError && (
                <div className="text-[11px] text-red-600 dark:text-red-400">{uploadError}</div>
              )}
            </div>
          </div>
        </aside>

        {/* Main Continuous Reader Pane */}
        <div className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          {/* Reader Control Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                <span>{activeCourse.code}</span>
                <span>·</span>
                <span>{selectedBook.style}</span>
                <span>·</span>
                <span>
                  {completedInCourse}/{allChapters.length} chapters ({coursePct}%)
                </span>
              </div>
              <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
                {pdfScope === 'all' && viewMode === 'pdf'
                  ? 'Complete Health Sciences Master Textbook (All 5 Disciplines)'
                  : pdfScope === 'discipline' && viewMode === 'pdf'
                    ? `Complete ${discipline} Curriculum Textbook`
                    : activeCourse.title}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* View Mode Switcher */}
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('studio');
                    if (pdfScope === 'discipline' || pdfScope === 'all') setPdfScope('course');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === 'studio'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <BookOpen className="h-3 w-3" />
                  <span>Studio Reader</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('pdf');
                    if (isCustomPdfActive && pdfScope === 'course') setPdfScope('uploaded');
                    else if (pdfScope === 'uploaded' && !isCustomPdfActive) setPdfScope('course');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === 'pdf'
                      ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  <span>PDF Reader</span>
                </button>
              </div>

              {viewMode === 'studio' && (
                <>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                    {(['sm', 'md', 'lg'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPrefs((prev) => ({ ...prev, fontScale: s }))}
                        className={`rounded px-2 py-1 text-[10px] font-bold uppercase ${
                          prefs.fontScale === s
                            ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                            : 'text-slate-500'
                        }`}
                      >
                        {s === 'sm' ? 'A-' : s === 'md' ? 'A' : 'A+'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setUnboundedScroll((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      unboundedScroll
                        ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {unboundedScroll ? 'Compact Pane' : 'Full-Page Flow'}
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={pdfBuilding}
                onClick={() =>
                  void handleQuickDownload(
                    pdfScope === 'all' ? 'all' : pdfScope === 'discipline' ? 'discipline' : 'course'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {pdfBuilding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Download PDF</span>
              </button>

              <button
                type="button"
                aria-label={focusFullscreen ? 'Exit fullscreen reader' : 'Fullscreen reader'}
                onClick={() => setFocusFullscreen((f) => !f)}
                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {focusFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* ── VIEW MODE 1: STUDIO CONTINUOUS TEXTBOOK READER ─────────────── */}
          {viewMode === 'studio' && (
            <div className="flex flex-1 flex-col">
              {/* Sticky Chapter Quick-Jump Rail */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Chapters:
                </span>
                {allChapters.map((ch, idx) => {
                  const done = activeProgress.completedChapterIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => scrollToChapter(ch.id, idx)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        done
                          ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                          : 'bg-slate-100 text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {done && <Check className="h-2.5 w-2.5" />}
                      <span>Ch.{ch.number}</span>
                    </button>
                  );
                })}
              </div>

              {/* Continuous Scrolling Reading Area */}
              <div
                ref={readerScrollRef}
                onScroll={handleReaderScroll}
                className={`flex-1 px-5 py-6 sm:px-8 ${
                  unboundedScroll
                    ? ''
                    : focusFullscreen
                      ? 'overflow-y-auto max-h-[calc(100vh-220px)]'
                      : 'overflow-y-auto max-h-[760px]'
                }`}
              >
                <article className={`mx-auto max-w-3xl space-y-10 ${fontClasses}`}>
                  {/* Course Title Header */}
                  <header className="space-y-2 border-b border-slate-200 pb-6 dark:border-slate-800">
                    <div className="font-mono text-xs font-bold uppercase tracking-widest text-teal-700 dark:text-teal-400">
                      {activeCourse.code} · {activeCourse.discipline} · {activeCourse.stage} ·{' '}
                      {activeCourse.credits} Credits
                    </div>
                    <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                      {activeCourse.title}
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeCourse.overview}
                    </p>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200">
                      <strong>Reading Edition:</strong> {selectedBook.title} (
                      {selectedBook.authorOrOrg}) — {selectedBook.editionNote}
                      {selectedBook.externalUrl && (
                        <>
                          {' · '}
                          <a
                            href={selectedBook.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline"
                          >
                            Open Free Source Textbook
                          </a>
                        </>
                      )}
                    </div>
                    {isCustomPdfActive && activeUploadedRecord && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300 bg-teal-50/80 px-3.5 py-2.5 text-xs text-teal-950 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-100">
                        <span>
                          Your uploaded PDF <strong>{activeUploadedRecord.fileName}</strong> is
                          selected. Built-in course chapters are shown below for quick reference.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPdfScope('uploaded');
                            setViewMode('pdf');
                          }}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-600"
                        >
                          Open Uploaded PDF
                        </button>
                      </div>
                    )}
                  </header>

                  {/* Continuous Chapters Flow */}
                  {allChapters.map((ch) => {
                    const isDone = activeProgress.completedChapterIds.includes(ch.id);
                    return (
                      <section
                        key={ch.id}
                        id={`curr-ch-${ch.id}`}
                        className="scroll-mt-4 space-y-5 border-b border-slate-200 pb-10 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                              Chapter {ch.number} · {ch.readMinutes} min read
                              {ch.isGenerated && ' · Expanded AI Edition'}
                            </div>
                            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                              {ch.title}
                            </h2>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleChapterDone(ch.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                                isDone
                                  ? 'border-teal-600 bg-teal-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-teal-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <Check className="h-3 w-3" />
                              <span>{isDone ? 'Read' : 'Mark Read'}</span>
                            </button>
                            {ch.isGenerated && (
                              <button
                                type="button"
                                aria-label="Delete expanded chapter"
                                onClick={() => void handleDeleteGeneratedChapter(ch.id)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-red-500 dark:border-slate-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {ch.objectives.length > 0 && (
                          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 dark:border-teal-900/60 dark:bg-teal-950/25">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                              Learning Objectives
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-teal-950 dark:text-teal-100">
                              {ch.objectives.map((o) => (
                                <li key={o}>{o}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {ch.sections.map((sec) => (
                          <div key={sec.heading} className="space-y-2.5">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                              {sec.heading}
                            </h3>
                            <p className="text-slate-800 dark:text-slate-200">{sec.body}</p>
                            {sec.bullets && sec.bullets.length > 0 && (
                              <ul className="list-disc space-y-1.5 pl-6 text-slate-700 dark:text-slate-300">
                                {sec.bullets.map((b) => (
                                  <li key={b}>{b}</li>
                                ))}
                              </ul>
                            )}
                            {sec.pearl && (
                              <div className="rounded-xl border-l-4 border-amber-500 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
                                <span className="font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                                  Clinical / Bench Pearl:{' '}
                                </span>
                                {sec.pearl}
                              </div>
                            )}
                          </div>
                        ))}

                        {ch.caseStudy && (
                          <div className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950/60 space-y-1.5">
                            <div className="font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                              Worked Case Study — {ch.caseStudy.title}
                            </div>
                            <p className="text-slate-700 dark:text-slate-300">
                              <strong>Presentation:</strong> {ch.caseStudy.presentation}
                            </p>
                            <p className="text-slate-700 dark:text-slate-300">
                              <strong>Reasoning:</strong> {ch.caseStudy.reasoning}
                            </p>
                            <p className="font-semibold text-teal-800 dark:text-teal-300">
                              Takeaway: {ch.caseStudy.takeaway}
                            </p>
                          </div>
                        )}

                        {ch.reviewQuestions && ch.reviewQuestions.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                              Self-Assessment Questions
                            </div>
                            {ch.reviewQuestions.map((rq, qIdx) => {
                              const qKey = `${ch.id}-q-${qIdx}`;
                              const open = Boolean(revealedAnswers[qKey]);
                              return (
                                <div
                                  key={qKey}
                                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    Q{qIdx + 1}: {rq.question}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedAnswers((prev) => ({
                                        ...prev,
                                        [qKey]: !prev[qKey],
                                      }))
                                    }
                                    className="mt-1.5 text-[11px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
                                  >
                                    {open ? 'Hide Answer' : 'Reveal Answer'}
                                  </button>
                                  {open && (
                                    <p className="mt-1.5 border-t border-slate-100 pt-1.5 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                                      {rq.answer}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}

                  {/* Unlimited Expansion: Batch AI Chapters + Custom Offline Chapters */}
                  <section className="rounded-2xl border border-teal-200 bg-teal-50/50 p-5 dark:border-teal-900/60 dark:bg-teal-950/20 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Unlimited Textbook Expansion — &ldquo;{selectedBook.title}&rdquo;
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Add unlimited AI-written chapters (1, 3, or 5 at a time) or paste your
                            own offline chapters. Every chapter saves locally and flows into every
                            PDF export with no chapter limit.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCustomChForm((v) => !v)}
                        className="rounded-lg border border-teal-600 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 dark:bg-slate-900 dark:text-teal-300"
                      >
                        {showCustomChForm ? 'Hide Custom Form' : '+ Add Own Chapter'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={genTopic}
                        onChange={(e) => setGenTopic(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !genBusy) void handleGenerateChapter();
                        }}
                        placeholder="Optional topic (or leave blank to continue the curriculum automatically)..."
                        className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <select
                        value={genBatchCount}
                        onChange={(e) => setGenBatchCount(Number(e.target.value) as 1 | 3 | 5)}
                        aria-label="Number of chapters to generate"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={1}>+1 Chapter</option>
                        <option value={3}>+3 Chapters</option>
                        <option value={5}>+5 Chapters</option>
                      </select>
                      <button
                        type="button"
                        disabled={genBusy}
                        onClick={() => void handleGenerateChapter()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
                      >
                        {genBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {genBusy
                            ? genProgressText || 'Writing Chapter...'
                            : `Generate ${genBatchCount > 1 ? `${genBatchCount} Chapters` : 'Chapter'}`}
                        </span>
                      </button>
                    </div>

                    {showCustomChForm && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                        <input
                          value={customChTitle}
                          onChange={(e) => setCustomChTitle(e.target.value)}
                          placeholder="Custom chapter title..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <textarea
                          value={customChBody}
                          onChange={(e) => setCustomChBody(e.target.value)}
                          rows={6}
                          placeholder="Paste lecture notes, textbook excerpts, or full chapter text (separate sections with blank lines)..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => void handleAddCustomChapter()}
                            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950"
                          >
                            Save Offline Chapter to Book &amp; PDF
                          </button>
                        </div>
                      </div>
                    )}

                    {genNotice && (
                      <div
                        className={`rounded-lg px-3 py-2 text-xs font-medium ${
                          genNotice.type === 'error'
                            ? 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                            : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        }`}
                      >
                        {genNotice.text}
                      </div>
                    )}
                  </section>

                  {/* Continuous Next Course Navigation */}
                  {nextCourse && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white dark:border-slate-700">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Continue {discipline} Curriculum
                        </div>
                        <div className="mt-0.5 text-sm font-bold">
                          Next: {nextCourse.code} — {nextCourse.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCourse(nextCourse, 'studio');
                          readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                      >
                        <span>Continue Reading</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </article>
              </div>
            </div>
          )}

          {/* ── VIEW MODE 2: EMBEDDED CONTINUOUS PDF READER ────────────────── */}
          {viewMode === 'pdf' && (
            <div className="flex flex-1 flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPdfScope('course')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      pdfScope === 'course'
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    This Course ({activeCourse.code})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfScope('discipline')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      pdfScope === 'discipline'
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    <span>All {discipline} Courses</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfScope('all')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      pdfScope === 'all'
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <BookMarked className="h-3 w-3" />
                    <span>All 5 Disciplines (Master PDF)</span>
                  </button>
                  {activeUploadedRecord && (
                    <button
                      type="button"
                      onClick={() => setPdfScope('uploaded')}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        pdfScope === 'uploaded'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Uploaded PDF
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {pdfPageCount > 0 && <span>{pdfPageCount} pages</span>}
                  {pdfBlob && <span>· {formatSize(pdfBlob.size)}</span>}
                  <button
                    type="button"
                    disabled={pdfBuilding}
                    onClick={() => void buildPdfNow(pdfScope, true)}
                    className="font-semibold text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Rebuild PDF
                  </button>
                </div>
              </div>

              {pdfError && (
                <div className="m-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{pdfError}</span>
                </div>
              )}

              {pdfBuilding ? (
                <div className="flex h-[680px] flex-col items-center justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
                  <span className="font-semibold">
                    Compiling vector textbook PDF (
                    {pdfScope === 'all'
                      ? 'All 5 Disciplines Master Library'
                      : pdfScope === 'discipline'
                        ? `All ${discipline} Courses`
                        : activeCourse.code}
                    )...
                  </span>
                </div>
              ) : pdfUrl ? (
                <iframe
                  title={pdfFileName}
                  src={`${pdfUrl}#toolbar=1&navpanes=1&view=FitH`}
                  className={`w-full border-0 bg-slate-200 dark:bg-slate-950 ${
                    focusFullscreen ? 'h-[calc(100vh-195px)]' : 'h-[720px]'
                  }`}
                />
              ) : (
                <div className="flex h-[500px] items-center justify-center text-xs text-slate-500">
                  Click Rebuild PDF to preview your textbook.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
