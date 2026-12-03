import {
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  mergeServerSessions,
  serversLoadState,
  sessionsLoadState,
} from '#features/sessions';
import type { ServerSessions } from './server-sessions';
import type { SessionListViewProps } from './session-list-view';

export type MergedSessions = Pick<
  SessionListViewProps,
  | 'sessions'
  | 'projects'
  | 'agents'
  | 'loadState'
  | 'liveUpdatesStopped'
  | 'loadMoreFailed'
  | 'isFetchingNextPage'
> & {
  // The Server a listed Session runs on, as its own queries read it.
  serverOf: (sessionId: string) => ServerSessions | undefined;
};

type ServerActions = Pick<
  SessionListViewProps,
  'onLoadMore' | 'onRefresh' | 'onRename' | 'onArchive' | 'onArchiveMany'
> & { onRowsDrawn: (sessionIds: readonly string[]) => void };

type MergedList = Omit<MergedSessions, 'projects' | 'agents'>;

// Agents are named the same on every Server, so a row finds its Agent's logo whichever Server listed it first.
const uniqueAgents = (
  lists: readonly SessionListViewProps['agents'][],
): SessionListViewProps['agents'] => [
  ...new Map(lists.flat().map((agent) => [agent.id, agent])).values(),
];

const projectsOf = (
  lists: readonly (SessionListViewProps['projects'] | undefined)[],
): SessionListViewProps['projects'] =>
  lists.flatMap((projects) => projects ?? []);

const pluginRowsOf = (
  lists: readonly ServerSessions['plugins']['rows'][],
): ServerSessions['plugins']['rows'] =>
  new Map(lists.flatMap((rows) => [...rows]));

const sameParts = <Part>(a: readonly Part[], b: readonly Part[]): boolean =>
  a.length === b.length && a.every((part, index) => part === b[index]);

/*
 * A value built from one part per Server, built again only when a part changes: a Session changing on one Server
 * leaves the Projects, Agents and Plugin items the list draws with the identity they had (React's "storing
 * information from previous renders").
 */
function usePartsMemo<Part, Value>(
  parts: readonly Part[],
  build: (parts: readonly Part[]) => Value,
): Value {
  const [held, setHeld] = useState(() => ({ parts, value: build(parts) }));

  if (sameParts(held.parts, parts)) return held.value;

  const next = { parts, value: build(parts) };

  setHeld(next);

  return next.value;
}

function merged(servers: readonly ServerSessions[]): MergedList {
  const { sessions, serverIdOf } = mergeServerSessions(servers);
  const byId = new Map(servers.map((server) => [server.serverId, server]));

  const serverOf = (sessionId: string): ServerSessions | undefined => {
    const serverId = serverIdOf.get(sessionId);

    return serverId === undefined ? undefined : byId.get(serverId);
  };

  return {
    sessions,
    loadState: serversLoadState(
      servers.map((server) =>
        sessionsLoadState([server.projectsProgress, server.progress]),
      ),
    ),
    liveUpdatesStopped: servers.some((server) => server.liveUpdatesStopped),
    loadMoreFailed: servers.some((server) => server.loadMoreFailed),
    isFetchingNextPage: servers.some((server) => server.isFetchingNextPage),
    serverOf,
  };
}

// Each Server's Sessions grouped from a list of ids, so one archive reaches each Server once.
function idsByServer(
  sessionIds: readonly string[],
  serverOf: MergedSessions['serverOf'],
): Map<ServerSessions, string[]> {
  const grouped = new Map<ServerSessions, string[]>();

  for (const id of sessionIds) {
    const server = serverOf(id);

    if (server) grouped.set(server, [...(grouped.get(server) ?? []), id]);
  }

  return grouped;
}

type Latest = MergedList & { servers: readonly ServerSessions[] };

// Archives each Server's share of the ids on that Server.
function archiveOnServers(ids: readonly string[], latest: Latest): void {
  for (const [server, own] of idsByServer(ids, latest.serverOf))
    server.onArchiveMany(own);
}

function loadMoreOnServers({ servers }: Latest): void {
  for (const server of servers) server.onLoadMore();
}

function rowsDrawnOnServers(ids: readonly string[], { servers }: Latest): void {
  for (const server of servers) server.plugins.onRowsDrawn?.(ids);
}

/*
 * Refreshes every Server's Sessions. A Server that cannot be reached leaves its rows as they were; the refresh fails
 * only when no Server answered, as it did when the list read one.
 */
async function refreshServers({ servers }: Latest): Promise<void> {
  const settled = await Promise.allSettled(
    servers.flatMap(({ onRefresh }) => (onRefresh ? [onRefresh()] : [])),
  );

  const failures = settled.flatMap((result) =>
    result.status === 'rejected' ? [result.reason] : [],
  );

  if (failures.length > 0 && failures.length === settled.length)
    throw failures[0];
}

// The actions read the Servers as they are when called, so they keep one identity however often the Servers change.
function useServerActions(latest: RefObject<Latest>): ServerActions {
  return useMemo(
    () => ({
      onLoadMore: () => loadMoreOnServers(latest.current),
      onRefresh: () => refreshServers(latest.current),
      onRename: (id) => latest.current.serverOf(id)?.onRename(id),
      onArchive: (id) => archiveOnServers([id], latest.current),
      onArchiveMany: (ids) => archiveOnServers(ids, latest.current),
      onRowsDrawn: (ids) => rowsDrawnOnServers(ids, latest.current),
    }),
    [latest],
  );
}

/*
 * Every Server's Sessions as one list (ADR-0022): rows from all of them, most recently active first, and each row's
 * actions reaching the Server it runs on. The actions keep one identity, so a row redraws only when its own Session
 * changes, and always reach the Servers as they are now.
 */
export function useMergedSessions(
  servers: readonly ServerSessions[],
): MergedSessions & ServerActions & Pick<ServerSessions, 'plugins'> {
  const list = useMemo(() => merged(servers), [servers]);

  const latest = useRef<Latest>({ ...list, servers });

  useLayoutEffect(() => {
    latest.current = { ...list, servers };
  });

  const actions = useServerActions(latest);

  const projects = usePartsMemo(
    servers.map((server) => server.projects),
    projectsOf,
  );

  const agents = usePartsMemo(
    servers.map((server) => server.agents),
    uniqueAgents,
  );

  const rows = usePartsMemo(
    servers.map((server) => server.plugins.rows),
    pluginRowsOf,
  );

  const plugins = useMemo(
    () => ({ rows, onRowsDrawn: actions.onRowsDrawn }),
    [rows, actions.onRowsDrawn],
  );

  return { ...list, projects, agents, ...actions, plugins };
}
