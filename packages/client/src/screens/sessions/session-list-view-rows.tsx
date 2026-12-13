import type * as React from 'react';
import {
  SessionRowCallProvider,
  SessionsList,
  type SessionsListProps,
} from '#features/sessions';
import type { SessionListViewProps } from './session-list-view';

type ListData = Pick<
  SessionsListProps,
  | 'projects'
  | 'agents'
  | 'sessions'
  | 'query'
  | 'serverUnavailable'
  | 'view'
  | 'selectedSessionId'
  | 'plugins'
  | 'logoMotion'
>;

function listData(props: SessionListViewProps): ListData {
  return {
    projects: props.projects,
    agents: props.agents,
    sessions: props.sessions,
    query: props.query,
    serverUnavailable: props.serverUnavailable,
    view: props.view,
    selectedSessionId: props.selectedSessionId,
    plugins: props.plugins,
    logoMotion: props.logoMotion,
  };
}

type ListActions = Pick<
  SessionsListProps,
  | 'onNewSession'
  | 'onStartSession'
  | 'onProjectSettings'
  | 'onRemoveProject'
  | 'onSelect'
  | 'onRename'
  | 'onArchive'
  | 'onUnarchive'
  | 'onArchiveMany'
  | 'onRefresh'
  | 'onEndReached'
>;

function listActions(props: SessionListViewProps): ListActions {
  return {
    onNewSession: props.onNewSessionInProject,
    onStartSession: props.onNewSession,
    onProjectSettings: props.onProjectSettings,
    onRemoveProject: props.onRemoveProject,
    onSelect: props.onSelect,
    onRename: props.onRename,
    onArchive: props.onArchive,
    onUnarchive: props.onUnarchive,
    onArchiveMany: props.onArchiveMany,
    onRefresh: props.onRefresh,
    onEndReached: props.onLoadMore,
  };
}

export function SessionsListContent(
  props: SessionListViewProps,
): React.JSX.Element {
  return (
    <SessionRowCallProvider value={props.call ?? null}>
      <SessionsList {...listData(props)} {...listActions(props)} />
    </SessionRowCallProvider>
  );
}
