import type { AppRouter } from '@repo/engine/router';
import {
  type InfiniteData,
  isCancelledError,
  keepPreviousData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
} from '@tanstack/react-query';
import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import { useCallback, useMemo } from 'react';
import { type ClientError, useTRPC } from '#features/connection';
import {
  type QueryProgress,
  sessionsListInput,
  useSessionsViewKept,
} from '#features/sessions';
import type { SessionsSearch } from './server-sessions';
import type { SessionListViewProps } from './session-list-view';

export type SessionPages = Pick<
  SessionListViewProps,
  | 'sessions'
  | 'loadMoreFailed'
  | 'isFetchingNextPage'
  | 'onLoadMore'
  | 'onRefresh'
> & {
  // The Server has older pages the App has not read yet.
  hasMore: boolean;
  progress: QueryProgress;
};

type SessionListQuery = UseInfiniteQueryResult<
  InfiniteData<
    inferRouterOutputs<AppRouter>['session']['list'],
    inferRouterInputs<AppRouter>['session']['list']['cursor'] | null
  >,
  ClientError
>;

/*
 * The Server pages most recently active first, so the pages loaded so far are the newest.
 * The list waits, pending behind its skeleton, until the view this Device kept has loaded.
 */
function useSessionListQuery({
  view,
  query,
}: SessionsSearch): SessionListQuery {
  const trpc = useTRPC();
  const viewKept = useSessionsViewKept();

  return useInfiniteQuery(
    trpc.session.list.infiniteQueryOptions(sessionsListInput(view, query), {
      enabled: viewKept,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      // Typing a search keeps the last results up instead of flashing the skeleton.
      placeholderData: keepPreviousData,
    }),
  );
}

function useUniqueSessions(
  data: SessionListQuery['data'],
): SessionListViewProps['sessions'] {
  return useMemo(
    () => [
      ...new Map(
        data?.pages
          .flatMap((page) => page.sessions)
          .map((session) => [session.sessionId, session]),
      ).values(),
    ],
    [data],
  );
}

function useLoadMore({
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
}: SessionListQuery): () => void {
  return useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
}

// The Sessions matching a search, a page at a time.
export function useSessionPages(search: SessionsSearch): SessionPages {
  const sessions = useSessionListQuery(search);

  return {
    sessions: useUniqueSessions(sessions.data),
    loadMoreFailed: sessions.isFetchNextPageError,
    isFetchingNextPage: sessions.isFetchingNextPage,
    hasMore: sessions.hasNextPage,
    onLoadMore: useLoadMore(sessions),
    onRefresh: useRefreshPages(sessions),
    progress: {
      failed: sessions.isLoadingError,
      pending: sessions.isPending,
    },
  };
}

// An Archive cancels the list's fetch to drop its rows, then refetches: a refresh it cancels did not fail.
function useRefreshPages({ refetch }: SessionListQuery): () => Promise<void> {
  return useCallback(async () => {
    try {
      await refetch({ throwOnError: true });
    } catch (error) {
      if (!isCancelledError(error)) throw error;
    }
  }, [refetch]);
}
