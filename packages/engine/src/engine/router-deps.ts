import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { AcpResourceInput } from '../agents';
import { type AgentsRouterDeps } from '../agents';
import type { AppNavigationDeps } from '../app-navigation';
import type { BlobUploadDeps } from '../blob';
import { ChartPreview } from '../chart-preview';
import {
  feedNotices,
  noConversations,
  type ConversationsPort,
} from '../conversation';
import type { DevicesDeps } from '../devices';
import { type FeedDeps } from '../feed';
import type { ManagedMcpServers } from '../mcp';
import type { NetworkAccessDeps } from '../network-access';
import type { NotificationsDeps } from '../notifications';
import type { OperationWaitClock, SessionTokens } from '../operations';
import type { PairingDeps } from '../pairing/router';
import type { PluginsRouterDeps } from '../plugins';
import type { CommandRowPort, Runs } from '../runs';
import { ScreenSight, type ScreenSightDeps } from '../screen-sight';
import {
  createSessionConnections,
  createSessionReader,
  createSessionSnapshotWatcher,
  readSessionChanges,
  type SessionSources,
} from '../sessions';
import type { Simulators } from '../simulators';
import type { SystemDeps } from '../system';
import {
  createFeedSources,
  type FeedSources,
  type FeedSourcesInput,
} from './feed-sources';

export { createFeedSources } from './feed-sources';

export type AppRouterDeps = SessionSources &
  AgentsRouterDeps &
  BlobUploadDeps &
  SystemDeps &
  DevicesDeps &
  FeedDeps &
  NotificationsDeps &
  NetworkAccessDeps &
  AppNavigationDeps &
  ScreenSightDeps &
  PairingDeps & {
    userHome: string;
    logSessionResult?: (message: string) => void;
    sessionTokens: SessionTokens;
    mcpServers: ManagedMcpServers;
    controlToken: string;
    plugins: PluginsRouterDeps;
    conversation: ConversationsPort;
    runs: Runs;
    // Where the Feed row of a command a person pressed Play on is written.
    commandRows: CommandRowPort;
    simulators: Simulators;
    chartPreview: ChartPreview;
    operationWaitClock?: OperationWaitClock;
  };

// The Engine owns connection lifetimes and shared Feed sources.
type EngineSupplied =
  | keyof FeedDeps
  | 'createId'
  | 'userHome'
  | 'conversation'
  | 'screenSight'
  | 'chartPreview'
  | 'dropAgentConnections'
  | 'sessionConnections'
  | 'installedAgents';

export type AppRouterInput = Omit<AppRouterDeps, EngineSupplied> &
  FeedSourcesInput &
  Partial<
    Pick<
      AppRouterDeps,
      'createId' | 'userHome' | 'conversation' | 'screenSight'
    >
  > & {
    acp?: AcpResourceInput;
  };

// The Feed is where a capture's Notice is written.
const screenSightOf = (
  input: AppRouterInput,
  sources: Pick<FeedSources, 'findFeed'>,
): ScreenSight => input.screenSight ?? new ScreenSight(feedNotices(sources));

export function createAppRouterDeps(
  input: AppRouterInput,
  sources: FeedSources = createFeedSources(input),
): AppRouterDeps {
  const setup = createAgentSetup(input, sources);
  const readSession = createSessionReader(input.database);

  return {
    ...input,
    ...sources,
    ...setup,
    chartPreview: new ChartPreview(),
    readSession,
    readStoredChangesSummary: createStoredChangesReader(
      input,
      sources,
      readSession,
    ),
    watchSessionSnapshot: createSessionSnapshotWatcher(sources),
  };
}

function createStoredChangesReader(
  input: AppRouterInput,
  sources: Pick<FeedSources, 'findWriter'>,
  readSession: ReturnType<typeof createSessionReader>,
): FeedDeps['readStoredChangesSummary'] {
  return (sessionId) =>
    readSessionChanges(
      {
        database: input.database,
        writer: sources.findWriter(),
        baseBranch: input.baseBranch,
      },
      sessionId,
      readSession(sessionId),
    );
}

type AgentSetup = Pick<
  AppRouterDeps,
  | 'createId'
  | 'userHome'
  | 'conversation'
  | 'screenSight'
  | 'dropAgentConnections'
  | 'sessionConnections'
  | 'installedAgents'
>;

const conversationOf = (input: AppRouterInput): ConversationsPort =>
  input.conversation ?? noConversations;

// What the Engine's callers reach the Conversation and the screen through.
const portsOf = (
  input: AppRouterInput,
  sources: Pick<FeedSources, 'findFeed'>,
): Pick<AppRouterDeps, 'conversation' | 'screenSight'> => ({
  conversation: conversationOf(input),
  screenSight: screenSightOf(input, sources),
});

function createAgentSetup(
  input: AppRouterInput,
  sources: Pick<FeedSources, 'findFeed'>,
): AgentSetup {
  const sessionConnections = createSessionConnections(input.sessions);

  const { dropAgentConnections } = sessionConnections.acpResources();

  return {
    dropAgentConnections,
    sessionConnections,
    installedAgents: input.sessions.getSnapshot().context.installedAgents,
    createId: input.createId ?? randomUUID,
    userHome: input.userHome ?? homedir(),
    ...portsOf(input, sources),
  };
}
