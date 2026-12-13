import type { AgentServer } from '@repo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { memo, useEffect, useMemo } from 'react';
import { useInstalledAgents } from '#features/agents';
import {
  useConnectionState,
  useTRPC,
  useTRPCClient,
} from '#features/connection';
import { useSessionRowPlugins } from '#features/plugins';
import {
  ArchiveSessionAlert,
  liveUpdatesStopped,
  RenameSessionDialog,
  useSessionListUpdates,
} from '#features/sessions';
import {
  type RemoveProject,
  RemoveProjectAlert,
  useRemoveProject,
} from '#features/settings';
import { useServerScope } from '#lib/product/server-scope';
import type { ServerSessions, SessionsSearch } from './server-sessions';
import type { SessionListViewProps } from './session-list-view';
import { type ArchiveSession, useArchiveSession } from './use-archive-session';
import { type RenameSession, useRenameSession } from './use-rename-session';
import { type SessionPages, useSessionPages } from './use-session-pages';

export interface ServerSessionsSourceProps {
  serverId: string;
  search: SessionsSearch;
  // Told this Server's Sessions each time they change.
  onSessions: (sessions: ServerSessions) => void;
  // Told once the source goes, such as when the App lets its Server go.
  onGone: (serverId: string) => void;
}

const noAgents: AgentServer[] = [];

function useAgents(): AgentServer[] {
  const agents = useInstalledAgents();

  return agents.status === 'loaded' ? agents.agents : noAgents;
}

/*
 * Only the App's own adds refresh the kept Projects, so one added elsewhere (an Agent's `project.add`, `project.clone` or `project.create` Operation, the CLI, another App) is missing from them, and the list cannot draw a Session started in it.
 * Such a Session asks for the Projects again. The Projects the kept list lacks are keyed as one string, so each set of them asks once and a Session whose Project is gone does not ask on every change.
 */
function useProjectsReadForUnlistedSessions(
  projects: SessionListViewProps['projects'] | undefined,
  sessions: SessionListViewProps['sessions'],
): void {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const unlistedKey = useMemo((): string => {
    if (!projects) return '';

    const listed = new Set(projects.map(({ id }) => id));

    return [
      ...new Set(
        sessions
          .map(({ projectId }) => projectId)
          .filter((projectId) => !listed.has(projectId)),
      ),
    ]
      .sort()
      .join('\n');
  }, [projects, sessions]);

  useEffect(() => {
    if (unlistedKey)
      void queryClient.invalidateQueries(trpc.project.list.queryFilter());
  }, [unlistedKey, queryClient, trpc]);
}

// The Projects each Session row is drawn with; the list waits for them, since they group its rows.
function useProjects(
  sessions: SessionListViewProps['sessions'],
): Pick<ServerSessions, 'projects' | 'projectsProgress'> {
  const trpc = useTRPC();
  const projects = useQuery(trpc.project.list.queryOptions());

  useProjectsReadForUnlistedSessions(projects.data, sessions);

  const { isError: failed, isPending: pending } = projects;

  return useMemo(
    () => ({ projects: projects.data, projectsProgress: { failed, pending } }),
    [projects.data, failed, pending],
  );
}

// Live updates start once the list holds rows, from the Device or the Server, for them to land on.
function useLiveUpdatesStopped(listed: boolean): boolean {
  const listUpdates = useSessionListUpdates(listed);

  return liveUpdatesStopped(listUpdates.status, useConnectionState());
}

// Opening a row's Session explicitly starts its opted-in Runs, on the Server it runs on.
function useOpenOnServer(): ServerSessions['onOpen'] {
  const client = useTRPCClient();

  return useMemo(
    () =>
      (sessionId: string): void =>
        void client.session.open.mutate({ sessionId }).catch(() => {}),
    [client],
  );
}

interface ServerSessionsInput {
  serverId: string;
  remoteServerName: string | undefined;
  pages: SessionPages;
  rename: RenameSession;
  archive: ArchiveSession;
  remove: RemoveProject;
}

// What the rows draw beyond the Session: its Projects, Agents and Plugins, and whether live updates still arrive.
function useServerRows({
  pages,
}: Pick<ServerSessionsInput, 'pages'>): Pick<
  ServerSessions,
  'projects' | 'projectsProgress' | 'agents' | 'plugins' | 'liveUpdatesStopped'
> {
  const projects = useProjects(pages.sessions);
  const agents = useAgents();
  const plugins = useSessionRowPlugins(pages.sessions);
  const stopped = useLiveUpdatesStopped(!pages.progress.pending);

  return useMemo(
    () => ({ ...projects, agents, plugins, liveUpdatesStopped: stopped }),
    [projects, agents, plugins, stopped],
  );
}

function useServerSessions(input: ServerSessionsInput): ServerSessions {
  const { serverId, remoteServerName, pages, rename, archive, remove } = input;
  const rows = useServerRows(input);
  const onOpen = useOpenOnServer();
  const { failed, pending } = pages.progress;

  return useMemo(
    () => ({
      ...rows,
      serverId,
      remoteServerName,
      sessions: pages.scoped,
      progress: { failed, pending },
      loadMoreFailed: pages.loadMoreFailed,
      isFetchingNextPage: pages.isFetchingNextPage,
      onLoadMore: pages.onLoadMore,
      onRefresh: pages.onRefresh,
      onOpen,
      onRename: rename.onRename,
      onArchiveMany: archive.onArchiveMany,
      onUnarchive: archive.onUnarchive,
      onRemoveProject: remove.onRemove,
    }),
    [
      rows,
      serverId,
      remoteServerName,
      pages.scoped,
      failed,
      pending,
      pages.loadMoreFailed,
      pages.isFetchingNextPage,
      pages.onLoadMore,
      pages.onRefresh,
      onOpen,
      rename.onRename,
      archive.onArchiveMany,
      archive.onUnarchive,
      remove.onRemove,
    ],
  );
}

/*
 * One Server's Sessions, read with that Server's own queries, live updates, Plugins and row actions, and handed up
 * to the list that shows every Server's Sessions together (ADR-0022). It draws only its own rename dialog, archive
 * alert and Remove Project alert, which act on its Server. It is memoised, so the list redrawing with what it was told never redraws it.
 */
export const ServerSessionsSource = memo(function ServerSessionsSource({
  serverId,
  search,
  onSessions,
  onGone,
}: ServerSessionsSourceProps): React.JSX.Element {
  const { name, serverDevice } = useServerScope();
  const remoteServerName = serverDevice ? undefined : name;
  const pages = useSessionPages(search, { serverId, remoteServerName });
  const rename = useRenameSession(pages.sessions);
  const archive = useArchiveSession();
  const remove = useRemoveProject();

  const sessions = useServerSessions({
    serverId,
    remoteServerName,
    pages,
    rename,
    archive,
    remove,
  });

  useEffect(() => onSessions(sessions), [sessions, onSessions]);
  useEffect(() => (): void => onGone(serverId), [serverId, onGone]);

  return (
    <>
      <RenameSessionDialog {...rename.dialog} />
      <ArchiveSessionAlert {...archive.alert} />
      <RemoveProjectAlert {...remove.alert} />
    </>
  );
});
