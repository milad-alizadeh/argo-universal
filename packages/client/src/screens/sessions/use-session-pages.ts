import {
  isCancelledError,
  keepPreviousData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { type ClientError, useTRPC } from '#features/connection';
import {
  type QueryProgress,
  type ScopedSession,
  type ServerSessionRows,
  type SessionScope,
  selectServerSessions,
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
  // The same Sessions keyed to the Server that lists them, for the list that shows every Server's.
  scoped: ScopedSession<SessionListViewProps['sessions'][number]>[];
  progress: QueryProgress;
};

type SessionListQuery = UseInfiniteQueryResult<
  ServerSessionRows<SessionListViewProps['sessions'][number]>,
  ClientError
>;

/*
 * The Server pages most recently active first, so the pages loaded so far are the newest.
 * The list waits, pending behind its skeleton, until the view this Device kept has loaded.
 */
function useSessionListQuery(
  { view, query }: SessionsSearch,
  scope: SessionScope,
): SessionListQuery {
  const trpc = useTRPC();
  const viewKept = useSessionsViewKept();
  const { serverId, remoteServerName } = scope;

  // One `select` for as long as the Server stays the same, so the query does not read its pages again on every draw.
  const select = useMemo(
    () =>
      selectServerSessions<SessionListViewProps['sessions'][number]>({
        serverId,
        remoteServerName,
      }),
    [serverId, remoteServerName],
  );

  const options = trpc.session.list.infiniteQueryOptions(
    sessionsListInput(view, query),
    {
      enabled: viewKept,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      // Typing a search keeps the last results up instead of flashing the skeleton.
      placeholderData: keepPreviousData,
    },
  );

  return useInfiniteQuery({
    ...options,
    select,
  });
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

const noSessions: SessionPages['sessions'] = [];

const noScoped: SessionPages['scoped'] = [];

// The Sessions matching a search, a page at a time.
export function useSessionPages(
  search: SessionsSearch,
  scope: SessionScope,
): SessionPages {
  const sessions = useSessionListQuery(search, scope);

  return {
    sessions: sessions.data?.sessions ?? noSessions,
    scoped: sessions.data?.scoped ?? noScoped,
    loadMoreFailed: sessions.isFetchNextPageError,
    isFetchingNextPage: sessions.isFetchingNextPage,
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
