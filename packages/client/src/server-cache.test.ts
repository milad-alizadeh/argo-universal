import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SessionListOutput } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { sessionRows } from '@repo/mocks/app';
import {
  type InfiniteData,
  onlineManager,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TRPC } from '#features/connection';
import { page, streamed } from '../mocks/feed-state.mocks';
import { memoryStorage } from '../mocks/memory-storage';
import { applyFeedEvents } from './features/feed/api/apply-feed-events';
import {
  feedKey,
  feedPageSize,
  snapshotKey,
} from './features/feed/api/feed-query';
import {
  emptyFeed,
  type FeedState,
  mergeNewestPage,
} from './features/feed/view/feed-state';
import { treeKey } from './features/plugins/utils/page-keys';
import {
  forgetServerCache,
  rememberServerCache,
} from './features/servers/server-cache-store';
import { applySessionListUpdate } from './features/sessions/api/apply-session-list-update';
import { dropSessionListRows } from './features/sessions/api/drop-session-list-rows';
import {
  type ArchivePort,
  archiveSessions,
} from './screens/sessions/archive-session-mutations';
import { keepServer } from './server-cache';

const { rows, snapshot } = streamed;

const sessions = [{ id: 'session-1' }];

const hourMs = 3_600_000;

const feedsKept = 20;

const writeWindowMs = 2500;

const serverAsked = 'the Server was asked';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.stubGlobal('window', { localStorage: memoryStorage() });
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface StartedApp {
  serverId: string;
  queryClient: QueryClient;
  trpc: TRPC;
  // The App closes: what was still waiting to be written is written.
  quit: () => Promise<void>;
  // The App goes to the background: what was still waiting is written now, and the cache keeps writing.
  background: () => void;
  // Reads a query as a screen does, giving the Server's answer only if the Device holds none.
  read: <T>(key: readonly unknown[]) => Promise<T>;
  serverReads: () => number;
}

// The App as it starts: a client with its defaults, the kept lists named, and the cache of one Server.
function startApp(
  serverId: string,
  queryClient = new QueryClient(),
): StartedApp {
  const trpc = createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient,
    keyPrefix: serverId,
  });

  const device = keepServer(queryClient, serverId);
  let reads = 0;

  return {
    serverId,
    queryClient,
    trpc,
    quit: async () => {
      device.stop();
      await vi.advanceTimersByTimeAsync(writeWindowMs);
    },
    background: device.flush,
    read: <T>(key: readonly unknown[]): Promise<T> =>
      queryClient.fetchQuery<T>({
        queryKey: key,
        queryFn: () => {
          reads += 1;

          return Promise.reject(new Error(serverAsked));
        },
        retry: false,
      }),
    serverReads: () => reads,
  };
}

const sessionListKey = (app: StartedApp): readonly unknown[] =>
  app.trpc.session.list.queryOptions({ archived: false }).queryKey;

const heldFeed = mergeNewestPage(emptyFeed, page(rows, 9));

const tree = { pluginId: 'tracker', path: '/', pageState: {} };

const idleObservationMs = 100;

it.each([
  { source: 'a cold open', hasDeviceCopy: false },
  { source: 'a stale Device copy', hasDeviceCopy: true },
])('fetches a Plugin page once after $source', async ({ hasDeviceCopy }) => {
  const queryKey = treeKey('studio', tree);
  const deviceTree = { root: 'kept tree' };
  const serverTree = { root: 'current tree' };

  if (hasDeviceCopy) {
    const first = startApp('studio');
    first.queryClient.setQueryData(queryKey, deviceTree);
    await first.quit();
  }

  const { queryClient, quit } = startApp('studio');

  const queryFn = vi.fn<() => Promise<typeof serverTree>>(
    async () => serverTree,
  );

  const observer = new QueryObserver(queryClient, {
    queryKey,
    queryFn,
    staleTime: 0,
  });

  const seen = new Set<string | undefined>();

  const unsubscribe = observer.subscribe(({ data }) => seen.add(data?.root));

  try {
    await vi.advanceTimersByTimeAsync(idleObservationMs);

    expect(seen.has(deviceTree.root)).toBe(hasDeviceCopy);
    expect(observer.getCurrentResult().data).toEqual(serverTree);
    expect(queryFn).toHaveBeenCalledTimes(1);
  } finally {
    unsubscribe();
    await quit();
  }
});

