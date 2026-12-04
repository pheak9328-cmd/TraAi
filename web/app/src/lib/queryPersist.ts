import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import { openDB, type IDBPDatabase } from 'idb';
import { onIdle } from '@/lib/idle';

const DB_NAME = 'traspotify-query-cache';
const DB_VERSION = 2;
const STORE_NAME = 'queries';
const UPDATED_AT_INDEX = 'by_updatedAt';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PERSIST_SCOPES = new Set(['home', 'explore', 'categories', 'charts', 'library']);

interface CachedEntry {
  key: string;
  queryKey: QueryKey;
  data: unknown;
  updatedAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion, _newVersion, transaction) {
        const store = db.objectStoreNames.contains(STORE_NAME)
          ? transaction.objectStore(STORE_NAME)
          : db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        if (!store.indexNames.contains(UPDATED_AT_INDEX)) {
          store.createIndex(UPDATED_AT_INDEX, 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

function isPersistable(queryKey: QueryKey): boolean {
  if (!Array.isArray(queryKey) || queryKey[0] !== 'music') return false;
  return typeof queryKey[1] === 'string' && PERSIST_SCOPES.has(queryKey[1]);
}

function serializeData(queryKey: QueryKey, data: unknown): unknown {
  if (Array.isArray(queryKey) && queryKey[1] === 'home' && data && typeof data === 'object' && 'pages' in data) {
    const infinite = data as InfiniteData<{ data: unknown; next?: unknown }>;
    const firstPage = infinite.pages[0];
    if (!firstPage) return null;
    return {
      pages: [{ data: firstPage.data, next: null }],
      pageParams: [null],
    };
  }
  return data;
}

async function pruneExpired(db: IDBPDatabase, cutoff: number): Promise<void> {
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const index = tx.store.index(UPDATED_AT_INDEX);
  let cursor = await index.openKeyCursor(IDBKeyRange.upperBound(cutoff));
  while (cursor) {
    await tx.store.delete(cursor.primaryKey);
    cursor = await cursor.continue();
  }
  await tx.done;
}

export function initQueryPersistence(queryClient: QueryClient): void {
  const dbP = getDb();
  if (!dbP) return;

  // Hydrate ONLY fresh entries using the `by_updatedAt` index so startup skips stale rows.
  void dbP
    .then(async (db) => {
      const cutoff = Date.now() - MAX_AGE_MS;
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.store.index(UPDATED_AT_INDEX);
      const entries = (await index.getAll(IDBKeyRange.lowerBound(cutoff))) as CachedEntry[];
      await tx.done;

      for (const entry of entries) {
        if (!entry || entry.data === null || entry.data === undefined) continue;
        const existing = queryClient.getQueryData(entry.queryKey);
        if (existing === undefined) {
          queryClient.setQueryData(entry.queryKey, entry.data, { updatedAt: entry.updatedAt });
        }
      }

      // Clean expired records in the background once the browser is idle.
      onIdle(() => {
        void pruneExpired(db, cutoff).catch(() => undefined);
      }, 3000);
    })
    .catch(() => {});

  let pendingWrites = new Map<string, CachedEntry>();
  let cancelFlush: (() => void) | null = null;

  const scheduleFlush = () => {
    if (cancelFlush) return;
    cancelFlush = onIdle(() => {
      cancelFlush = null;
      const batch = Array.from(pendingWrites.values());
      pendingWrites = new Map();
      if (batch.length === 0) return;
      void dbP
        .then(async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          for (const entry of batch) {
            void tx.store.put(entry);
          }
          await tx.done;
        })
        .catch(() => undefined);
    }, 1200);
  };

  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const { queryKey, state } = event.query;
    if (!isPersistable(queryKey) || state.data === undefined) return;
    const cleaned = serializeData(queryKey, state.data);
    if (cleaned === null || cleaned === undefined) return;
    const key = JSON.stringify(queryKey);
    pendingWrites.set(key, {
      key,
      queryKey,
      data: cleaned,
      updatedAt: state.dataUpdatedAt || Date.now(),
    });
    scheduleFlush();
  });
}
