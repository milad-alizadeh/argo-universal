// What the merge reads of a listed Session: `session.list` orders every Server's pages by last activity.
interface ListedSession {
  sessionId: string;
  activityAt: number;
}

// One Server's Sessions as far as its pages have loaded, newest first.
export interface ServerSessionPages<Session extends ListedSession> {
  serverId: string;
  sessions: readonly Session[];
  // The Server has older pages the App has not read yet.
  hasMore: boolean;
}

export interface MergedServerSessions<Session extends ListedSession> {
  sessions: Session[];
  // The id of the Server each listed Session runs on, by Session id.
  serverIdOf: ReadonlyMap<string, string>;
}

/*
 * The oldest activity the merged list can show without a gap: a Server with unread pages may still hold a Session
 * active just after its oldest loaded one, so nothing older than that is shown until the page arrives. A Server that
 * has loaded nothing yet sets no limit; the list says it is still loading instead.
 */
function shownSince<Session extends ListedSession>(
  servers: readonly ServerSessionPages<Session>[],
): number {
  const edges = servers.flatMap(({ hasMore, sessions }) =>
    hasMore && sessions.length > 0
      ? [Math.min(...sessions.map((s) => s.activityAt))]
      : [],
  );

  return Math.max(Number.NEGATIVE_INFINITY, ...edges);
}

// Every Server's Sessions as one list, most recently active first, each keyed to the Server it runs on (ADR-0022).
export function mergeServerSessions<Session extends ListedSession>(
  servers: readonly ServerSessionPages<Session>[],
): MergedServerSessions<Session> {
  const since = shownSince(servers);

  const serverIdOf = new Map(
    servers.flatMap(({ serverId, sessions }) =>
      sessions.map(({ sessionId }): [string, string] => [sessionId, serverId]),
    ),
  );

  const sessions = servers
    .flatMap((server) => server.sessions)
    .filter(({ activityAt }) => activityAt >= since)
    .sort((a, b) => b.activityAt - a.activityAt);

  return { sessions, serverIdOf };
}
