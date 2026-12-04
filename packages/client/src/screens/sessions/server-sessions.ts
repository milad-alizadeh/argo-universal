import type { AgentServer } from '@repo/contracts';
import type { QueryProgress, SessionsListPlugins } from '#features/sessions';
import type { SessionListViewProps } from './session-list-view';

export type SessionsSearch = Pick<SessionListViewProps, 'view' | 'query'>;

// One Server's Sessions as its own queries have them, with the actions that reach that Server.
export interface ServerSessions {
  serverId: string;
  remoteServerName?: string;
  sessions: SessionListViewProps['sessions'];
  // The Server has older pages the App has not read yet.
  hasMore: boolean;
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
}
