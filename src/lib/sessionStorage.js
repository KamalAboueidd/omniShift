import { memoryManager } from './memoryManager';

const DB_NAME = 'omnishift_session_db';
const DB_VERSION = 1;
const STORE_NAME = 'session';
const SESSION_KEY = 'active_workspace';

function openSessionDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

/**
 * Persists active workspace files and metadata in IndexedDB.
 */
export async function saveWorkspaceSession({ mode, targetMimeType, conversionState, files }) {
  if (!Array.isArray(files) || files.length === 0) {
    await clearWorkspaceSession();
    return;
  }

  let db = null;
  try {
    db = await openSessionDb();
    const serializableFiles = files.map((item) => ({
      id: item.id,
      name: item.name || item.fileName || item.file?.name || 'file',
      fileName: item.fileName || item.name || item.file?.name || 'file',
      size: item.size || item.originalBytes || item.file?.size || 0,
      originalBytes: item.originalBytes || item.size || item.file?.size || 0,
      type: item.type || item.file?.type || '',
      status: item.status || 'STAGED',
      phase: item.phase || '',
      error: item.error || null,
      outputFileName: item.outputFileName || null,
      telemetry: item.telemetry || null,
      file: item.file || null,
      blob: item.blob || null,
    }));

    const record = {
      version: 1,
      savedAt: Date.now(),
      mode: mode || 'image',
      targetMimeType: targetMimeType || 'image/webp',
      conversionState: conversionState === 'completed' ? 'completed' : 'staged',
      files: serializableFiles,
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, SESSION_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Gracefully ignore QuotaExceededError or restricted storage environments
  } finally {
    if (db) {
      try { db.close(); } catch { /* ignore */ }
    }
  }
}

/**
 * Restores previously persisted workspace files and regenerates fresh ObjectURLs.
 */
export async function loadWorkspaceSession() {
  let db = null;
  try {
    db = await openSessionDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SESSION_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });

    if (!record || !Array.isArray(record.files) || record.files.length === 0) {
      return null;
    }

    const restoredFiles = record.files.map((item) => {
      let restoredFile = item.file || null;
      if (restoredFile && !(restoredFile instanceof File)) {
        try {
          restoredFile = new File([restoredFile], item.fileName || item.name || 'file', {
            type: item.type || restoredFile.type || '',
          });
        } catch {
          // keep Blob fallback if File constructor is unavailable
        }
      }

      const downloadUrl = item.blob ? memoryManager.create(item.blob, 'batch-result') : null;

      return {
        ...item,
        file: restoredFile,
        downloadUrl,
      };
    });

    return {
      mode: record.mode || 'image',
      targetMimeType: record.targetMimeType || 'image/webp',
      conversionState: record.conversionState === 'completed' ? 'completed' : 'staged',
      files: restoredFiles,
    };
  } catch {
    return null;
  } finally {
    if (db) {
      try { db.close(); } catch { /* ignore */ }
    }
  }
}

/**
 * Clears any persisted workspace session from IndexedDB.
 */
export async function clearWorkspaceSession() {
  let db = null;
  try {
    db = await openSessionDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(SESSION_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  } finally {
    if (db) {
      try { db.close(); } catch { /* ignore */ }
    }
  }
}
