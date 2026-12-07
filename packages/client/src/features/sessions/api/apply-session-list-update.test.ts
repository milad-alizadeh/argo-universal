import type {
  SessionInfo,
  SessionListInput,
  SessionListOutput,
  SessionListUpdate,
} from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { sessionRows } from '@repo/mocks/app';
import {
  type InfiniteData,
  InfiniteQueryObserver,
  QueryClient,
  type QueryFilters,
  QueryObserver,
} from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { TRPC } from '#features/connection';
import {
  applySessionListUpdate as affectedQueries,
  createSessionListUpdater,
} from './apply-session-list-update';
import { refreshSessionList } from './refresh-session-list';

const applySessionListUpdate = (
  client: QueryClient,
  filters: QueryFilters,
  update: SessionListUpdate,
): boolean => affectedQueries(client, filters, update).length > 0;

const proxyFor = (serverId: string): TRPC =>
  createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: new QueryClient(),
    keyPrefix: serverId,
  });

const serverId = 'studio';

const trpc = proxyFor(serverId);

const list = trpc.session.list.pathFilter();

const keyFor = (input: SessionListInput): readonly unknown[] =>
  trpc.session.list.infiniteQueryKey(input);

const listKey = keyFor({});

const session = (
  sessionId: string,
  createdAt: number,
  extra: Partial<SessionInfo> = {},
): SessionInfo => ({
  ...sessionRows.idle,
  sessionId,
  createdAt,
  title: sessionId,
  activity: '',
  ...extra,
});

function listWith(
  sessions: SessionInfo[],
  nextCursor: string | null,
  input: SessionListInput = {},
): QueryClient {
  const client = new QueryClient();

  const data: InfiniteData<SessionListOutput, null> = {
    pages: [{ sessions, nextCursor }],
    pageParams: [null],
  };

  client.setQueryData(keyFor(input), data);

  return client;
}

const shown = (client: QueryClient): SessionInfo[] =>
  (
    client.getQueryData<InfiniteData<SessionListOutput>>(listKey)?.pages ?? []
  ).flatMap((page): SessionInfo[] => page.sessions);

// A running Session's row moves `updatedAt` about once a second; redrawing the whole list for it heated phones.
it('keeps the loaded list as it is when only the row write time moved', () => {
  const client = listWith([session('b', 2), session('a', 1)], null);
  const before = client.getQueryData(listKey);

  const asks = applySessionListUpdate(client, list, {
    type: 'changed',
    session: session('b', 2, { updatedAt: sessionRows.idle.updatedAt + 1 }),
  });

  expect(asks).toBe(false);
  expect(client.getQueryData(listKey)).toBe(before);
});

it('places a row whose shown facts changed, with its latest write time', () => {
  const client = listWith([session('b', 2), session('a', 1)], null);

  const changed = session('b', 2, {
    title: 'Renamed',
    updatedAt: sessionRows.idle.updatedAt + 1,
  });

  applySessionListUpdate(client, list, { type: 'changed', session: changed });

  expect(shown(client)[0]).toEqual(changed);
});

