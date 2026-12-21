import type {
  CurriculumChapter,
  CurriculumStudioPrefs,
  UploadedBookRecord,
} from '../data/medicalCurriculumTypes';

const PREFS_STORAGE_KEY = 'qubee_fidel_curriculum_prefs_v1';
const DB_NAME = 'qubee_fidel_curriculum_library_v1';
const DB_VERSION = 1;
const STORE_GENERATED = 'generated_chapters';
const STORE_UPLOADS = 'uploaded_books';

export const DEFAULT_CURRICULUM_PREFS: CurriculumStudioPrefs = {
  autoOpenLast: true,
  fontScale: 'md',
  selectedBookByCourse: {},
  progressByCourse: {},
  lastOpened: null,
};

export function loadCurriculumPrefs(): CurriculumStudioPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_CURRICULUM_PREFS;
    const parsed = JSON.parse(raw) as Partial<CurriculumStudioPrefs>;
    return {
      autoOpenLast: parsed.autoOpenLast !== false,
      fontScale:
        parsed.fontScale === 'sm' || parsed.fontScale === 'lg' ? parsed.fontScale : 'md',
      selectedBookByCourse:
        parsed.selectedBookByCourse && typeof parsed.selectedBookByCourse === 'object'
          ? parsed.selectedBookByCourse
          : {},
      progressByCourse:
        parsed.progressByCourse && typeof parsed.progressByCourse === 'object'
          ? parsed.progressByCourse
          : {},
      lastOpened:
        parsed.lastOpened && typeof parsed.lastOpened === 'object' && typeof parsed.lastOpened.courseId === 'string'
          ? parsed.lastOpened
          : null,
    };
  } catch {
    return DEFAULT_CURRICULUM_PREFS;
  }
}

export function saveCurriculumPrefs(prefs: CurriculumStudioPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota limits
  }
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_GENERATED)) {
        db.createObjectStore(STORE_GENERATED, { keyPath: 'courseKey' });
      }
      if (!db.objectStoreNames.contains(STORE_UPLOADS)) {
        db.createObjectStore(STORE_UPLOADS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open curriculum DB'));
  });
}

interface GeneratedEntry {
  courseKey: string;
  courseId: string;
  bookId: string;
  chapters: CurriculumChapter[];
  updatedAt: string;
}

export async function loadAllGeneratedChapters(): Promise<Record<string, CurriculumChapter[]>> {
  try {
    const db = await openLibraryDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_GENERATED, 'readonly');
      const store = tx.objectStore(STORE_GENERATED);
      const req = store.getAll();
      req.onsuccess = () => {
        const out: Record<string, CurriculumChapter[]> = {};
        for (const row of (req.result || []) as GeneratedEntry[]) {
          if (row && typeof row.courseKey === 'string' && Array.isArray(row.chapters)) {
            out[row.courseKey] = row.chapters;
          }
        }
        resolve(out);
      };
      req.onerror = () => resolve({});
    });
  } catch {
    return {};
  }
}

export async function saveGeneratedChaptersForCourse(
  courseId: string,
  bookId: string,
  chapters: CurriculumChapter[]
): Promise<void> {
  try {
    const db = await openLibraryDb();
    const courseKey = `${courseId}::${bookId}`;
    const entry: GeneratedEntry = {
      courseKey,
      courseId,
      bookId,
      chapters,
      updatedAt: new Date().toISOString(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GENERATED, 'readwrite');
      tx.objectStore(STORE_GENERATED).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // non-fatal
  }
}

export async function deleteGeneratedChaptersForCourse(
  courseId: string,
  bookId: string
): Promise<void> {
  try {
    const db = await openLibraryDb();
    const courseKey = `${courseId}::${bookId}`;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_GENERATED, 'readwrite');
      tx.objectStore(STORE_GENERATED).delete(courseKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function loadAllUploadedBooks(): Promise<UploadedBookRecord[]> {
  try {
    const db = await openLibraryDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_UPLOADS, 'readonly');
      const req = tx.objectStore(STORE_UPLOADS).getAll();
      req.onsuccess = () => {
        const list = ((req.result || []) as UploadedBookRecord[]).filter(
          (r) => r && typeof r.id === 'string' && r.blob instanceof Blob
        );
        list.sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveUploadedBook(record: UploadedBookRecord): Promise<void> {
  const db = await openLibraryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_UPLOADS, 'readwrite');
    tx.objectStore(STORE_UPLOADS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store PDF locally.'));
  });
}

export async function deleteUploadedBook(id: string): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_UPLOADS, 'readwrite');
      tx.objectStore(STORE_UPLOADS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