const keysOf = async (serverId: string): Promise<string[]> =>
  (await AsyncStorage.getAllKeys()).filter((key) =>
    key.startsWith(`query-cache:${serverId}:`),
  );

// A window of `size` rows, as paging back through a long Session leaves it.
function longFeed(size: number): FeedState {
  const held = heldFeed.rows;

  const rowsHeld = Array.from(
    { length: Math.ceil(size / held.length) },
    (_, copy) =>
      held.map((row, index) => ({
        ...row,
        id: `${row.id}-${copy}`,
        position: copy * held.length + index,
      })),
  )
    .flat()
    .slice(0, size);

  return { ...heldFeed, rows: rowsHeld, hasOlder: false, startCursor: 0 };
}

const revised = (by: number): FeedState => ({
  ...heldFeed,
  revision: heldFeed.revision + by,
});

it('keeps a Session archived by a live update out of the active list after restart', async () => {
  const first = startApp('studio');
  const input = { archived: false };
  const key = first.trpc.session.list.infiniteQueryKey(input);
  const row = sessionRows.idle;

  const active: InfiniteData<SessionListOutput, string | null> = {
    pages: [{ sessions: [row], nextCursor: null }],
    pageParams: [null],
  };

  first.queryClient.setQueryData(key, active);
  applySessionListUpdate(
    first.queryClient,
    first.trpc.session.list.pathFilter(),
    {
      type: 'changed',
      session: { ...row, archivedAt: row.updatedAt },
    },
  );

  const visible = first.queryClient.getQueryData<typeof active>(key);
  await first.quit();

  const second = startApp('studio');
  const restored = await second.read<typeof active>(key);

  expect(visible?.pages[0]?.sessions).toEqual([]);
  expect(restored.pages[0]?.sessions).toEqual([]);
});

it('keeps an optimistically archived Session out through the Server event and restart', async () => {
  const first = startApp('studio');
  const key = first.trpc.session.list.infiniteQueryKey({ archived: false });
  const list = first.trpc.session.list.pathFilter();
  const row = sessionRows.idle;

  const active: InfiniteData<SessionListOutput, string | null> = {
    pages: [{ sessions: [row], nextCursor: null }],
    pageParams: [null],
  };

  first.queryClient.setQueryData(key, active);

  const visible = (): SessionListOutput['sessions'] | undefined =>
    first.queryClient.getQueryData<typeof active>(key)?.pages[0]?.sessions;

  const confirmed = vi.fn<() => void>();
  const fail = vi.fn<ArchivePort['fail']>();

  archiveSessions(
    {
      dropRows: (ids) => dropSessionListRows(first.queryClient, list, ids),
      archive: async () => {
        await Promise.resolve();
        applySessionListUpdate(first.queryClient, list, {
          type: 'changed',
          session: { ...row, archivedAt: row.updatedAt },
        });
      },
      unarchive: vi.fn<ArchivePort['unarchive']>(),
      resume: vi.fn<ArchivePort['resume']>(),
      offerResume: vi.fn<ArchivePort['offerResume']>(),
      refresh: () => first.queryClient.invalidateQueries(list),
      announce: vi.fn<ArchivePort['announce']>(),
      fail,
    },
    [row.sessionId],
    { offerUndo: false, onArchived: confirmed },
  );

  expect(visible()).toEqual([]);
  await first.quit();
  expect(confirmed).toHaveBeenCalledOnce();
  expect(fail).not.toHaveBeenCalled();
  expect(visible()).toEqual([]);

  const restored = await startApp('studio').read<typeof active>(key);
  expect(restored.pages[0]?.sessions).toEqual([]);
});

