import {
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  mergeServerSessions,
  serverListKey,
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
  originalIdOf: (rowId: string) => string | undefined;
  projectOf: (key: string) => SessionProject | undefined;
};

type ServerActions = Pick<
  SessionListViewProps,
  | 'onLoadMore'
  | 'onRefresh'
  | 'onRename'
  | 'onArchive'
  | 'onUnarchive'
  | 'onArchiveMany'
  | 'onRemoveProject'
> & { onRowsDrawn: (sessionIds: readonly string[]) => void };

interface SessionProject {
  serverId: string;
  projectId: string;
}

type MergedList = Omit<MergedSessions, 'projects' | 'agents' | 'projectOf'>;

// Agents are named the same on every Server, so a row finds its Agent's logo whichever Server listed it first.
const uniqueAgents = (
  lists: readonly SessionListViewProps['agents'][],
): SessionListViewProps['agents'] => [
  ...new Map(lists.flat().map((agent) => [agent.id, agent])).values(),
];

const projectsOf = (
  servers: readonly ServerSessions[],
): Pick<MergedSessions, 'projects' | 'projectOf'> => {
  const owners = new Map<string, SessionProject>();

  const projects = servers.flatMap(({ serverId, projects }) =>
    (projects ?? []).map((project) => {
      const id = serverListKey(serverId, project.id);
      owners.set(id, { serverId, projectId: project.id });

      return { ...project, id };
    }),
  );

  return { projects, projectOf: (id) => owners.get(id) };
};

const pluginRowsOf = (
  servers: readonly ServerSessions[],
): ServerSessions['plugins']['rows'] =>
  new Map(
    servers.flatMap(({ serverId, plugins }) =>
      [...plugins.rows].map(
        ([id, items]) => [serverListKey(serverId, id), items] as const,
      ),
    ),
  );

const sameParts = <Part>(
  a: readonly Part[],
  b: readonly Part[],
  equal: (before: Part, after: Part) => boolean,
): boolean =>
  a.length === b.length &&
  a.every((part, index) => {
    const next = b[index];

    return next !== undefined && equal(part, next);
  });

/*
 * A value built from one part per Server, built again only when a part changes: a Session changing on one Server
 * leaves the Projects, Agents and Plugin items the list draws with the identity they had (React's "storing
 * information from previous renders").
 */
function usePartsMemo<Part, Value>(
  parts: readonly Part[],
  build: (parts: readonly Part[]) => Value,
  equal: (before: Part, after: Part) => boolean = Object.is,
): Value {
  const [held, setHeld] = useState(() => ({ parts, value: build(parts) }));

  if (sameParts(held.parts, parts, equal)) return held.value;

  const next = { parts, value: build(parts) };

  setHeld(next);

  return next.value;
}

function merged(servers: readonly ServerSessions[]): MergedList {
  const { sessions, serverIdOf } = mergeServerSessions(servers);
  const byId = new Map(servers.map((server) => [server.serverId, server]));

  const originalIds = new Map(
    sessions.map((session) => [session.sessionId, session.originalSessionId]),
  );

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
    originalIdOf: (id) => originalIds.get(id),
  };
}

// Each Server's Sessions grouped from a list of ids, so one archive reaches each Server once.
function idsByServer(
  sessionIds: readonly string[],
  { serverOf, originalIdOf }: MergedList,
): Map<ServerSessions, string[]> {
  const grouped = new Map<ServerSessions, string[]>();

  for (const id of sessionIds) {
    const server = serverOf(id);

    const original = originalIdOf(id);

    if (server && original)
      grouped.set(server, [...(grouped.get(server) ?? []), original]);
  }

  return grouped;
}

type Latest = MergedList & {
  projectOf: MergedSessions['projectOf'];
  servers: readonly ServerSessions[];
  allServers: readonly ServerSessions[];
  reportsRows: boolean;
};

