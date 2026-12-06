import { expect, it, vi } from 'vitest';
import { page, streamed } from '../../../../mocks/feed-state.mocks';
import { createQueryClient } from '../../../../mocks/query-client';
import type { FeedState } from '../view/feed-state';
import { feedKey, snapshotKey } from './feed-query';
import {
  prefetchSessionFeed,
  type SessionFeedReader,
} from './prefetch-session-feed';

const serverId = 'server-1';

const sessionId = 'session-1';

const tail = page(streamed.rows, 9);

function reader(): SessionFeedReader {
  return {
    feed: {
      page: {
        query: vi.fn<SessionFeedReader['feed']['page']['query']>(() =>
          Promise.resolve(tail),
        ),
      },
    },
    session: {
      get: {
        query: vi.fn<SessionFeedReader['session']['get']['query']>(() =>
          Promise.resolve(streamed.snapshot),
        ),
      },
    },
  };
}

it("holds a Session's newest Feed rows and its snapshot, read when its row is pressed", async () => {
  const queryClient = createQueryClient(serverId);
  const client = reader();

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(client.feed.page.query).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId, direction: 'tail' }),
  );
  expect(client.session.get.query).toHaveBeenCalledWith({ sessionId });
  expect(
    queryClient.getQueryData<FeedState>(feedKey(serverId, sessionId))?.rows,
  ).toEqual(tail.rows);
  expect(queryClient.getQueryData(snapshotKey(serverId, sessionId))).toEqual(
    streamed.snapshot,
  );
});

it('reads nothing for a Session whose Feed the cache already holds', async () => {
  const queryClient = createQueryClient(serverId);
  const client = reader();

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);
  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(client.feed.page.query).toHaveBeenCalledOnce();
  expect(client.session.get.query).toHaveBeenCalledOnce();
});

it('leaves the cache as it was when the Server cannot be read', async () => {
  const queryClient = createQueryClient(serverId);

  const client: SessionFeedReader = {
    feed: { page: { query: () => Promise.reject(new Error('offline')) } },
    session: { get: { query: () => Promise.reject(new Error('offline')) } },
  };

  await prefetchSessionFeed({ queryClient, serverId, client }, sessionId);

  expect(
    queryClient.getQueryData(feedKey(serverId, sessionId)),
  ).toBeUndefined();
  expect(
    queryClient.getQueryData(snapshotKey(serverId, sessionId)),
  ).toBeUndefined();
});

it('keeps a snapshot the subscription wrote while its own read was on its way', async () => {
  const queryClient = createQueryClient(serverId);
  const client = reader();
  const answer = Promise.withResolvers<typeof streamed.snapshot>();
  const live = { ...streamed.snapshot, title: 'Written by the subscription' };

  client.session.get.query = (): Promise<typeof streamed.snapshot> =>
    answer.promise;

  const prefetched = prefetchSessionFeed(
    { queryClient, serverId, client },
    sessionId,
  );

  queryClient.setQueryData(snapshotKey(serverId, sessionId), live);
  answer.resolve(streamed.snapshot);
  await prefetched;

  expect(queryClient.getQueryData(snapshotKey(serverId, sessionId))).toEqual(
    live,
  );
});
