import { expect, it, vi } from 'vitest';
import { page, streamed } from '../../../../mocks/feed-state.mocks';
import { createQueryClient } from '../../../../mocks/query-client';
import type { FeedState } from '../view/feed-state';
import { feedKey } from './feed-query';
import type { FeedPageClient } from './feed-window-query';
import { prefetchSessionFeed } from './prefetch-session-feed';

const serverId = 'server-1';

const sessionId = 'session-1';

const tail = page(streamed.rows, 9);

function reader(): FeedPageClient {
  return {
    feed: {
      page: {
        query: vi.fn<FeedPageClient['feed']['page']['query']>(() =>
          Promise.resolve(tail),
        ),
      },
    },
  };
}

it("holds a Session's newest Feed rows, read when its row is pressed", async () => {
  const queryClient = createQueryClient(serverId);
  const client = reader();

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(client.feed.page.query).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId, direction: 'tail' }),
  );
  expect(
    queryClient.getQueryData<FeedState>(feedKey(serverId, sessionId))?.rows,
  ).toEqual(tail.rows);
});

it('reads nothing for a Session whose Feed the cache already holds', async () => {
  const queryClient = createQueryClient(serverId);
  const client = reader();

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);
  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(client.feed.page.query).toHaveBeenCalledOnce();
});

it('leaves the cache as it was when the Server cannot be read', async () => {
  const queryClient = createQueryClient(serverId);

  const client: FeedPageClient = {
    feed: { page: { query: () => Promise.reject(new Error('offline')) } },
  };

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(
    queryClient.getQueryData(feedKey(serverId, sessionId)),
  ).toBeUndefined();
});