// Archives each Server's share of the ids on that Server.
function archiveOnServers(ids: readonly string[], latest: Latest): void {
  for (const [server, own] of idsByServer(ids, latest))
    server.onArchiveMany(own);
}

function unarchiveOnServers(id: string, latest: Latest): void {
  const original = latest.originalIdOf(id);

  if (original) latest.serverOf(id)?.onUnarchive(original);
}

// Asks the Server that holds the Project, which draws its own alert.
function removeProjectOnServer(
  name: string,
  projectKey: string,
  latest: Latest,
): void {
  const owner = latest.projectOf(projectKey);

  if (!owner) return;

  latest.allServers
    .find(({ serverId }) => serverId === owner.serverId)
    ?.onRemoveProject({ id: owner.projectId, name });
}

function loadMoreOnServers({ servers }: Latest): void {
  for (const server of servers) server.onLoadMore();
}

function rowsDrawnOnServers(ids: readonly string[], latest: Latest): void {
  const grouped = idsByServer(ids, latest);

  for (const server of latest.allServers)
    server.plugins.onRowsDrawn?.(grouped.get(server) ?? []);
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
function useServerActions(
  latest: RefObject<Latest>,
  reportsRows: boolean,
): ServerActions {
  const drawnRows = useRef<readonly string[]>([]);

  // The tab keeps its List mounted. Replay its last visible rows when selected again.
  useLayoutEffect(() => {
    if (reportsRows) rowsDrawnOnServers(drawnRows.current, latest.current);
  }, [latest, reportsRows]);

  return useMemo(
    () => ({
      onLoadMore: () => loadMoreOnServers(latest.current),
      onRefresh: () => refreshServers(latest.current),
      onRename: (id) => {
        const original = latest.current.originalIdOf(id);

        if (original) latest.current.serverOf(id)?.onRename(original);
      },
      onArchive: (id) => archiveOnServers([id], latest.current),
      onUnarchive: (id) => unarchiveOnServers(id, latest.current),
      onArchiveMany: (ids) => archiveOnServers(ids, latest.current),
      onRemoveProject: (name, projectKey) =>
        removeProjectOnServer(name, projectKey, latest.current),
      onRowsDrawn: (ids) => {
        drawnRows.current = ids;

        if (latest.current.reportsRows) rowsDrawnOnServers(ids, latest.current);
      },
    }),
    [latest, drawnRows],
  );
}

/*
 * Every Server's Sessions as one list (ADR-0022): rows from all of them, most recently active first, and each row's
 * actions reaching the Server it runs on. The actions keep one identity, so a row redraws only when its own Session
 * changes, and always reach the Servers as they are now.
 */
export function useMergedSessions(
  servers: readonly ServerSessions[],
  allServers: readonly ServerSessions[],
  reportsRows: boolean,
): MergedSessions & ServerActions & Pick<ServerSessions, 'plugins'> {
  const list = useMemo(() => merged(servers), [servers]);

  const projects = usePartsMemo(
    servers,
    projectsOf,
    (before, after) =>
      before.serverId === after.serverId && before.projects === after.projects,
  );

  const { projectOf } = projects;

  const latest = useRef<Latest>({
    ...list,
    projectOf,
    servers,
    allServers,
    reportsRows,
  });

  useLayoutEffect(() => {
    latest.current = { ...list, projectOf, servers, allServers, reportsRows };
  });

  const actions = useServerActions(latest, reportsRows);

  const agents = usePartsMemo(
    servers.map((server) => server.agents),
    uniqueAgents,
  );

  const rows = usePartsMemo(
    servers,
    pluginRowsOf,
    (before, after) =>
      before.serverId === after.serverId &&
      before.plugins.rows === after.plugins.rows,
  );

  const plugins = useMemo(
    () => ({ rows, onRowsDrawn: actions.onRowsDrawn }),
    [rows, actions.onRowsDrawn],
  );

  return { ...list, ...projects, agents, ...actions, plugins };
}
