import type { SessionSnapshot } from '@repo/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { snapshotKey, snapshotQueryDefaults } from './feed-query';
import {
  type FeedPageClient,
  feedWindowQuery,
  sessionPageReader,
} from './feed-window-query';

// The two reads a Session's page opens with, as the Server's tRPC client offers them.
export interface SessionFeedReader extends FeedPageClient {
  session: {
    get: { query: (input: { sessionId: string }) => Promise<SessionSnapshot> };
  };
}

interface FeedPrefetch {
  queryClient: QueryClient;
  serverId: string;
  client: SessionFeedReader;
}

/*
 * Reads a Session's newest Feed rows and its snapshot into the queries its page draws from, so pressing its row
 * starts the read while the page is still being pushed. A Feed or snapshot the cache already holds is not read again:
 * the page's subscription keeps it current. A read that fails leaves the cache as it was, and the page opens as before.
 */
export async function prefetchSessionFeed(
  { queryClient, serverId, client }: FeedPrefetch,
  sessionId: string,
): Promise<void> {
  await Promise.all([
    queryClient.prefetchQuery(
      feedWindowQuery(
        queryClient,
        { serverId, cacheId: sessionId },
        sessionPageReader(client, sessionId),
      ),
    ),
    queryClient.prefetchQuery({
      ...snapshotQueryDefaults,
      queryKey: snapshotKey(serverId, sessionId),
      queryFn: async (): Promise<SessionSnapshot> => {
        const read = await client.session.get.query({ sessionId });

        // The page's subscription may have written a newer snapshot while this read was on its way.
        return (
          queryClient.getQueryData<SessionSnapshot>(
            snapshotKey(serverId, sessionId),
          ) ?? read
        );
      },
    }),
  ]);
}
