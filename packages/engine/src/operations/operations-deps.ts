import type { AgentsRouterDeps, RegistryDeps } from '../agents';
import type { AppNavigation } from '../app-navigation';
import type { ChartPreview } from '../chart-preview';
import type { ConversationsPort } from '../conversation';
import type { FeedDeps } from '../feed';
import type { ManagedMcpServers } from '../mcp';
import type { Notifications } from '../notifications';
import type { PluginsRouterDeps } from '../plugins';
import type { Runs } from '../runs';
import type { ScreenSight } from '../screen-sight';
import type { Sessions } from '../sessions';
import type { Simulators } from '../simulators';
import type { SessionTokens } from './session-tokens';
import type { OperationWaitClock } from './work';

export type OperationsDeps = RegistryDeps &
  Pick<FeedDeps, 'findWriter'> &
  Pick<AgentsRouterDeps, 'sessionConnections' | 'installedAgents'> & {
    sessions: Sessions;
    runs: Runs;
    simulators: Simulators;
    conversation: ConversationsPort;
    appNavigation: AppNavigation;
    screenSight: ScreenSight;
    chartPreview: ChartPreview;
    notifications: Notifications;
    controlToken: string;
    userHome: string;
    sessionTokens: SessionTokens;
    mcpServers: ManagedMcpServers;
    blobsFolder: string;
    plugins: PluginsRouterDeps;
    operationWaitClock?: OperationWaitClock;
    sessionCommandSignal?: AbortSignal;
  };
