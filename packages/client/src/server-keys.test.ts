import type { AppRouter } from '@repo/engine/router';
import { partialMatchKey } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { expect, it } from 'vitest';
import { createQueryClient } from '../mocks/query-client';
import { blobTextQuery } from './features/feed/api/blob-text-query';
import {
  feedKey,
  feedKeyPrefix,
  sessionIdOf,
  snapshotKey,
  snapshotKeyPrefix,
} from './features/feed/api/feed-query';
import {
  stateKey,
  staleFilters,
  treeKey,
  treesKey,
} from './features/plugins/utils/page-keys';
import { serverIdOf, serverKey } from './lib/product/server-key';

// Only the keys are read, so no Server is reached.
const trpcKeys = (serverId: string): readonly (readonly unknown[])[] => {
  const trpc = createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: createQueryClient(serverId),
    keyPrefix: serverId,
  });

  return [
    trpc.session.list.queryOptions({ archived: false }).queryKey,
    trpc.session.list.pathKey(),
    trpc.project.list.queryOptions().queryKey,
    trpc.system.info.queryOptions().queryKey,
  ];
};

const address = { pluginId: 'tracker', path: '/issues', pageState: {} };

// Every key a Server's screens hold, hand-written ones included.
const keysOf = (serverId: string): readonly (readonly unknown[])[] => [
  ...trpcKeys(serverId),
  feedKeyPrefix(serverId),
  snapshotKeyPrefix(serverId),
  feedKey(serverId, 'session-1'),
  snapshotKey(serverId, 'session-1'),
  treesKey(serverId),
  treeKey(serverId, address),
  stateKey(serverId, address),
  serverKey(serverId, 'blobText', 'a'.repeat(64)),
  blobTextQuery(serverId, () => Promise.resolve(''), 'blob').queryKey,
  serverKey(serverId, 'linkPreview', 'https://example.com'),
  serverKey(serverId, 'github-connection-status', 'account'),
  serverKey(serverId, 'follow-up-suggestions'),
  ...staleFilters(serverId, { pluginId: 'tracker' }).map((f) => f.queryKey),
];

it('never lets a key of one Server partial-match a key of another', () => {
  // The second id starts with the first, as a prefix of ids would.
  for (const [a, b] of [
    ['studio', 'laptop'],
    ['a', 'a-b'],
  ] as const)
    for (const held of keysOf(a))
      for (const asked of keysOf(b)) {
        expect(partialMatchKey(held, asked)).toBe(false);
        expect(partialMatchKey(asked, held)).toBe(false);
      }
});

it('names the Server and the Session a key belongs to', () => {
  expect(serverIdOf(feedKey('studio', 'session-1'))).toBe('studio');
  expect(serverIdOf(trpcKeys('studio')[0] ?? [])).toBe('studio');
  expect(sessionIdOf(feedKey('studio', 'session-1'))).toBe('session-1');
});