it('draws the Session list, a Feed and a Plugin page tree after a restart, with no read of the Server', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(sessionListKey(first), sessions);
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  first.queryClient.setQueryData(
    snapshotKey(first.serverId, 'session-1'),
    snapshot,
  );
  first.queryClient.setQueryData(treeKey(first.serverId, tree), {
    type: 'tree',
  });
  await first.quit();

  const second = startApp('studio');

  expect(await second.read(sessionListKey(second))).toEqual(sessions);
  expect(await second.read(feedKey(second.serverId, 'session-1'))).toEqual(
    heldFeed,
  );
  expect(await second.read(snapshotKey(second.serverId, 'session-1'))).toEqual(
    snapshot,
  );
  expect(await second.read(treeKey(second.serverId, tree))).toEqual({
    type: 'tree',
  });
  expect(second.serverReads()).toBe(0);
});

it('keeps nothing else, such as a Project branch list', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    first.trpc.project.listBranches.queryOptions({ projectId: 'p' }).queryKey,
    { branches: ['main'], currentBranch: 'main' },
  );
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  await first.quit();

  expect(await keysOf('studio')).toHaveLength(1);
});

it('writes and restores each Server separately with one QueryClient', async () => {
  const writing = new QueryClient();
  const studio = startApp('studio', writing);
  const laptop = startApp('laptop', writing);

  writing.setQueryData(feedKey('studio', 'session-1'), heldFeed);
  await studio.quit();
  await laptop.quit();

  expect(await keysOf('studio')).toHaveLength(1);
  expect(await keysOf('laptop')).toEqual([]);

  const restoring = new QueryClient();
  const reopenedStudio = startApp('studio', restoring);
  const reopenedLaptop = startApp('laptop', restoring);

  await expect(
    reopenedStudio.read(feedKey('studio', 'session-1')),
  ).resolves.toEqual(heldFeed);
  await expect(
    reopenedLaptop.read(feedKey('laptop', 'session-1')),
  ).rejects.toThrow(serverAsked);
  await reopenedStudio.quit();
  await reopenedLaptop.quit();
});

it('does not mix a Server with one whose id starts with its own', async () => {
  const short = startApp('a');
  short.queryClient.setQueryData(
    feedKey(short.serverId, 'session-1'),
    heldFeed,
  );
  await short.quit();
  const long = startApp('a-b');
  long.queryClient.setQueryData(feedKey(long.serverId, 'session-1'), heldFeed);
  await long.quit();

  await forgetServerCache('a');

  expect(await keysOf('a')).toEqual([]);
  expect(await keysOf('a-b')).toHaveLength(1);
});

it('draws from the Device with the Server unreachable', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(sessionListKey(first), sessions);
  await first.quit();

  onlineManager.setOnline(false);
  const second = startApp('studio');

  expect(await second.read(sessionListKey(second))).toEqual(sessions);
  expect(second.serverReads()).toBe(0);
});

it('waits for the Connection before asking for a query the Device does not keep', async () => {
  onlineManager.setOnline(false);
  const app = startApp('studio');
  const queryKey = app.trpc.project.list.queryKey();
  const pending = app.read(queryKey).catch(() => null);

  expect(app.queryClient.getQueryState(queryKey)?.fetchStatus).toBe('paused');
  expect(app.serverReads()).toBe(0);

  await app.queryClient.cancelQueries({ queryKey });
  await pending;
  await app.quit();
});

it('holds a restored Feed at the revision it was kept at, which is where its subscription resumes', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  await first.quit();

  const second = startApp('studio');

  const restored = await second.read<FeedState>(
    feedKey(second.serverId, 'session-1'),
  );

  expect(heldFeed.revision).toBeGreaterThan(0);
  expect(restored.revision).toBe(heldFeed.revision);
});

