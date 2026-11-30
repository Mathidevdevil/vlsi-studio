/**
 * IndexedDB autosave and recovery storage for VLSI Studio projects.
 */

import type { Library } from '../core';
import { deserializeLibrary, serializeLibrary } from './json';

const DB_NAME = 'vlsi_studio_autosave';
const STORE_NAME = 'snapshots';
const RECORD_KEY = 'latest';

export interface AutosaveSnapshot {
  readonly savedAt: number;
  readonly libraryName: string;
  readonly topCellName: string;
  readonly payloadJson: string;
}

function openAutosaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(new Error(req.error?.message ?? 'Failed to open IndexedDB'));
    };
  });
}

export async function saveAutosaveSnapshot(library: Library): Promise<void> {
  try {
    const db = await openAutosaveDb();
    const snapshot: AutosaveSnapshot = {
      savedAt: Date.now(),
      libraryName: library.name,
      topCellName: library.topCellName,
      payloadJson: serializeLibrary(library),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, RECORD_KEY);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(new Error(tx.error?.message ?? 'Autosave write error'));
      };
    });
    db.close();
  } catch {
    // Best-effort autosave; silently ignore in restricted environments
  }
}

export async function loadAutosaveSnapshot(): Promise<{
  snapshot: AutosaveSnapshot;
  library: Library;
} | null> {
  try {
    const db = await openAutosaveDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(new Error(req.error?.message ?? 'Autosave read error'));
      };
    });
    db.close();
    if (!raw || typeof raw !== 'object') return null;
    const snap = raw as AutosaveSnapshot;
    if (typeof snap.payloadJson !== 'string' || typeof snap.savedAt !== 'number') return null;
    const library = deserializeLibrary(snap.payloadJson);
    return { snapshot: snap, library };
  } catch {
    return null;
  }
}

export async function clearAutosaveSnapshot(): Promise<void> {
  try {
    const db = await openAutosaveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(new Error(tx.error?.message ?? 'Autosave clear error'));
      };
    });
    db.close();
  } catch {
    // Ignore
  }
}
