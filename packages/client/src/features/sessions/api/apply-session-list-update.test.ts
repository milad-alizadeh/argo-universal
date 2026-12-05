import type {
  SessionInfo,
  SessionListInput,
  SessionListOutput,
} from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { sessionRows } from '@repo/mocks/app';
import {
  type InfiniteData,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { describe, expect, it } from 'vitest';
import type { TRPC } from '#features/connection';
import { applySessionListUpdate } from './apply-session-list-update';
import { refreshSessionList } from './refresh-session-list';

const proxyFor = (serverId: string): TRPC =>
  createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: new QueryClient(),
    keyPrefix: serverId,
  });

const trpc = proxyFor('studio');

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
    const client = listWith([session('a', 1)], null, { archived: false });

    const asked = [
      { type: 'changed', session: session('new', 9) },
      { type: 'changed', session: session('a', 1, { archivedAt: 5 }) },
      { type: 'removed', sessionId: 'a' },
    ] as const;

    expect(
      asked.map((update) => applySessionListUpdate(client, list, update)),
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
