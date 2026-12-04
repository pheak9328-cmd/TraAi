import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import { openDB, type IDBPDatabase } from 'idb';
import { onIdle } from '@/lib/idle';

const DB_NAME = 'traspotify-query-cache';
const STORE_NAME = 'queries';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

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
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

function isPersistable(queryKey: QueryKey): boolean {
  if (!Array.isArray(queryKey) || queryKey[0] !== 'music') return false;
  const scope = queryKey[1];
  return scope === 'home' || scope === 'explore' || scope === 'categories';
}

function serializeData(queryKey: QueryKey, data: unknown): unknown {
  // Home is an infinite query whose page objects carry a `next` continuation function.
  // Strip functions before storing in IndexedDB so structured clone succeeds cleanly.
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

/**
 * Hydrates recently cached Home / Explore queries from IndexedDB at startup
 * so returning users see music immediately while fresh data loads in the background.
 */
export function initQueryPersistence(queryClient: QueryClient): void {
  const dbP = getDb();
  if (!dbP) return;

  void dbP
    .then(async (db) => {
      const entries = (await db.getAll(STORE_NAME)) as CachedEntry[];
      const now = Date.now();
      for (const entry of entries) {
        if (!entry || now - entry.updatedAt > MAX_AGE_MS) {
          void db.delete(STORE_NAME, entry.key).catch(() => undefined);
          continue;
        }
        // Only seed if the query doesn't already have fresher live data.
        const existing = queryClient.getQueryData(entry.queryKey);
        if (existing === undefined && entry.data !== null && entry.data !== undefined) {
          queryClient.setQueryData(entry.queryKey, entry.data, { updatedAt: entry.updatedAt });
        }
      }
    })
    .catch(() => {
      // Storage unavailable (e.g. strict privacy mode) — degrade gracefully.
    });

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
    }, 1500);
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
