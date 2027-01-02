import type { SavedGameSummary } from '../types/chess';

const IDB_NAME = 'karsa_catur_db_v1';
const IDB_VERSION = 1;
const STORE_GAMES = 'games';
const STORE_SCOUTING = 'scoutingCache';

export interface StoredScoutingCacheEntry {
  username: string;
  expiresAt: number;
  report: unknown;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openKarsaIndexedDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_GAMES)) {
          db.createObjectStore(STORE_GAMES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SCOUTING)) {
          db.createObjectStore(STORE_SCOUTING, { keyPath: 'username' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGetAllGames(): Promise<SavedGameSummary[]> {
  const db = await openKarsaIndexedDb();
  if (!db) return [];
  return new Promise<SavedGameSummary[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_GAMES, 'readonly');
      const store = tx.objectStore(STORE_GAMES);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as SavedGameSummary[]) ?? [];
        list.sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbPutGames(games: SavedGameSummary[]): Promise<void> {
  const db = await openKarsaIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_GAMES, 'readwrite');
      const store = tx.objectStore(STORE_GAMES);
      store.clear();
      for (const g of games) {
        store.put(g);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDeleteGame(id: string): Promise<void> {
  const db = await openKarsaIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_GAMES, 'readwrite');
      tx.objectStore(STORE_GAMES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbGetAllScoutingEntries(): Promise<StoredScoutingCacheEntry[]> {
  const db = await openKarsaIndexedDb();
  if (!db) return [];
  return new Promise<StoredScoutingCacheEntry[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_SCOUTING, 'readonly');
      const req = tx.objectStore(STORE_SCOUTING).getAll();
      req.onsuccess = () => resolve((req.result as StoredScoutingCacheEntry[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbPutScoutingEntry(entry: StoredScoutingCacheEntry): Promise<void> {
  const db = await openKarsaIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SCOUTING, 'readwrite');
      tx.objectStore(STORE_SCOUTING).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbClearScoutingEntries(): Promise<void> {
  const db = await openKarsaIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SCOUTING, 'readwrite');
      tx.objectStore(STORE_SCOUTING).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
