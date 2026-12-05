import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type AsyncStorage as PersisterStorage,
  type PersistedQuery,
  experimental_createQueryPersister,
} from '@tanstack/query-persist-client-core';
import { hashKey, notifyManager } from '@tanstack/react-query';
import { keptForMs } from '../../kept-for';
import { loadingTreesKey } from '../../query-cache';

/*
 * Where one Server's cache is kept on the Device (ADR-0045, amended 2026-11-24): TanStack's per-query persister over
 * the storage the App already uses, AsyncStorage on a phone and its localStorage on the web. Each query is a key of
 * its own under the Server's prefix, so one write is one query and a wipe is every key under the prefix.
 */

// 3 drops copies written while live updates could put Sessions in lists whose filters excluded them.
const buster = '3';

// A Server's keys, whatever its id holds; the colon ends the id, so no Server's prefix starts another's.
const prefixOf = (serverId: string): string =>
  `query-cache:${encodeURIComponent(serverId)}:`;

interface ServerCache {
  generation: object | null;
  pending: Promise<void>;
  wipe?: Promise<void>;
}

const caches = new Map<string, ServerCache>();

function cacheOf(serverId: string): ServerCache {
  const existing = caches.get(serverId);

  if (existing) return existing;

  const cache: ServerCache = { generation: {}, pending: Promise.resolve() };
  caches.set(serverId, cache);

  return cache;
}

// Each Server's wipe runs after any native write already in flight and before writes from the next pairing.
function queue(cache: ServerCache, change: () => Promise<void>): Promise<void> {
  const next = cache.pending.then(change).catch(() => {});
  cache.pending = next;

  return next;
}

type Entries = [key: string, value: string][];

async function entriesUnder(prefix: string): Promise<Entries> {
  try {
    return await readEntriesUnder(prefix);
  } catch {
    // Storage that cannot be read holds nothing the App can use.
    return [];
  }
}

async function readEntriesUnder(prefix: string): Promise<Entries> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
    key.startsWith(prefix),
  );

  const pairs = await AsyncStorage.multiGet(keys);

  return pairs.flatMap(([key, value]): Entries =>
    value === null ? [] : [[key, value]],
  );
}

async function storedValue(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

// An identical Skeleton can be skipped only once it was saved. A rejected write leaves no memo to suppress a retry.
async function sameSkeleton(key: string, value: string): Promise<boolean> {
  const saved = await storedValue(key);

  if (saved === null) return false;

  try {
    const previous: PersistedQuery = JSON.parse(saved);
    const next: PersistedQuery = JSON.parse(value);

    return (
      previous.buster === next.buster &&
      Date.now() - previous.state.dataUpdatedAt <= keptForMs &&
      JSON.stringify(previous.state.data) === JSON.stringify(next.state.data)
    );
  } catch {
    return false;
  }
}

// A persister belongs to the pairing it opened with, including callbacks that run after a re-pair.
export function serverCacheStorage(serverId: string): PersisterStorage {
  const prefix = prefixOf(serverId);
  const skeleton = `${prefix}-${hashKey(loadingTreesKey(serverId)).slice(0, -1)},`;
  const cache = cacheOf(serverId);
  const { generation } = cache;

  const active = (): boolean =>
    generation !== null && generation === cache.generation;

  const read = async <Value>(
    fetch: () => Promise<Value>,
    missing: Value,
  ): Promise<Value> => {
    if (!active()) return missing;

    await cache.wipe;

    const value = await fetch();

    return active() ? value : missing;
  };

  const change = (write: () => Promise<void>): Promise<void> =>
    queue(cache, async () => {
      if (active()) await write();
    });

  return {
    getItem: (key) => read(() => storedValue(key), null),
    // The persister does not await storage writes. The queue absorbs a refused write and still takes the next one.
    setItem: (key, value) =>
      change(async () => {
        if (!key.startsWith(skeleton) || !(await sameSkeleton(key, value)))
          await AsyncStorage.setItem(key, value);
      }),
    removeItem: (key) => change(() => AsyncStorage.removeItem(key)),
    entries: () => read(() => entriesUnder(prefix), []),
  };
}

const legacyLoadingTree = /^[^:]+:plugin-loading-tree:[^:]+:/;

async function removeKeys(match: (key: string) => boolean): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter(match);

  if (keys.length) await AsyncStorage.multiRemove(keys);
}

// The old Skeleton namespace had no expiration. Its keys are never restored by the per-query persister.
export async function expireLegacyLoadingTrees(): Promise<void> {
  await removeKeys((key) => legacyLoadingTree.test(key)).catch(() => {});
}

interface PersisterOptions {
  // The Device's own storage except where a story slows it down or breaks it.
  storage?: PersisterStorage;
  // How a query is written: the whole state, unless the caller trims it.
  serialize?: (kept: PersistedQuery) => string;
}

type QueryPersister = ReturnType<typeof experimental_createQueryPersister>;

const ignore = (): void => {};

/*
 * A query restored from the Device is asked again when it is stale, as TanStack's `refetchOnRestore` does, except
 * that this ask handles its own rejection. TanStack's leaves `query.fetch()` unhandled (5.108 still does), and when
 * another read of the query is already in flight that call hands back the read's own promise: the next cancel of
 * that read, a refresh's or a catch-up's `cancelRefetch` after a Server switch or a Connection drop, then rejects it
 * with an uncaught `CancelledError`. A Server response can already be stale when staleTime is zero.
 */
function refetchesRestoredQueries(
  persisterFn: QueryPersister['persisterFn'],
): QueryPersister['persisterFn'] {
  return async (queryFn, context, query) => {
    let fetchedFromServer = false;

    const answer = await persisterFn(
      (request) => {
        fetchedFromServer = true;

        return queryFn(request);
      },
      context,
      query,
    );

    if (!fetchedFromServer) {
      // After the restore's own turn, which dates the query to when the Device kept it.
      notifyManager.schedule(() => {
        if (query.isStale()) query.fetch().catch(ignore);
      });
    }

    return answer;
  };
}

export function serverQueryPersister(
  serverId: string,
  { storage = serverCacheStorage(serverId), serialize }: PersisterOptions = {},
): QueryPersister {
  const persister = experimental_createQueryPersister({
    storage,
    serialize,
    prefix: prefixOf(serverId),
    // The copy on the Device lives as long as the Feed and the Plugin page trees do in memory.
    maxAge: keptForMs,
    buster,
    refetchOnRestore: false,
  });

  return {
    ...persister,
    persisterFn: refetchesRestoredQueries(persister.persisterFn),
  };
}

// A Server paired again is written to again.
export function rememberServerCache(serverId: string): void {
  cacheOf(serverId).generation ??= {};
}

// Wipes everything kept for a Server: the Device was unpaired from it, or it was removed from the App.
export async function forgetServerCache(serverId: string): Promise<void> {
  const cache = cacheOf(serverId);
  const prefix = prefixOf(serverId);
  const legacy = `${serverId}:plugin-loading-tree:`;

  cache.generation = null;

  const wipe = queue(cache, () =>
    removeKeys((key) => key.startsWith(prefix) || key.startsWith(legacy)),
  );

  cache.wipe = wipe;
  await wipe;

  if (cache.wipe === wipe) cache.wipe = undefined;
}
