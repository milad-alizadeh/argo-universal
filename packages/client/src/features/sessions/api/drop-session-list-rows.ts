import type { SessionListOutput } from '@repo/contracts';
import type {
  InfiniteData,
  QueryClient,
  QueryFilters,
} from '@tanstack/react-query';

type SessionListData = SessionListOutput | InfiniteData<SessionListOutput>;

export function withoutSessionRows(
  page: SessionListOutput,
  gone: ReadonlySet<string>,
): SessionListOutput {
  return {
    ...page,
    sessions: page.sessions.filter((session) => !gone.has(session.sessionId)),
  };
}

function dropFromLists(
  data: SessionListData,
  gone: ReadonlySet<string>,
): SessionListData {
  return 'pages' in data
    ? {
        ...data,
        pages: data.pages.map((page) => withoutSessionRows(page, gone)),
      }
    : withoutSessionRows(data, gone);
}

// Cancel any older reads before the optimistic removal so they cannot put the rows back.
export function dropSessionListRows(
  client: QueryClient,
  list: QueryFilters,
  ids: readonly string[],
): void {
  const gone = new Set(ids);

  void client.cancelQueries(list);
  client.setQueriesData<SessionListData>(
    list,
    (data) => data && dropFromLists(data, gone),
  );
}
