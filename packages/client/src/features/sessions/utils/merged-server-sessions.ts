// What scoping reads of a listed Session: `session.list` orders every Server's pages by last activity.
export interface ListedSession {
  sessionId: string;
  activityAt: number;
  projectId?: string;
  startedBySessionId?: string | null;
}

// Where a Session was listed: the Server it runs on, and that Server's name when it is not this Device's own.
export interface SessionScope {
  serverId: string;
  remoteServerName?: string;
}

// A listed Session keyed to its Server, so Sessions of different Servers never share an id.
export type ScopedSession<Session extends ListedSession> = Omit<
  Session,
  'sessionId'
> & {
  sessionId: string;
  originalSessionId: string;
  listedServerId: string;
  remoteServerName?: string;
};

// One Server's scoped Sessions as far as its pages have loaded, newest first.
export interface ServerSessionPages<Session extends ScopedListed> {
  serverId: string;
  sessions: readonly Session[];
}

// What the merge reads of a scoped Session.
interface ScopedListed {
  sessionId: string;
  activityAt: number;
}

export interface MergedServerSessions<Session extends ScopedListed> {
  sessions: Session[];
  // The id of the Server each listed Session runs on, by Session id.
  serverIdOf: ReadonlyMap<string, string>;
}

// These ids stay inside the merged view. Server calls use the original ids.
export const serverListKey = (serverId: string, id: string): string =>
  JSON.stringify([serverId, id]);

function uniqueSessionServers<Server extends { serverId: string }>(
  servers: readonly Server[],
): Server[] {
  const seen = new Set<string>();

  return servers.filter(({ serverId }) => {
    if (seen.has(serverId)) return false;

    seen.add(serverId);

    return true;
  });
}

/*
 * Scoping builds a Session again, so it belongs in the query's `select` (use-session-pages): TanStack shares the select's
 * result with the last one, and a Session that did not change keeps the object its row was drawn from.
 */
export function scopeSession<Session extends ListedSession>(
  session: Session,
  { serverId, remoteServerName }: SessionScope,
): ScopedSession<Session> {
  return {
    ...session,
    sessionId: serverListKey(serverId, session.sessionId),
    originalSessionId: session.sessionId,
    listedServerId: serverId,
    remoteServerName,
    ...(session.projectId && {
      projectId: serverListKey(serverId, session.projectId),
    }),
    ...(session.startedBySessionId && {
      startedBySessionId: serverListKey(serverId, session.startedBySessionId),
    }),
  };
}

// Every Server's Sessions as one list, most recently active first, each keyed to the Server it runs on (ADR-0022).
export function mergeServerSessions<Session extends ScopedListed>(
  sources: readonly ServerSessionPages<Session>[],
): MergedServerSessions<Session> {
  const servers = uniqueSessionServers(sources);

  const serverIdOf = new Map(
    servers.flatMap(({ serverId, sessions }) =>
      sessions.map(({ sessionId }): [string, string] => [sessionId, serverId]),
    ),
  );

  const sessions = servers
    .flatMap(({ sessions: listed }) => listed)
    .sort((a, b) => b.activityAt - a.activityAt);

  return { sessions, serverIdOf };
}
