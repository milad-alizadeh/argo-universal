import type {
  ClientContext,
  ClientRequestHandlersByMethod,
  InitializeResponse,
  NewSessionRequest,
  NewSessionResponse,
  PromptRequest,
  ResumeSessionRequest,
  ResumeSessionResponse,
  SessionId,
  SessionNotification,
  Stream,
} from '@agentclientprotocol/sdk/unstable';
import type { AgentLaunch, DeferredAgentLaunch } from '../..';
import type { LaunchLoginTerminal } from '../..';
import type { ManagedMcpEntry, ManagedMcpRequest } from '../../../mcp';
import type { AgentAccounts } from '../../account/agent-accounts';
import type { AuthChanges } from '../../auth/auth-changes';
import type { ConnectionAuthentication } from '../../auth/authenticate';
import type { UsageLimits, UsageLimitsStorage } from '../../usage-limits';
import type {
  AccountLaunch,
  AccountUsageRefresh,
} from '../../usage-limits/account-refresh';
import type { AsyncTaskUpdate } from '../connection/async-tasks';
import type { TerminalRequests } from '../connection/terminal-requests';

export type AcpSessionOpening =
  | { method: 'session/new'; params: NewSessionRequest }
  | {
      method: 'session/resume';
      params: ResumeSessionRequest;
    };

export type AcpSessionDestination = {
  registrationFinished?: Promise<void>;
  terminalRequests?: TerminalRequests;
  update: (notification: SessionNotification) => undefined;
  // A JetBrains AIR async task update from the Agent, which no ACP update carries (ADR-0016).
  asyncTask?: (update: AsyncTaskUpdate) => void;
  failed: (cause: unknown) => void;
  requestPermission: ClientRequestHandlersByMethod['session/request_permission'];
  createElicitation: ClientRequestHandlersByMethod['elicitation/create'];
};

export type AcpSessionLease = {
  launch: AgentLaunch;
  connectionKind: EntryKind['kind'];
  authentication?: ConnectionAuthentication;
  agent: ClientContext;
  sessionId: SessionId;
  initialization: InitializeResponse;
  steering?: boolean;
  // Marks a Turn running for its Agent's Usage limits reads; the returned function ends it.
  trackTurn: () => () => void;
  response: NewSessionResponse | ResumeSessionResponse;
  // A private connection's answer to whether its Agent loaded Argo's tools; a shared one gives none.
  argoTools?: () => ArgoToolsState;
  // The Argo instructions for an Agent that takes them only in a Prompt, until it accepts one.
  promptInstructions?: PromptInstructions;
  close: () => Promise<void>;
  // Rethrows a request's failure once a connection closure behind it has reached the Session.
  rejectRequest: (cause: unknown) => Promise<never>;
  readonly released: Promise<void>;
};

// Adds the Argo instructions to each Prompt until the Agent has accepted one that carried them.
export type PromptInstructions = {
  add: (prompt: PromptRequest) => PromptRequest;
  accepted: () => void;
};

// What one connection opens; the resources add which kind of connection it runs on.
export type AcpConnectionLease = Omit<AcpSessionLease, 'connectionKind'>;

// Whether a Session's Agent started `argo mcp`: it has, it may still, or it had its grace and did not.
export type ArgoToolsState = 'loaded' | 'waiting' | 'missing';

// What a Session's token grant gives its Agent process besides the environment.
export type AccessGrant = {
  release: () => void;
  argoTools?: () => ArgoToolsState;
  /*
   * The token this Session's managed MCP brokers present, issued on the first ask and released with the grant. It
   * is not the Session's token: a broker reaches the brokered MCP procedures and no Operation (ADR-0065), so an
   * Agent that reads it out of its own MCP configuration gains nothing Agent access governs.
   */
  brokerToken: () => string;
};

export type SessionProcessAccess = AccessGrant & {
  environment: NonNullable<AgentLaunch['sessionAccess']>;
  /*
   * Whether this Session's Agent gets Argo's own tools, CLI and token. False for a Session kept private only to
   * broker its Project's managed MCP servers, which Agent access off still allows (ADR-0065); absent means on.
   */
  argoAccess?: false;
};

// A private connection is one Session's own Agent process, holding that Session's access; a shared one serves its Agent and Project.
export type EntryKind =
  | { kind: 'shared' }
  | { kind: 'private'; access: SessionProcessAccess };

export type AcpOpenInput = {
  sessionId?: string;
  discardOnClose?: true;
  launch: DeferredAgentLaunch;
  opening: AcpSessionOpening;
  // The Devices section a system prompt carries after the Argo instructions (ADR-0053).
  devices?: string;
  destination: AcpSessionDestination;
  signal?: AbortSignal;
};

export type AcpProcess = {
  stream: Stream;
  exited: Promise<void>;
  exitError?: () => Error;
  terminate: () => Promise<void>;
};

export type AcpResourceInput = {
  runtimeDirectory?: string;
  sessionAccess?: (
    sessionId: string,
    projectId: string,
  ) => SessionProcessAccess | undefined;
  // The one function the managed MCP servers expose: the entries one Session's opening carries (#2620 extends it).
  managedMcp?: (request: ManagedMcpRequest) => ManagedMcpEntry[];
  launchLoginTerminal?: LaunchLoginTerminal;
  launchProcess?: (launch: AgentLaunch) => Promise<AcpProcess>;
  closeTimeoutMs?: number;
  // Where Usage limits are kept; without it none are kept.
  usageStorage?: UsageLimitsStorage;
};

export type AcpResources = {
  authentication: (
    launch: DeferredAgentLaunch,
  ) => Promise<ConnectionAuthentication>;
  findAuthentication: (
    agent: string,
    projectId: string,
  ) => Promise<ConnectionAuthentication> | undefined;
  authChanges: Pick<AuthChanges, 'watch'>;
  accounts: Pick<AgentAccounts, 'read' | 'signOut' | 'switched' | 'watch'>;
  usageLimits: Pick<UsageLimits, 'read' | 'watch' | 'owner'>;
  accountUsage: Pick<AccountUsageRefresh, 'refreshNow'>;
  // The Engine hands over how an Installed Agent's account is reached once its Installed Agents exist.
  provideAccountLaunch: (launchOf: AccountLaunch) => void;
  dropAgentConnections: (agentId: string) => void;
  isDirectoryInUse: (directory: string) => boolean;
  open: (input: AcpOpenInput) => Promise<AcpSessionLease>;
  shutdown: () => Promise<void>;
};
