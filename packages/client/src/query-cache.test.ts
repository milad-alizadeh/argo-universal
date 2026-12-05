import { sessionHeaderSlotId } from '@repo/contracts/plugins/declared-slots';
import type { AppRouter } from '@repo/engine/router';
import {
  QueryObserver,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { describe, expect, it, onTestFinished, type Mock, vi } from 'vitest';
import type { TRPC } from '#features/connection';
import { createQueryClient } from '../mocks/query-client';
import { feedKey, snapshotKey } from './features/feed/api/feed-query';
import { treeKey } from './features/plugins/utils/page-keys';
import {
  invalidatePluginState,
  refreshLivePluginState,
} from './features/plugins/utils/plugin-state-refresh';
import { keepServerLists } from './query-cache';

const minuteMs = 60_000;

const serverId = 'server-1';

// Only the paths are read, so no Server is reached.
function procedures(queryClient: QueryClient): TRPC {
  return createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient,
    keyPrefix: serverId,
  });
}

type Procedures = TRPC;

interface ScreenQuery {
  queryKey: QueryKey;
}

it('keeps a Plugin page tree in memory far longer than the default five minutes after its page is left', () => {
  const key = treeKey(serverId, {
    pluginId: 'tracker',
    path: '/issues',
    pageState: {},
  });

  const kept = createQueryClient(serverId).getQueryDefaults(key);

  expect(kept.gcTime).toBeGreaterThanOrEqual(60 * minuteMs);
});

const pluginReads = [
  [
    'Plugin catalog',
    (trpc: Procedures): ScreenQuery => trpc.plugin.list.queryOptions(),
  ],
  [
    'Plugin declarations',
    (trpc: Procedures): ScreenQuery =>
      trpc.plugins.declared.queryOptions({ slotId: sessionHeaderSlotId }),
  ],
] as const;

describe('a kept Server list', () => {
  // Each list is read as its screen reads it, so the times are those the screen's own query gets.
  const kept = [
    [
      'agents',
      (trpc: Procedures): ScreenQuery => trpc.agent.list.queryOptions(),
    ],
    [
      'registry',
      (trpc: Procedures): ScreenQuery => trpc.registry.get.queryOptions(),
    ],
    [
      'projects',
      (trpc: Procedures): ScreenQuery => trpc.project.list.queryOptions(),
    ],
    [
      'Session list',
      (trpc: Procedures): ScreenQuery =>
        trpc.session.list.queryOptions({ archived: false }),
    ],
    [
      'System info',
      (trpc: Procedures): ScreenQuery => trpc.system.info.queryOptions(),
    ],
    ...pluginReads,
  ] as const;

  it.each(kept)(
    'the %s is fresh for 30 seconds and kept for 30 minutes after its screen is left',
    (_name, screenQuery) => {
      const client = createQueryClient(serverId);
      keepServerLists(client, procedures(client));

      // The key a screen's own query carries is the key the defaults must match.
      const defaults = client.getQueryDefaults(
        screenQuery(procedures(client)).queryKey,
      );

      expect(defaults.staleTime).toBe(30_000);
      expect(defaults.gcTime).toBe(30 * minuteMs);
    },
  );

  it('does not change a query outside the kept lists', () => {
    const client = createQueryClient(serverId);
    keepServerLists(client, procedures(client));

    const options = client.defaultQueryOptions(
      procedures(client).project.listBranches.queryOptions({ projectId: 'p' }),
    );

    expect(options.staleTime).toBeUndefined();
    expect(options.gcTime).toBeUndefined();
  });
});

type PluginScreenQuery = {
  client: QueryClient;
  trpc: TRPC;
  options: { queryKey: QueryKey; queryFn: Mock<() => Promise<string>> };
};

describe.each(pluginReads)('%s', (_name, read) => {
  function screenQuery(): PluginScreenQuery {
    const client = createQueryClient(serverId);
    const trpc = procedures(client);
    keepServerLists(client, trpc);
    onTestFinished(() => client.clear());

    const queryFn = vi.fn<() => Promise<string>>(async () => 'original');
    const options = { queryKey: read(trpc).queryKey, queryFn };

    return { client, trpc, options };
  }

  it('reuses the previous screen’s answer when the next screen mounts', async () => {
    const { client, options } = screenQuery();

    await client.fetchQuery(options);
    const nextScreen = new QueryObserver(client, options);
    onTestFinished(nextScreen.subscribe(() => {}));

    expect(options.queryFn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['live update', refreshLivePluginState],
    ['Settings save', invalidatePluginState],
  ] as const)(
    'reads a warm answer again after a %s',
    async (_change, refresh) => {
      const { client, trpc, options } = screenQuery();

      await client.fetchQuery(options);
      const screen = new QueryObserver(client, options);
      onTestFinished(screen.subscribe(() => {}));
      options.queryFn.mockResolvedValue('updated');

      await refresh(client, trpc);

      expect(screen.getCurrentResult().data).toBe('updated');
    },
  );
});

it('keeps a Feed and its snapshot without ever going stale, far longer than ten minutes', () => {
  const client = createQueryClient(serverId);

  for (const key of [
    feedKey(serverId, 'session-1'),
    snapshotKey(serverId, 'session-1'),
  ]) {
    const kept = client.getQueryDefaults(key);

    expect(kept.staleTime).toBe(Infinity);
    expect(kept.gcTime).toBeGreaterThan(10 * minuteMs);
  }

  expect(
    client.getQueryDefaults(feedKey(serverId, 'session-1')).structuralSharing,
  ).toBe(false);
});