describe('applying a live update to the loaded Sessions list', () => {
  it('refreshes ordinary query results while updating infinite rows', () => {
    const client = listWith([session('a', 1)], null);
    const queryKey = trpc.session.list.queryKey({});

    const ordinary: SessionListOutput = {
      sessions: [session('a', 1)],
      nextCursor: null,
    };

    client.setQueryData(queryKey, ordinary);

    const asks = applySessionListUpdate(client, list, {
      type: 'changed',
      session: session('a', 1, { title: 'Renamed' }),
    });

    expect(asks).toBe(true);
    expect(shown(client)[0]?.title).toBe('Renamed');
    expect(client.getQueryData(queryKey)).toBe(ordinary);
  });

  it('does not ask again for an unrelated Plugin Session row', () => {
    const client = new QueryClient();

    const trpc = createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
      client: createTRPCClient<AppRouter>({ links: [] }),
      queryClient: client,
      keyPrefix: serverId,
    });

    const key = trpc.session.list.queryKey({ sessionId: 'b' });
    const unrelated = { sessions: [session('b', 2)], nextCursor: null };

    client.setQueryData(key, unrelated);

    expect(
      applySessionListUpdate(client, trpc.session.list.pathFilter(), {
        type: 'changed',
        session: session('a', 1, { title: 'Renamed' }),
      }),
    ).toBe(false);
    expect(client.getQueryData(key)).toBe(unrelated);
  });

  it('replaces a changed row where it sits and asks nothing', () => {
    const client = listWith([session('b', 2), session('a', 1)], null);

    const asks = applySessionListUpdate(client, list, {
      type: 'changed',
      session: session('b', 2, { activity: 'Reading' }),
    });

    expect(asks).toBe(false);
    expect(shown(client).map((row) => [row.sessionId, row.activity])).toEqual([
      ['b', 'Reading'],
      ['a', ''],
    ]);
  });

  it('shows a rename at once without asking', () => {
    const client = listWith([session('a', 1)], null);

    const asks = applySessionListUpdate(client, list, {
      type: 'changed',
      session: session('a', 1, { title: 'Renamed' }),
    });

    expect(asks).toBe(false);
    expect(shown(client)[0]?.title).toBe('Renamed');
  });

  it('shows a newly listed Session on receipt of its live row', () => {
    const client = listWith([session('older', 1)], 'more');

    applySessionListUpdate(client, list, {
      type: 'changed',
      session: session('new', 9),
    });

    expect(shown(client).map((row) => row.sessionId)).toEqual(['new', 'older']);
  });

  it('asks again for a new Session, an archive, and a removal', () => {
    const asked = [
      { type: 'changed', session: session('new', 9) },
      { type: 'changed', session: session('a', 1, { archivedAt: 5 }) },
      { type: 'removed', sessionId: 'a' },
    ] as const;

    expect(
      asked.map((update) => {
        const client = listWith([session('a', 1)], null, { archived: false });

        return applySessionListUpdate(client, list, update);
      }),
    ).toEqual([true, true, true]);
  });

  it('makes no list request when an already-dropped archive is replayed beside an unrelated Plugin row', async () => {
    const client = listWith([], null, { archived: false });

    const ordinary: SessionListOutput = {
      sessions: [session('plugin-row', 1)],
      nextCursor: null,
    };

    const queryKey = trpc.session.list.queryKey({ sessionId: 'plugin-row' });
    let reads = 0;
    client.setQueryData(queryKey, ordinary);

    const stop = new QueryObserver(client, {
      queryKey,
      staleTime: Infinity,
      queryFn: async (): Promise<SessionListOutput> => {
        reads += 1;

        return ordinary;
      },
    }).subscribe(() => {});

    try {
      if (
        applySessionListUpdate(client, list, {
          type: 'changed',
          session: session('archived', 2, { archivedAt: 5 }),
        })
      )
        await refreshSessionList(client, list);

      expect(reads).toBe(0);
      expect(
        client.getQueryData<InfiniteData<SessionListOutput>>(
          keyFor({ archived: false }),
        )?.pages[0]?.sessions,
      ).toEqual([]);
    } finally {
      stop();
    }
  });

  it('moves a restored Session back to the active list on its own Server', () => {
    const row = session('restored', 1, { archivedAt: 5 });
    const client = listWith([row], null, { archived: true });

    const empty = {
      pages: [{ sessions: [], nextCursor: null }],
      pageParams: [null],
    };

    const activeKey = keyFor({ archived: false });
    const archivedKey = keyFor({ archived: true });

    const otherKey = proxyFor('laptop').session.list.infiniteQueryKey({
      archived: false,
    });

    client.setQueryData(activeKey, empty);
    client.setQueryData(otherKey, empty);

    const active = { ...row, archivedAt: null };
    expect(
      applySessionListUpdate(client, list, {
        type: 'changed',
        session: active,
      }),
    ).toBe(true);

    expect(
      client.getQueryData<InfiniteData<SessionListOutput>>(activeKey)?.pages[0]
        ?.sessions,
    ).toEqual([active]);
    expect(client.getQueryData(archivedKey)).toEqual(empty);
    expect(client.getQueryData(otherKey)).toEqual(empty);
  });

  it('asks nothing for a row older than the last loaded page', () => {
    const client = listWith([session('b', 20), session('a', 10)], 'more');

    expect(
      applySessionListUpdate(client, list, {
        type: 'changed',
        session: session('old', 3),
      }),
    ).toBe(false);
  });
});

