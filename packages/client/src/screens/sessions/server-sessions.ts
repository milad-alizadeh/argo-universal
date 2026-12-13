import type { AgentServer } from '@repo/contracts';
import type { QueryProgress, SessionsListPlugins } from '#features/sessions';
import type { RemovableProject } from '#features/settings';
import type { SessionListViewProps } from './session-list-view';
import type { SessionPages } from './use-session-pages';

export type SessionsSearch = Pick<SessionListViewProps, 'view' | 'query'>;

// One Server's Sessions as its own queries have them, with the actions that reach that Server.
export interface ServerSessions {
  serverId: string;
  remoteServerName?: string;
  // Keyed to this Server for the merged list; they keep their objects while other Sessions change.
  sessions: SessionPages['scoped'];
  progress: QueryProgress;
  // Undefined until the Server lists them; they group its rows.
  projects: SessionListViewProps['projects'] | undefined;
  projectsProgress: QueryProgress;
  agents: AgentServer[];
  liveUpdatesStopped: boolean;
  loadMoreFailed: boolean;
  isFetchingNextPage: boolean;
  plugins: Pick<SessionsListPlugins, 'rows' | 'onRowsDrawn'>;
  onLoadMore: () => void;
  onRefresh?: () => Promise<void>;
  // Opens a Session on its Server, which starts its opted-in Runs.
  onOpen: (sessionId: string) => void;
  onRename: (sessionId: string) => void;
  onArchiveMany: (sessionIds: readonly string[]) => void;
  onUnarchive: (sessionId: string) => void;
  // Asks before removing one of this Server's Projects from Argo.
  onRemoveProject: (project: RemovableProject) => void;
}
