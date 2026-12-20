const CACHE_DB_NAME = 'qubee_fidel_segment_audio_cache_v1';
const CACHE_STORE_NAME = 'segments';
const MAX_CACHE_ENTRIES = 250;

export interface CachedSegmentAudioRecord {
  key: string;
  wavBlob: Blob;
  durationSec: number;
  createdAtMs: number;
  lastUsedMs: number;
}

function openSegmentCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
        const store = db.createObjectStore(CACHE_STORE_NAME, { keyPath: 'key' });
        store.createIndex('lastUsedMs', 'lastUsedMs', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed opening audio cache DB'));
  });
}

export async function buildSegmentCacheKey(parts: {
  engine: string;
  voice: string;
  language: string;
  text: string;
  style?: string;
  lexiconSig?: string;
}): Promise<string> {
  const raw = `${parts.engine}::${parts.voice}::${parts.language}::${parts.style ?? ''}::${parts.lexiconSig ?? ''}::${parts.text.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `seg_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${raw.length}`;
}

export async function getCachedSegmentAudio(key: string): Promise<Blob | null> {
  try {
    const db = await openSegmentCacheDb();
    const record = await new Promise<CachedSegmentAudioRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as CachedSegmentAudioRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record?.wavBlob) {
      db.close();
      return null;
    }
    try {
      const tx2 = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx2.objectStore(CACHE_STORE_NAME).put({ ...record, lastUsedMs: Date.now() });
    } catch {
      // ignore touch error
    }
    db.close();
    return record.wavBlob;
  } catch {
    return null;
  }
}

export async function putCachedSegmentAudio(
  key: string,
  wavBlob: Blob,
  durationSec = 0
): Promise<void> {
  if (!wavBlob || wavBlob.size < 44) return;
  try {
    const db = await openSegmentCacheDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      store.put({
        key,
        wavBlob,
        durationSec,
        createdAtMs: now,
        lastUsedMs: now,
      } satisfies CachedSegmentAudioRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Bounded LRU trim
    const allRows = await new Promise<CachedSegmentAudioRecord[]>((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as CachedSegmentAudioRecord[]) ?? []);
      req.onerror = () => resolve([]);
    });

    if (allRows.length > MAX_CACHE_ENTRIES) {
      allRows.sort((a, b) => a.lastUsedMs - b.lastUsedMs);
      const toDelete = allRows.slice(0, allRows.length - MAX_CACHE_ENTRIES);
      const txDel = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = txDel.objectStore(CACHE_STORE_NAME);
      for (const row of toDelete) {
        store.delete(row.key);
      }
    }
    db.close();
  } catch {
    // ignore quota errors silently
  }
}

export async function getSegmentAudioCacheStats(): Promise<{
  count: number;
  totalBytes: number;
}> {
  try {
    const db = await openSegmentCacheDb();
    const rows = await new Promise<CachedSegmentAudioRecord[]>((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as CachedSegmentAudioRecord[]) ?? []);
      req.onerror = () => resolve([]);
    });
    db.close();
    return {
      count: rows.length,
      totalBytes: rows.reduce((sum, r) => sum + (r.wavBlob?.size ?? 0), 0),
    };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function clearSegmentAudioCache(): Promise<void> {
  try {
    const db = await openSegmentCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}
