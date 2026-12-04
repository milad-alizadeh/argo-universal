import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type AsyncStorage as PersisterStorage,
  type PersistedQuery,
  experimental_createQueryPersister,
} from '@tanstack/query-persist-client-core';
import { notifyManager } from '@tanstack/react-query';
import { keptForMs } from '../../kept-for';

/*
 * Where one Server's cache is kept on the Device (ADR-0045, amended 2026-11-24): TanStack's per-query persister over
 * the storage the App already uses, AsyncStorage on a phone and its localStorage on the web. Each query is a key of
 * its own under the Server's prefix, so one write is one query and a wipe is every key under the prefix.
 */

// Raised when the shape of a kept query changes, so an older copy is dropped rather than misread. 2: every key starts with its Server's id.
const buster = '2';

// A Server's keys, whatever its id holds; the colon ends the id, so no Server's prefix starts another's.
const prefixOf = (serverId: string): string =>
  `query-cache:${encodeURIComponent(serverId)}:`;

// A Server this Device has unpaired from, or that was removed, takes no more writes until it is paired again.
const forgotten = new Set<string>();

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

// The Device's storage as one Server's persister reads it; once the Server is forgotten, a write that was still queued does nothing.
export function serverCacheStorage(serverId: string): PersisterStorage {
  const prefix = prefixOf(serverId);

  return {
    // Storage that cannot be read holds nothing the App can use; it is read as empty.
    getItem: async (key) => {
      try {
        return await AsyncStorage.getItem(key);
      } catch {
        return null;
      }
    },
    // TanStack's persister does not await a write, so one the Device refuses is dropped here; the query is written again when it next changes.
    setItem: async (key, value) => {
      try {
        if (!forgotten.has(serverId)) await AsyncStorage.setItem(key, value);
      } catch {
        // The copy on the Device stays as it was.
      }
    },
    removeItem: async (key) => {
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        // A key that cannot be removed is read again, and dropped, next time.
      }
    },
    entries: () => entriesUnder(prefix),
  };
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
 * with an uncaught `CancelledError`. A read the query answered from the Server is fresh, so it is not asked again.
 */
function refetchesRestoredQueries(
  persisterFn: QueryPersister['persisterFn'],
): QueryPersister['persisterFn'] {
  return async (queryFn, context, query) => {
    const answer = await persisterFn(queryFn, context, query);

    // After the restore's own turn, which dates the query to when the Device kept it.
    notifyManager.schedule(() => {
      if (query.isStale()) query.fetch().catch(ignore);
    });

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
  forgotten.delete(serverId);
}

// Wipes everything kept for a Server: the Device was unpaired from it, or it was removed from the App.
export async function forgetServerCache(serverId: string): Promise<void> {
  forgotten.add(serverId);
  await serverQueryPersister(serverId).removeQueries();
}
