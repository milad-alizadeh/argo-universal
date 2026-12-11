import type {
  ContextUsage,
  PromptQueue,
  FollowUpSuggestion,
  PendingElicitation,
  PendingPermission,
  SessionConfigOption,
  SlashCommand,
  SessionOpenError,
  SessionUnarchiveOutput,
  ShellRecord,
} from '@repo/contracts';
import type { CoreHooks } from '@repo/contracts/plugins';
import type { createRejectionCounter } from '@repo/machine-log';
import type { AcpSessionLease, createAcpResponseReaders } from '../agents';
import type { FeedTurnEnding } from '../feed';
import type { WriterActorRef, WriterEvent } from '../storage';
import type {
  AcpLifetimeEvent,
  AcpSessionDependencies,
  AcpSessionLifetime,
} from './acp/acp-lifetime';
import type { SuggestionEvent } from './acp/follow-up/background-suggestions';
import type { AcpTurnOutcome } from './acp/prompts/prompt-outcome';
import type { AcpPromptRequest as PromptRequest } from './acp/prompts/prompt-types';
import type { LocalSubmission } from './acp/prompts/submission';
import type { ElicitationAnswerContent } from './acp/requests/elicitation-types';
import type { AgentWorkCommand, AgentWorkState } from './agent-work';
import type { ArchiveTerminals } from './archive/archive-terminals';
import type { ReadBaseBranch } from './changes-selection';
import type {
  SessionCreationReceipt,
  SessionCreationSettled,
} from './creation/creation-receipt';
import type {
  NativePermissionEvent,
  NativePermissions,
} from './native-permissions';
import type { PermissionHooked } from './permission-hooks';
import type { QueueSessionCommand } from './queue-command-types';
import type {
  QueueHoldConnections,
  QueueEditDisconnected,
} from './queue-hold-connections';
import type { QueueSteering } from './queue-steering/types';
import type { ClosingCommand } from './restart/restart-command';
import type { SessionData, SessionInput } from './session-data';
import type { Shells } from './shells';
import type { Subagents } from './subagents';

export const setConfigEvent = 'session.setConfigOption';

export const storageFailingEvent = 'session.storageFailing';

// The Engine began to stop, so a running Turn ends before the Agent's own shutdown output reaches the Feed (#2008).
export const serverStoppingEvent = 'session.serverStopping';

export const acpUpdateEvent = 'acp.update';

export const writeFeedEvent = 'writer.write';

export type FailureParameters = { error: unknown };

// What a Session asks the database writer to store, and the commit it may wait on.
export type SessionWrite = Pick<
  Extract<WriterEvent, { type: typeof writeFeedEvent }>,
  'job' | 'committed'
>;

export type SessionMachineInput = SessionInput & {
  now: () => number;
  createId: () => string;
  acp: AcpSessionDependencies;
  // The Engine's database writer, resolved once when the Session is opened.
  writer: WriterActorRef;
  archive?: boolean;
  archiveTerminals?: ArchiveTerminals;
  // Overrides how long an archive can be undone (tests).
  archiveUndoMs?: number;
  // Plugin Hooks on Permission requests and settled Turns (ADR-0027).
  hooks: CoreHooks;
  // The branch a Plugin names for the Session's work to merge into; its Changes are compared against it (ADR-0052).
  baseBranch?: ReadBaseBranch;
};

export type SessionCommand =
  | QueueSessionCommand
  | ({ type: 'session.prompt' } & LocalSubmission)
  | {
      type: 'session.answerPermission';
      requestId: PendingPermission['requestId'];
      optionId: PendingPermission['options'][number]['optionId'] | null;
    }
  | {
      type: 'session.answerElicitation';
      requestId: PendingElicitation['requestId'];
      action: 'accept' | 'decline' | 'cancel';
      content?: ElicitationAnswerContent;
    }
  | {
      type: typeof setConfigEvent;
      configId: string;
      value: string | boolean;
      applied?: PromiseWithResolvers<SessionConfigOption[]>;
      held?: boolean;
    }
  | { type: 'session.archive'; terminals?: ArchiveTerminals }
  | { type: 'session.unarchive' }
  | { type: 'session.cancel' }
  | AgentWorkCommand
  | ClosingCommand;

export type SessionEvent =
  | SuggestionEvent
  | SessionCommand
  | QueueEditDisconnected
  | AcpLifetimeEvent
  | { type: typeof storageFailingEvent }
  | { type: typeof serverStoppingEvent }
  | { type: 'session.shutdown' }
  | { type: 'agent.shellChanged'; shell: ShellRecord }
  | { type: 'agent.backgroundWorkChanged'; working: boolean }
  | PermissionHooked
  | NativePermissionEvent
  | SessionCreationSettled;

export interface SessionContext extends SessionData, AgentWorkState {
  input: SessionMachineInput;
  promptQueue: PromptQueue;
  queueHolds: Record<string, string>;
  queueSteering: QueueSteering | null;
  queueHoldConnections: QueueHoldConnections;
  queueCommitted: Promise<void>;
  dispatchingQueueId: string | null;
  archiveRequested: boolean;
  archivePausedSchedules?: SessionUnarchiveOutput['resumableSchedules'];
  archiveTerminals?: ArchiveTerminals;
  activeTurnId: string | null;
  // When the running Turn started, in epoch milliseconds.
  activeTurnStartedAt: number | null;
  usage: ContextUsage | null;
  followUpSuggestion: FollowUpSuggestion | null;
  permissionQueue: PendingPermission[];
  nativePermissions: NativePermissions;
  // The option a `tool.check` Hook chose for a queued request, by request id; it answers once the request is first in the queue.
  hookedPermissions: Record<string, string | null>;
  // The user (or a Hook) denied a Permission request during the running Turn.
  permissionDenied: boolean;
  elicitationQueue: PendingElicitation[];
  configOptions: SessionConfigOption[];
  slashCommands: SlashCommand[] | null;
  rejectedMessages: number;
  failure: string | null;
  openError: SessionOpenError | null;
  // False for a new Session until its Agent is ready and its row is written.
  stored: boolean;
  sessionInsertCommitted: Promise<'committed' | 'retrying' | 'failed'> | null;
  creationReceipt: SessionCreationReceipt | null;
  acpLifetime: AcpSessionLifetime;
  acpLease: AcpSessionLease | null;
  pendingSubmission: LocalSubmission | null;
  acpPrompt: PromptRequest | null;
  acpResponseReaders: ReturnType<typeof createAcpResponseReaders>;
  acpConfigurationRejections: ReturnType<typeof createRejectionCounter>;
  acpTurnOutcome: AcpTurnOutcome | null;
  turnEnding: FeedTurnEnding;
  configQueue: Extract<SessionCommand, { type: typeof setConfigEvent }>[];
  applyingConfig: Extract<
    SessionCommand,
    { type: typeof setConfigEvent }
  > | null;
  feedEnded: boolean;
  subagents: Subagents;
  shells: ShellRecord[];
  shellRuntime: Shells;
  // The Agent reports work in the background, which keeps the Session from being idle.
  backgroundWorking: boolean;
  // The database writer refused this Turn's Feed rows, so the Turn is cancelled and ends with a storage error.
  storageFailedTurn: boolean;
}
