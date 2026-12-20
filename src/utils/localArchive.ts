import type { DocumentProject, ExportSettings, GeneratedBook } from '../types/studio';

export type ExportArtifactKind =
  | 'docx'
  | 'doc'
  | 'pdf'
  | 'epub'
  | 'odt'
  | 'rtf'
  | 'html'
  | 'md'
  | 'txt'
  | 'tex'
  | 'fb2'
  | 'json'
  | 'csv'
  | 'zip'
  | 'cover'
  | 'audio'
  | 'video'
  | 'backup'
  | 'mobile-app';

export interface SavedExportRecord {
  id: string;
  title: string;
  fileName: string;
  kind: ExportArtifactKind;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  createdAt: string;
}

const DB_NAME = 'qubee_fidel_local_exports_db';
const DB_VERSION = 2;
const STORE_NAME = 'files';
const WORKSPACE_STORE_NAME = 'workspace';
const MANIFEST_STORAGE_KEY = 'qubee_fidel_export_manifest_v1';

function openExportsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WORKSPACE_STORE_NAME)) {
        db.createObjectStore(WORKSPACE_STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local export store.'));
  });
}

export async function saveWorkspaceStateToIndexedDb<T>(
  key: 'projects' | 'books',
  value: T
): Promise<void> {
  try {
    const db = await openExportsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WORKSPACE_STORE_NAME, 'readwrite');
      tx.objectStore(WORKSPACE_STORE_NAME).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to persist workspace state.'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/availability errors silently
  }
}

export async function loadWorkspaceStateFromIndexedDb<T>(
  key: 'projects' | 'books'
): Promise<T | null> {
  try {
    const db = await openExportsDb();
    const row = await new Promise<{ key: string; value: T } | undefined>((resolve, reject) => {
      const tx = db.transaction(WORKSPACE_STORE_NAME, 'readonly');
      const req = tx.objectStore(WORKSPACE_STORE_NAME).get(key);
      req.onsuccess = () =>
        resolve(req.result as { key: string; value: T } | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to load workspace state.'));
    });
    db.close();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

function syncManifestToLocalStorage(records: SavedExportRecord[]) {
  try {
    localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore quota limits on manifest mirror
  }
}

export async function saveExportedFileToLocalStore(input: {
  title: string;
  fileName: string;
  kind: ExportArtifactKind;
  mimeType: string;
  blob: Blob;
  durationSec?: number;
}): Promise<SavedExportRecord> {
  const record: SavedExportRecord = {
    id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title,
    fileName: input.fileName,
    kind: input.kind,
    mimeType: input.mimeType,
    sizeBytes: input.blob.size,
    durationSec: input.durationSec,
    createdAt: new Date().toISOString(),
  };

  const db = await openExportsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ ...record, blob: input.blob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save file to local storage.'));
  });
  db.close();

  const all = await listSavedExportsFromLocalStore();
  syncManifestToLocalStorage(all);
  return record;
}

export async function listSavedExportsFromLocalStore(): Promise<SavedExportRecord[]> {
  try {
    const db = await openExportsDb();
    const rows = await new Promise<Array<SavedExportRecord & { blob?: Blob }>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as Array<SavedExportRecord & { blob?: Blob }>) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read local export store.'));
    });
    db.close();

    const metadataOnly: SavedExportRecord[] = rows
      .map(({ blob: _omit, ...rest }) => rest)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    syncManifestToLocalStorage(metadataOnly);
    return metadataOnly;
  } catch {
    try {
      const fallback = localStorage.getItem(MANIFEST_STORAGE_KEY);
      return fallback ? (JSON.parse(fallback) as SavedExportRecord[]) : [];
    } catch {
      return [];
    }
  }
}

export async function getSavedExportBlob(id: string): Promise<Blob | null> {
  const db = await openExportsDb();
  const row = await new Promise<(SavedExportRecord & { blob?: Blob }) | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () =>
        resolve(req.result as (SavedExportRecord & { blob?: Blob }) | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to load saved export blob.'));
    }
  );
  db.close();
  return row?.blob ?? null;
}

export async function deleteSavedExport(id: string): Promise<void> {
  const db = await openExportsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete saved export.'));
  });
  db.close();
  const all = await listSavedExportsFromLocalStore();
  syncManifestToLocalStorage(all);
}

export async function clearAllSavedExports(): Promise<void> {
  const db = await openExportsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear local exports.'));
  });
  db.close();
  syncManifestToLocalStorage([]);
}

export function triggerLocalFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function canShareBlobFile(fileName: string, mimeType: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare !== 'function' || typeof File === 'undefined') {
    return false;
  }
  try {
    const probe = new File([''], fileName, { type: mimeType || 'application/octet-stream' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mimeType = mimeMatch?.[1] || 'image/png';
  const binary = atob(base64 ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function buildWorkspaceBackupBlob(data: {
  projects: DocumentProject[];
  books: GeneratedBook[];
  settings: ExportSettings;
}): Blob {
  const payload = {
    schema: 'qubee-fidel-studio-backup-v1',
    exportedAt: new Date().toISOString(),
    ...data,
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
}