it('drops the stored Feed of a Session the Server rebuilt, keeping the rest', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-2'),
    heldFeed,
  );
  first.queryClient.setQueryData(sessionListKey(first), sessions);

  applyFeedEvents(
    {
      queryClient: first.queryClient,
      serverId: first.serverId,
      cacheId: 'session-1',
      fetchRow: () => new Promise(() => {}),
    },
    [{ type: 'reset', epoch: 1 }],
  );
  await first.quit();

  const second = startApp('studio');

  expect(
    await second.read<FeedState>(feedKey(second.serverId, 'session-1')),
  ).toMatchObject({
    epoch: 1,
    rows: [],
  });
  expect(await second.read(feedKey(second.serverId, 'session-2'))).toEqual(
    heldFeed,
  );
  expect(await second.read(sessionListKey(second))).toEqual(sessions);
});

it('writes only the query that changed', async () => {
  const app = startApp('studio');
  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), heldFeed);
  app.queryClient.setQueryData(feedKey(app.serverId, 'session-2'), heldFeed);
  await vi.advanceTimersByTimeAsync(writeWindowMs);
  const written = vi.spyOn(AsyncStorage, 'setItem');

  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), revised(1));
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  expect(written).toHaveBeenCalledOnce();
  expect(written.mock.calls[0]?.[0]).toContain('session-1');
});

it('restores the latest saved Feed after reopening an evicted Feed', async () => {
  const app = startApp('studio');
  const key = feedKey(app.serverId, 'session-1');
  app.queryClient.setQueryData(key, heldFeed);
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  app.queryClient.removeQueries({ queryKey: key, exact: true });
  const reopened = revised(1);
  app.queryClient.setQueryData(key, reopened);
  await app.quit();

  const restarted = startApp('studio');
  expect(await restarted.read(key)).toEqual(reopened);
  await restarted.quit();
});

it('leaves the saved Feed copy when an evicted query has a write queued', async () => {
  const app = startApp('studio');
  const key = feedKey(app.serverId, 'session-1');
  app.queryClient.setQueryData(key, heldFeed);
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  app.queryClient.setQueryData(key, revised(1));
  app.queryClient.removeQueries({ queryKey: key, exact: true });
  await app.quit();

  const restarted = startApp('studio');
  expect(await restarted.read(key)).toEqual(heldFeed);
  await restarted.quit();
});

it('writes what is waiting when the App goes to the background, which may be the last it runs', async () => {
  const app = startApp('studio');
  const written = vi.spyOn(AsyncStorage, 'setItem');

  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), heldFeed);
  app.background();
  await vi.advanceTimersByTimeAsync(0);

  expect(written).toHaveBeenCalledOnce();
});

it('carries on when the Device refuses a write, rather than leaving a rejection nobody handles', async () => {
  const app = startApp('studio');

  const refused = vi
    .spyOn(AsyncStorage, 'setItem')
    .mockRejectedValue(new Error('disk full'));

  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), heldFeed);
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  expect(refused).toHaveBeenCalled();
});

it('writes a Feed streaming rows once per window, not once per row', async () => {
  const app = startApp('studio');
  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), heldFeed);
  await vi.advanceTimersByTimeAsync(writeWindowMs);
  const written = vi.spyOn(AsyncStorage, 'setItem');

  for (let step = 1; step <= 20; step += 1)
    app.queryClient.setQueryData(
      feedKey(app.serverId, 'session-1'),
      revised(step),
    );
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  expect(written.mock.calls.length).toBeLessThanOrEqual(2);
});

it('drops a copy older than a day', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  await first.quit();

  await vi.advanceTimersByTimeAsync(25 * hourMs);
  const second = startApp('studio');
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  expect(await keysOf('studio')).toEqual([]);
  await expect(
    second.read(feedKey(second.serverId, 'session-1')),
  ).rejects.toThrow(serverAsked);
});

