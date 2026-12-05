import type { AppRouter } from '@repo/engine/router';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { describe, expect, it } from 'vitest';
import type { TRPC } from '#features/connection';
import { createQueryClient } from '../mocks/query-client';
import { feedKey, snapshotKey } from './features/feed/api/feed-query';
import { treeKey } from './features/plugins/utils/page-keys';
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
