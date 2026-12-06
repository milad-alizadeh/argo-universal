import type { SessionInfo, SessionListOutput } from '@repo/contracts';
import type {
  InfiniteData,
  QueryClient,
  QueryFilters,
} from '@tanstack/react-query';

type SessionListData = SessionListOutput | InfiniteData<SessionListOutput>;

const rowsOf = (data: SessionListData): readonly SessionInfo[] =>
  'pages' in data ? data.pages.flatMap((page) => page.sessions) : data.sessions;

// The row a Sessions list read already holds for a Session, on any page of any list `list` matches: what a list drew before its Session was opened.
export function listedSession(
  client: QueryClient,
  list: QueryFilters,
  sessionId: string,
): SessionInfo | undefined {
  for (const [, data] of client.getQueriesData<SessionListData>(list)) {
    const row = data && rowsOf(data).find((s) => s.sessionId === sessionId);

    if (row) return row;
  }

  return undefined;
}