const page = (...sessions: SessionInfo[]): SessionListOutput => ({
  sessions,
  nextCursor: null,
});

interface WatchedLists {
  client: QueryClient;
  list: TRPC['session']['list'];
  update: (update: SessionListUpdate) => void;
}

function watchedLists(): WatchedLists {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });

  const {
    session: { list },
  } = createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: client,
    keyPrefix: serverId,
  });

  return {
    client,
    list,
    update: createSessionListUpdater(client, list.pathFilter()),
  };
}

it('refreshes active membership and marks inactive membership stale without fetching unrelated rows', async () => {
  const { client, list, update } = watchedLists();
  const archived = session('a', 1, { archivedAt: 5 });

  const related = {
    ...list.queryOptions({ sessionId: 'a', archived: false }),
    initialData: page(session('a', 1)),
    queryFn: vi.fn<() => Promise<SessionListOutput>>(async () => page()),
  };

  const unrelated = {
    ...list.queryOptions({ sessionId: 'b' }),
    initialData: page(session('b', 2)),
    queryFn: vi.fn<() => Promise<SessionListOutput>>(async () =>
      page(session('b', 2)),
    ),
  };

  let archivedPage = page(archived);

  const inactive = {
    ...list.queryOptions({ sessionId: 'a', archived: true }),
    initialData: page(),
    queryFn: vi.fn<() => Promise<SessionListOutput>>(async () => archivedPage),
  };

  const archivedRow = new QueryObserver(client, inactive);

  onTestFinished(new QueryObserver(client, related).subscribe(() => {}));
  onTestFinished(new QueryObserver(client, unrelated).subscribe(() => {}));

  update({ type: 'changed', session: archived });
  await vi.waitFor(() => {
    expect(client.getQueryData(related.queryKey)).toEqual(page());
    expect(client.getQueryState(inactive.queryKey)?.isInvalidated).toBe(true);
  });
  expect(related.queryFn).toHaveBeenCalledTimes(1);
  expect(unrelated.queryFn).not.toHaveBeenCalled();
  expect(inactive.queryFn).not.toHaveBeenCalled();
  expect(client.getQueryData(unrelated.queryKey)).toBe(unrelated.initialData);

  onTestFinished(archivedRow.subscribe(() => {}));
  await vi.waitFor(() =>
    expect(client.getQueryData(inactive.queryKey)).toEqual(page(archived)),
  );
  expect(inactive.queryFn).toHaveBeenCalledTimes(1);

  archivedPage = page();
  update({ type: 'removed', sessionId: 'a' });
  await vi.waitFor(() =>
    expect(client.getQueryData(inactive.queryKey)).toEqual(page()),
  );
  expect(inactive.queryFn).toHaveBeenCalledTimes(2);
  expect(related.queryFn).toHaveBeenCalledTimes(1);
  expect(unrelated.queryFn).not.toHaveBeenCalled();
});

