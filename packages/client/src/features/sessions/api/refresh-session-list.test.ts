import type { AppRouter } from '@repo/engine/router';
import { experimental_createQueryPersister } from '@tanstack/query-persist-client-core';
import {
  type InfiniteData,
  InfiniteQueryObserver,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { describe, expect, it, vi } from 'vitest';
import { refreshSessionList } from './refresh-session-list';

const liveTitle = 'Check the live list';

const { list } = createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
  client: createTRPCClient<AppRouter>({ links: [] }),
  queryClient: new QueryClient(),
  keyPrefix: 'server-device',
}).session;

const listKey = list.queryKey({ archived: false });

const pagedListKey = list.infiniteQueryKey({ archived: false });

const listFilter = list.pathFilter();

const neverTooOld = Number.POSITIVE_INFINITY;

// The Server answers after the refresh has had its turn; a turn past that lets a stray rejection surface.
const serverAnswersMs = 50;

const settleMs = 100;

// Past the restore's own turn, and well before the Server answers.
const restoredMs = 10;

const sleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve): void => {
    setTimeout(resolve, ms);
  });

// Enough turns for a cancelled fetch, the fetch that replaces it and its answer.
const settleRounds = 20;

interface HeldSessionList {
  titles: string[];
  client: QueryClient;
  // Answers the fetches waiting now and the ones their answers start.
  settle: () => Promise<void>;
  watch: () => void;
  // Asks again for a reason of the list's own, as mounting a second view of it does.
  askAgain: () => void;
}

/*
 * A Server whose answers are held: a fetch answers the titles the list held when it was asked, so a
 * fetch that started before a change and finished after it answers without the change, as a slow
 * one does. A dropped ask ends at once, as a request whose Connection is closed does.
 */
function heldSessionList(): HeldSessionList {
  const waiting: (() => void)[] = [];

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const queryFn = ({ signal }: { signal: AbortSignal }): Promise<string[]> => {
    const asked = [...held.titles];

    return new Promise<string[]>((resolve, reject): void => {
      signal.addEventListener('abort', (): void => reject(signal.reason));
      waiting.push((): void => resolve(asked));
    });
  };

  const held: HeldSessionList = {
    titles: [],
    client,
    settle: async (): Promise<void> => {
      for (let round = 0; round < settleRounds; round += 1) {
        for (const answer of waiting.splice(0)) answer();
        await new Promise<void>((resolve): void => {
          setTimeout(resolve, 0);
        });
      }
    },
    watch: (): void => {
      new QueryObserver(client, { queryKey: listKey, queryFn }).subscribe(
        (): void => {},
      );
    },
    askAgain: (): void => void client.refetchQueries(listFilter),
  };

  return held;
}

const listedTitles = (client: QueryClient): string[] | undefined =>
  client.getQueryData<string[]>(listKey);

const keptKey = ['kept', JSON.stringify(listKey)].join('-');

const keptList = JSON.stringify({
  queryKey: listKey,
  queryHash: JSON.stringify(listKey),
  buster: '',
  state: { data: ['kept on the Device'], dataUpdatedAt: 1 },
});

// What the Device kept of a list whose reads failed or never answered: an entry with no rows.
const keptWithoutRows = JSON.stringify({
  queryKey: listKey,
  queryHash: JSON.stringify(listKey),
  buster: '',
  state: { data: undefined, dataUpdatedAt: 1 },
});

// The Server's answer, after the refresh has had its turn; a dropped ask ends at once.
const answer = ({ signal }: { signal: AbortSignal }): Promise<string[]> =>
  new Promise<string[]>((resolve, reject): void => {
    signal.addEventListener('abort', (): void => reject(signal.reason));
    setTimeout((): void => resolve([liveTitle]), serverAnswersMs);
  });

interface Restored {
  held: HeldSessionList;
  uncaught: Error[];
}

/*
 * A list the persister restores from the Device, if the Device holds one, whose fetch from the Server is still in
 * flight when a live update refreshes it; whatever that leaves rejected and unhandled is collected.
 */
