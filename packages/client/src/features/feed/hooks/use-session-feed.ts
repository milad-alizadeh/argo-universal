import { useCallback, useState } from 'react';
import { useRestoreFeed } from '../api/restore-feed';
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

const feedWorkRevision = (
  snapshot: { checkoutRevision?: number } | null,
  rows: Parameters<typeof newestWorkRevision>[0],
): number =>
  snapshot?.checkoutRevision === undefined ? newestWorkRevision(rows) : 0;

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

  // The subscription opens once what the Device kept of this Feed is in the cache, so it resumes after the stored revision, not cold.
  const restoring = useRestoreFeed(cacheId, feed.epoch !== null);

  const live = useFeedLive(sessionId, {
    cacheId,
    shown: shown && !restoring,
    held: feed.epoch !== null,
    refused,
    onRefused: () => setRefused(true),
  });

  // Taken apart so `loadOlder` stays the same function between renders: the mutation's result is a new object each time, while `mutateAsync` is not, and a new `loadOlder` redraws the Feed on every render of the Session.
  const { isPending: loadingOlder, mutateAsync: readOlder } = useOlderHistory(
    cacheId,
    readPage,
  );

  const loadOlder = useCallback(async () => {
    if (!loadingOlder) await readOlder().catch(() => {});
  }, [loadingOlder, readOlder]);

  return {
    view,
    snapshot,
    hasOlder: feed.epoch === null || feed.hasOlder,
    revision: feed.revision,
    workRevision: feedWorkRevision(snapshot, feed.rows),
    liveToolCall: findLiveToolCall(feed.rows, snapshot),
    permissionToolCall: findPermissionToolCall(feed.rows, snapshot, sessionId),
    ready: feed.epoch !== null && snapshot !== null,
    error: query.error,
    retry: () => void query.refetch(),
    loadingOlder,
    loadOlder,
    openError: live.openError,
    retryOpen: live.retryOpen,
    reload: live.reload,
    resumeAfterCommand: () => {
      if (live.closure) live.retryOpen();
    },
  };
}
