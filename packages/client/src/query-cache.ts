import { QueryClient, type QueryKey } from '@tanstack/react-query';
import type { TRPC } from '#features/connection';
import {
  feedKeyPrefix,
  feedQueryDefaults,
  snapshotKeyPrefix,
  snapshotQueryDefaults,
} from './features/feed/api/feed-query';
import { treesKey } from './features/plugins/utils/page-keys';
import { rowAnswerPrefix } from './features/plugins/utils/session-row-cache';
import { keptForMs } from './kept-for';
import { serverKey } from './lib/product/server-key';

export const loadingTreesKey = (serverId: string): QueryKey =>
  serverKey(serverId, 'plugin-loading-tree');

const minuteMs = 60_000,
  minutesKept = 30,
  rowAnswerMinutesKept = 5;

const keptFor = minutesKept * minuteMs;

const rowAnswersKeptFor = rowAnswerMinutesKept * minuteMs;

// A Plugin page's tree is asked for again behind the kept one on every visit, so keeping it costs one stale draw and saves the first draw from waiting on a Plugin start and its Loader's reads.
const pageTreesKeptFor = keptForMs;

/*
 * The Server's own lists: each is what a list screen waits on before it can draw a row, and each changes
 * far more slowly than a reader moves between pages. React Query drops a query nothing is watching after
 * five minutes, so leaving a page and coming back to it made the screen wait on the Server again; these
 * stay in memory long enough that the second visit draws its rows at once (owner, 2026-10-21).
 *
 * In memory only: nothing is written to the Device, so a cold start loads from the Server as it always did.
 */
const listsFreshFor = 30_000;

/*
 * Each kept list is named through the real tRPC proxy, so a renamed procedure cannot leave its key dead (finding 8 of #2685).
 * A list draws its kept answer while an invalidation or a later visit refreshes it.
 */
export function keepServerLists(queryClient: QueryClient, trpc: TRPC): void {
  for (const key of [
    trpc.agent.list.pathKey(),
    trpc.registry.get.pathKey(),
    trpc.project.list.pathKey(),
    trpc.session.list.pathKey(),
    trpc.system.info.pathKey(),
    trpc.plugin.list.pathKey(),
    trpc.plugins.declared.pathKey(),
  ])
    queryClient.setQueryDefaults(key, {
      gcTime: keptFor,
      staleTime: listsFreshFor,
    });
}

// The App's cache for one Server: every default is named by that Server's keys.
export function createQueryClient(serverId: string): QueryClient {
  const client = new QueryClient();

  client.setQueryDefaults(treesKey(serverId), { gcTime: pageTreesKeptFor });
  client.setQueryDefaults(rowAnswerPrefix(serverId), {
    gcTime: rowAnswersKeptFor,
  });

  // A Feed is kept current by its subscription, so it is never stale on a clock.
  client.setQueryDefaults(feedKeyPrefix(serverId), feedQueryDefaults);
  client.setQueryDefaults(snapshotKeyPrefix(serverId), snapshotQueryDefaults);

  return client;
}