async function refreshWhileRestoring(
  stored: Map<string, string>,
  paged = false,
): Promise<Restored> {
  const persister = experimental_createQueryPersister({
    prefix: 'kept',
    maxAge: neverTooOld,
    storage: {
      getItem: async (key): Promise<string | null> => stored.get(key) ?? null,
      setItem: async (key, value): Promise<void> => void stored.set(key, value),
      removeItem: async (key): Promise<void> => void stored.delete(key),
    },
  });

  const held = heldSessionList();

  // The Sessions list reads in pages, as `session.list` does, here with nothing on the Device; the others read one answer.
  if (paged)
    new InfiniteQueryObserver(held.client, {
      queryKey: pagedListKey,
      queryFn: answer,
      initialPageParam: null,
      getNextPageParam: (): null => null,

      staleTime: 0,
    }).subscribe((): void => {});
  else
    new QueryObserver(held.client, {
      queryKey: listKey,
      queryFn: answer,
      persister: persister.persisterFn,
      staleTime: 0,
    }).subscribe((): void => {});

  const uncaught: Error[] = [];

  const remember = (reason: Error): void => {
    uncaught.push(reason);
  };

  process.on('unhandledRejection', remember);

  try {
    await vi.waitFor((): void => {
      expect(
        held.client.getQueryState(paged ? pagedListKey : listKey)?.fetchStatus,
      ).toBe('fetching');
    });
    // The update arrives once the restore has had its turn, while the Server's answer is still on its way.
    await sleep(restoredMs);
    await refreshSessionList(held.client, listFilter);
    await sleep(settleMs);
  } finally {
    process.off('unhandledRejection', remember);
  }

  return { held, uncaught };
}

describe('refreshing the Sessions list for a live update', () => {
  it('lists a Session the update announced while a fetch was in flight', async () => {
    const held = heldSessionList();
    held.watch();
    await held.settle();
    expect(listedTitles(held.client)).toStrictEqual([]);
    held.askAgain();
    held.titles = [liveTitle];

    const refreshed = refreshSessionList(held.client, listFilter);
    await held.settle();
    await refreshed;

    expect(listedTitles(held.client)).toStrictEqual([liveTitle]);
  });

  it('lists a Session the update announced while the first fetch was in flight', async () => {
    const held = heldSessionList();
    // A page opened a moment ago has asked for its first list and has nothing to show yet.
    held.watch();
    held.titles = [liveTitle];

    const refreshed = refreshSessionList(held.client, listFilter);
    await held.settle();
    await refreshed;

    expect(listedTitles(held.client)).toStrictEqual([liveTitle]);
  });

  it('leaves nothing uncaught when it replaces the fetch a restore from the Device started', async () => {
    const { held, uncaught } = await refreshWhileRestoring(
      new Map([[keptKey, keptList]]),
    );

    expect(uncaught).toStrictEqual([]);
    expect(listedTitles(held.client)).toStrictEqual([liveTitle]);
  });

  // The Device kept the list without rows, so restoring it asks again while the first fetch is still on its way.
  it('leaves nothing uncaught when the Device kept the list without rows', async () => {
    const { held, uncaught } = await refreshWhileRestoring(
      new Map([[keptKey, keptWithoutRows]]),
    );

    expect(uncaught).toStrictEqual([]);
    expect(listedTitles(held.client)).toStrictEqual([liveTitle]);
  });

  // A Server the App has just moved to has no list on the Device, so its first fetch has no rows to fall back on.
  it('leaves nothing uncaught when it replaces a first fetch that has no rows yet', async () => {
    const { held, uncaught } = await refreshWhileRestoring(new Map());

    expect(uncaught).toStrictEqual([]);
    expect(listedTitles(held.client)).toStrictEqual([liveTitle]);
  });

  // The Sessions list a Server switch opens is paged and has no rows cached for that Server yet.
  it('leaves nothing uncaught when it replaces the first page of a paged list', async () => {
    const { held, uncaught } = await refreshWhileRestoring(new Map(), true);

    expect(uncaught).toStrictEqual([]);
    expect(
      held.client.getQueryData<InfiniteData<string[]>>(pagedListKey)?.pages,
    ).toStrictEqual([[liveTitle]]);
  });
});
