import type { QueryClient } from '@tanstack/react-query';
import {
  type FeedPageClient,
  feedWindowQuery,
  sessionPageReader,
} from './feed-window-query';

interface FeedPrefetch {
  queryClient: QueryClient;
  serverId: string;
  client: FeedPageClient;
}

/*
 * Reads a Session's newest Feed rows into the query its page draws from, so pressing its row starts the read while
 * the page is still being pushed. The page's subscription then resumes after those rows and brings the snapshot; no
 * snapshot is read here, as navigating reads none. A Feed the cache already holds is not read again, and a read that
 * fails leaves the cache as it was.
 */
export async function prefetchSessionFeed(
  { queryClient, serverId, client }: FeedPrefetch,
  sessionId: string,
): Promise<void> {
  await queryClient.prefetchQuery(
    feedWindowQuery(
      queryClient,
      { serverId, cacheId: sessionId },
      sessionPageReader(client, sessionId),
    ),
  );
}
