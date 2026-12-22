import { RecordingRecord } from '../types/studio';

const DB_NAME = 'qari_studio_db';
const DB_VERSION = 1;
const STORE_META = 'recordings_meta';
const STORE_AUDIO = 'recordings_audio';
const STORE_RAW = 'recordings_raw';
const STORE_BACKING = 'recordings_backing';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
      if (!db.objectStoreNames.contains(STORE_RAW)) {
        db.createObjectStore(STORE_RAW);
      }
      if (!db.objectStoreNames.contains(STORE_BACKING)) {
        db.createObjectStore(STORE_BACKING);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open offline storage.'));
  });

  return dbPromise;
}

function wrapRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

export async function listRecordings(): Promise<RecordingRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const store = tx.objectStore(STORE_META);
  const all = await wrapRequest<RecordingRecord[]>(store.getAll());
  return (all ?? []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getRecordingMeta(id: string): Promise<RecordingRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  return wrapRequest<RecordingRecord | undefined>(tx.objectStore(STORE_META).get(id));
}

export async function saveRecording(
  meta: RecordingRecord,
  audioBlob: Blob,
  rawBlob?: Blob
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_AUDIO, STORE_RAW], 'readwrite');
  tx.objectStore(STORE_META).put(meta);
  tx.objectStore(STORE_AUDIO).put(audioBlob, meta.id);
  if (rawBlob) {
    tx.objectStore(STORE_RAW).put(rawBlob, meta.id);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save recording locally.'));
  });
}

export async function updateRecordingMeta(meta: RecordingRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put(meta);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update recording.'));
  });
}

export async function getRecordingAudio(id: string): Promise<Blob | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  return wrapRequest<Blob | undefined>(tx.objectStore(STORE_AUDIO).get(id));
}

export async function getRecordingRawAudio(id: string): Promise<Blob | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_RAW, 'readonly');
  return wrapRequest<Blob | undefined>(tx.objectStore(STORE_RAW).get(id));
}

export async function updateRecordingAudio(meta: RecordingRecord, audioBlob: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_AUDIO], 'readwrite');
  tx.objectStore(STORE_META).put(meta);
  tx.objectStore(STORE_AUDIO).put(audioBlob, meta.id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update audio clip.'));
  });
}

export async function saveBackingTrack(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKING, 'readwrite');
  tx.objectStore(STORE_BACKING).put(blob, id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save backing track.'));
  });
}

export async function getBackingTrack(id: string): Promise<Blob | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKING, 'readonly');
  return wrapRequest<Blob | undefined>(tx.objectStore(STORE_BACKING).get(id));
}

export async function deleteBackingTrack(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKING, 'readwrite');
  tx.objectStore(STORE_BACKING).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete backing track.'));
  });
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_AUDIO, STORE_RAW, STORE_BACKING], 'readwrite');
  tx.objectStore(STORE_META).delete(id);
  tx.objectStore(STORE_AUDIO).delete(id);
  tx.objectStore(STORE_RAW).delete(id);
  tx.objectStore(STORE_BACKING).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete recording.'));
  });
}

export async function clearAllRecordings(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_AUDIO, STORE_RAW, STORE_BACKING], 'readwrite');
  tx.objectStore(STORE_META).clear();
  tx.objectStore(STORE_AUDIO).clear();
  tx.objectStore(STORE_RAW).clear();
  tx.objectStore(STORE_BACKING).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear recordings.'));
  });
}
