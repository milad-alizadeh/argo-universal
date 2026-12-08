import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useServerScope } from '#lib/product/server-scope';
import { feedKey, feedPageSize } from '../api/feed-query';
import { useRestoreFeed } from '../api/restore-feed';
import { type FeedState, keepNewestRows } from '../view/feed-state';
import {
  findLiveToolCall,
  findPermissionToolCall,
} from '../view/live-tool-call';
import { translateFeed } from '../view/to-feed-view';
import { newestWorkRevision } from '../view/work-revision';
import type { SessionFeed } from './session-feed';
import { useFeedLive } from './use-feed-live';
import {
  type FeedViewTranslator,
  useFeedWindow,
  useOlderHistory,
  useSessionPages,
} from './use-feed-window';

function useLoadOlder(
  cacheId: string,
  readPage: ReturnType<typeof useSessionPages>,
): Pick<SessionFeed, 'loadingOlder' | 'loadOlder'> {
  // Taken apart so `loadOlder` stays the same function between renders: the mutation's result is a new object each time, while `mutateAsync` is not, and a new `loadOlder` redraws the Feed on every render of the Session.
  const { isPending: loadingOlder, mutateAsync: readOlder } = useOlderHistory(
    cacheId,
    readPage,
  );

  const loadOlder = useCallback(async () => {
    if (!loadingOlder) await readOlder().catch(() => {});
  }, [loadingOlder, readOlder]);

  return { loadingOlder, loadOlder };
}

// A Feed whose page is let go keeps only its newest page in memory, as the Device keeps it; what is older pages in again when it is read. A page still drawn, such as the one Back swipes to, keeps all it holds.
function useNewestPageOnceLetGo(cacheId: string): void {
  const queryClient = useQueryClient();
  const serverId = useServerScope().id;

  useEffect(
    () => (): void => {
      queryClient.setQueryData<FeedState>(
        feedKey(serverId, cacheId),
        (feed) => feed && keepNewestRows(feed, feedPageSize),
      );
    },
    [queryClient, serverId, cacheId],
  );
}

// A Session's Feed view, kept in the query cache with its paging and live changes (ADR 0007). While not `shown` the live subscription is closed and nothing is written; showing it again opens the subscription after the newest revision the cache holds.
export function useSessionFeed(
  sessionId: string | undefined,
  translate: FeedViewTranslator = translateFeed,
  shown = true,
): SessionFeed {
  const readPage = useSessionPages(sessionId);

  // A Server built before the tail and event ids refuses their keys, so the Feed is read by page, and its subscription opens with `after` alone (`useFeedLive`).
  const [refused, setRefused] = useState(false);

  // A shown Session's tail comes with its subscription; a hidden one, or one on a Server that refused, reads its page.
  const { cacheId, feed, snapshot, view, query } = useFeedWindow(
    sessionId,
    translate,
    { cacheId: sessionId, readPage, readsPage: !shown || refused },
  );

  useNewestPageOnceLetGo(cacheId);

  // The subscription opens once what the Device kept of this Feed is in the cache, so it resumes after the stored revision, not cold.
  const restoring = useRestoreFeed(cacheId, feed.epoch !== null);

  const live = useFeedLive(sessionId, {
    cacheId,
    shown: shown && !restoring,
    held: feed.epoch !== null,
    refused,
    onRefused: () => setRefused(true),
  });

  const { loadingOlder, loadOlder } = useLoadOlder(cacheId, readPage);

  return {
    view,
    snapshot,
    hasOlder: feed.epoch === null || feed.hasOlder,
    revision: feed.revision,
    workRevision:
      snapshot?.checkoutRevision === undefined
        ? newestWorkRevision(feed.rows)
        : 0,
    liveToolCall: findLiveToolCall(feed.rows, snapshot),
    permissionToolCall: findPermissionToolCall(feed.rows, snapshot, sessionId),
    ready: feed.epoch !== null && snapshot !== null,
    error: query.error,
    retry: () => void query.refetch(),
    loadingOlder,
    loadOlder,
    openError: live.openError,
    retryOpen: live.retryOpen,
    resumeAfterCommand: () => {
      if (live.closure) live.retryOpen();
    },
  };
}