it('does not make a copy younger by restoring it', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  await first.quit();

  await vi.advanceTimersByTimeAsync(23 * hourMs);
  const second = startApp('studio');
  await second.read(feedKey(second.serverId, 'session-1'));
  // The persister sets the age the copy had a moment after it restores it.
  await vi.advanceTimersByTimeAsync(10);
  await second.quit();

  await vi.advanceTimersByTimeAsync(2 * hourMs);
  const third = startApp('studio');
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  await expect(
    third.read(feedKey(third.serverId, 'session-1')),
  ).rejects.toThrow(serverAsked);
});

it('restores a long Feed window as its newest rows, with older history to page in', async () => {
  const long = longFeed(400);
  const first = startApp('studio');
  first.queryClient.setQueryData(feedKey(first.serverId, 'session-1'), long);
  await first.quit();

  const restored = await startApp('studio').read<FeedState>(
    feedKey('studio', 'session-1'),
  );

  expect(restored.rows).toEqual(long.rows.slice(-feedPageSize));
  expect(restored).toMatchObject({
    epoch: long.epoch,
    revision: long.revision,
    hasOlder: true,
    startCursor: restored.rows[0]?.position,
  });
});

it('keeps only the most recently written Feeds of a Server', async () => {
  const app = startApp('studio');

  for (let session = 0; session < feedsKept + 5; session += 1) {
    app.queryClient.setQueryData(
      feedKey(app.serverId, `session-${session}`),
      heldFeed,
    );
    await vi.advanceTimersByTimeAsync(writeWindowMs);
  }

  await app.quit();
  const restarted = startApp('studio');
  await vi.advanceTimersByTimeAsync(writeWindowMs);

  await expect(
    restarted.read(feedKey(restarted.serverId, 'session-0')),
  ).rejects.toThrow(serverAsked);
  expect(
    await restarted.read(feedKey(restarted.serverId, 'session-5')),
  ).toEqual(heldFeed);
  expect(
    await restarted.read(
      feedKey(restarted.serverId, `session-${feedsKept + 4}`),
    ),
  ).toEqual(heldFeed);
});

it('reads storage that fails as nothing kept', async () => {
  const first = startApp('studio');
  first.queryClient.setQueryData(
    feedKey(first.serverId, 'session-1'),
    heldFeed,
  );
  await first.quit();

  vi.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('unreadable'));
  const second = startApp('studio');

  await expect(
    second.read(feedKey(second.serverId, 'session-1')),
  ).rejects.toThrow(serverAsked);
});

it('wipes one Server when the Device is unpaired from it, though a write was queued, and no other', async () => {
  const studio = startApp('studio');
  studio.queryClient.setQueryData(
    feedKey(studio.serverId, 'session-1'),
    heldFeed,
  );
  await vi.advanceTimersByTimeAsync(writeWindowMs);
  // The next changes wait in the throttle for their window.
  studio.queryClient.setQueryData(
    feedKey(studio.serverId, 'session-1'),
    revised(1),
  );
  studio.queryClient.setQueryData(
    feedKey(studio.serverId, 'session-1'),
    revised(2),
  );
  const laptop = startApp('laptop');
  laptop.queryClient.setQueryData(
    feedKey(laptop.serverId, 'session-1'),
    heldFeed,
  );
  await vi.advanceTimersByTimeAsync(0);

  await forgetServerCache('studio');
  await studio.quit();

  expect(await keysOf('studio')).toEqual([]);
  expect(await keysOf('laptop')).toHaveLength(1);
});

it('writes again once the Server is paired again', async () => {
  await forgetServerCache('studio');
  rememberServerCache('studio');

  const app = startApp('studio');
  app.queryClient.setQueryData(feedKey(app.serverId, 'session-1'), heldFeed);
  await app.quit();

  expect(await keysOf('studio')).toHaveLength(1);
});
