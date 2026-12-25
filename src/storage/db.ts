import type { PlannerState } from '../domain/types';
import { validatePlannerState } from './schema';

const DB_NAME = 'airforce-crew-leave-db';
const DB_VERSION = 1;
const STORE_NAME = 'planner';
const STATE_KEY = 'current';

export type StorageLoadResult =
  | { status: 'empty' }
  | { status: 'ok'; state: PlannerState }
  | { status: 'corrupted'; rawText: string; error: string };

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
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
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadStateFromIDBResult(): Promise<StorageLoadResult> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        db.close();
        if (req.result === undefined || req.result === null) {
          resolve({ status: 'empty' });
          return;
        }
        const validated = validatePlannerState(req.result);
        if (validated.ok) {
          resolve({ status: 'ok', state: validated.state });
        } else {
          let rawText = '';
          try {
            rawText = JSON.stringify(req.result, null, 2);
          } catch {
            rawText = String(req.result);
          }
          resolve({ status: 'corrupted', rawText, error: validated.error });
        }
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return { status: 'empty' };
  }
}

export async function loadStateFromIDB(): Promise<PlannerState | null> {
  const res = await loadStateFromIDBResult();
  return res.status === 'ok' ? res.state : null;
}

export async function saveStateToIDB(state: PlannerState): Promise<boolean> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(true);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return false;
  }
}

export async function clearIDB(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(STATE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}