it('keeps the live row while replacing an older in-flight page reply', async () => {
  const { client, list, update } = watchedLists();
  const old = page(session('a', 1));
  const renamed = session('a', 1, { title: 'Renamed' });
  const live = page(renamed);
  const oldReply = Promise.withResolvers<SessionListOutput>();
  const freshReply = Promise.withResolvers<SessionListOutput>();

  const asks = vi
    .fn<() => Promise<SessionListOutput>>()
    .mockReturnValueOnce(oldReply.promise)
    .mockReturnValueOnce(freshReply.promise);

  const options = {
    ...list.infiniteQueryOptions({}, { getNextPageParam: () => null }),
    initialData: { pages: [old], pageParams: [null] },
    queryFn: (): Promise<SessionListOutput> => asks(),
  };

  const listObserver = new InfiniteQueryObserver(client, options);

  onTestFinished(listObserver.subscribe(() => {}));
  void listObserver.refetch();
  expect(asks).toHaveBeenCalledTimes(1);

  update({ type: 'changed', session: renamed });
  expect(listObserver.getCurrentResult().data?.pages).toEqual([live]);
  await vi.waitFor(() => expect(asks).toHaveBeenCalledTimes(2));
  expect(listObserver.getCurrentResult().data?.pages).toEqual([live]);

  oldReply.resolve(old);
  freshReply.resolve(live);
  await vi.waitFor(() => {
    const result = listObserver.getCurrentResult();

    expect(result.fetchStatus).toBe('idle');
    expect(result.data?.pages).toEqual([live]);
  });
});

it('does not show a Session that stopped matching during a pending search', async () => {
  const { client, list, update } = watchedLists();
  const loaded = page(session('a', 1, { title: 'Fix the watcher' }));
  const formerMatch = session('b', 2, { title: 'Fix the request' });
  const held = Promise.withResolvers<SessionListOutput>();

  const asks = vi
    .fn<() => Promise<SessionListOutput>>()
    .mockReturnValueOnce(held.promise)
    .mockResolvedValueOnce(loaded);

  const listObserver = new InfiniteQueryObserver(client, {
    ...list.infiniteQueryOptions(
      { query: 'Fix' },
      { getNextPageParam: (last) => last.nextCursor },
    ),
    initialData: { pages: [loaded], pageParams: [null] },
    queryFn: asks,
  });

  onTestFinished(listObserver.subscribe(() => {}));
  void listObserver.refetch();
  expect(asks).toHaveBeenCalledTimes(1);

  update({
    type: 'changed',
    session: { ...formerMatch, title: 'Investigate the request' },
  });
  held.resolve(page(formerMatch, ...loaded.sessions));

  await vi.waitFor(() => {
    expect(listObserver.getCurrentResult().fetchStatus).toBe('idle');
    expect(listObserver.getCurrentResult().data?.pages).toEqual([loaded]);
    expect(asks).toHaveBeenCalledTimes(2);
  });
});

it('discards a stale next page and still loads the renamed older Session', async () => {
  const { client, list, update } = watchedLists();
  const first = { ...page(session('a', 10)), nextCursor: 'more' };
  const older = session('b', 2);
  const renamed = { ...older, title: 'Renamed' };
  const held = Promise.withResolvers<SessionListOutput>();

  const asks = vi
    .fn<(cursor: string | null) => Promise<SessionListOutput>>()
    .mockReturnValueOnce(held.promise)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(page(renamed));

  const listObserver = new InfiniteQueryObserver(client, {
    ...list.infiniteQueryOptions(
      {},
      { getNextPageParam: (last) => last.nextCursor },
    ),
    initialData: { pages: [first], pageParams: [null] },
    queryFn: ({ pageParam }): Promise<SessionListOutput> =>
      asks(pageParam ?? null),
  });

  onTestFinished(listObserver.subscribe(() => {}));
  void listObserver.fetchNextPage();
  expect(asks.mock.calls).toEqual([['more']]);

  update({ type: 'changed', session: renamed });
  held.resolve(page(older));

  await vi.waitFor(() => {
    expect(listObserver.getCurrentResult().fetchStatus).toBe('idle');
    expect(listObserver.getCurrentResult().data?.pages).toEqual([first]);
    expect(asks.mock.calls).toEqual([['more'], [null]]);
  });

  await listObserver.fetchNextPage();
  expect(asks.mock.calls).toEqual([['more'], [null], ['more']]);
  expect(listObserver.getCurrentResult().data?.pages).toEqual([
    first,
    page(renamed),
  ]);
});
