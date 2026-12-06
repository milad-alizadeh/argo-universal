import type { FeedPageInput, FeedPageOutput } from '@repo/contracts';
import type { QueryClient, UseQueryOptions } from '@tanstack/react-query';
import { emptyFeed, type FeedState, mergeNewestPage } from '../view/feed-state';
import { feedKey, feedPageSize, feedQueryDefaults } from './feed-query';

type FeedPageCursor = Pick<FeedPageInput, 'direction' | 'cursor' | 'epoch'>;

// Reads a page of the Feed's rows: the Session's own, or a subagent's reports.
export type FeedPageReader = (
  cursor: FeedPageCursor,
) => Promise<FeedPageOutput>;

// The part of a Server's tRPC client that reads `feed.page`.
export interface FeedPageClient {
  feed: { page: { query: (input: FeedPageInput) => Promise<FeedPageOutput> } };
}

// The Session's own pages, `feed.page`, as its Server's client reads them.
export const sessionPageReader =
  (client: FeedPageClient, sessionId: string): FeedPageReader =>
  (cursor) =>
    client.feed.page.query({ sessionId, limit: feedPageSize, ...cursor });

type FeedWindowQuery = UseQueryOptions<
  FeedState,
  Error,
  FeedState,
  readonly unknown[]
>;

// The merged window of one Feed, whose read is its newest page merged into what the cache holds.
export const feedWindowQuery = (
  queryClient: QueryClient,
  { serverId, cacheId }: { serverId: string; cacheId: string },
  readPage: FeedPageReader,
): FeedWindowQuery => ({
  ...feedQueryDefaults,
  queryKey: feedKey(serverId, cacheId),
  queryFn: async (): Promise<FeedState> => {
    const page = await readPage({ direction: 'tail' });

    return mergeNewestPage(
      queryClient.getQueryData<FeedState>(feedKey(serverId, cacheId)) ??
        emptyFeed,
      page,
    );
  },
});
