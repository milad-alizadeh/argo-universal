import type { SessionConfigOption } from '@repo/contracts';
import { countRejection } from '@repo/machine-log';
import {
  type ActorRefFrom,
  assertEvent,
  assign,
  enqueueActions,
  fromPromise,
  fromCallback,
  sendTo,
  setup,
  spawnChild,
  stateIn,
  stopChild,
  or,
  and,
  type InputFrom,
} from 'xstate';
import { sessionOpenError } from '../agents';
import {
  messageRejectedEvent,
  restartTurnError,
  turnEndingEvent,
  type FeedEvent,
  type FeedActorRef,
  type FeedInput,
  type FeedTurnEnding,
} from '../feed';
import { feedMachine } from '../feed';
import type { WriterActorRef, WriterCommit, WriterEvent } from '../storage';
import { readTodoList } from '../todo-list';
import {
  cancelAcp,
  closeAcp,
  commitPrompt,
  openAcp,
  moveAcp,
  promptAcp,
  publishTurn,
  type AcpOperationInput,
  type OpenedAcpSession,
} from './acp-operations';
import type { AcpLifetimeEvent, AcpSessionLifetime } from './acp/acp-lifetime';
import {
  argoToolsOutcome,
  missingArgoToolsNotice,
} from './acp/argo-tools-notice';
import {
  deniedOutcome,
  endsStaleProcess,
  promptFailureOutcome,
} from './acp/prompts/prompt-outcome';
import type {
  AcpPromptRequest as PromptRequest,
  AcpPromptResponse as PromptResponse,
} from './acp/prompts/prompt-types';
import { acpContextUsage, acpTurnUsage } from './acp/prompts/usage';
import { isReplayedHistory } from './acp/replayed-history';
import { isTodoListUpdate, todosUpdate } from './acp/todo-update';
import {
  admitsPermissionAnswer,
  answeredRequest,
} from './admission/answer-admission';
import { saveSessionArchive } from './archive/archive-operations';
import { removeSessionCheckout } from './archive/checkout-cleanup';
import { archiveFailure } from './archive/own-archive';
import { type ClosureStep, nextClosureStep } from './closure/closure-step';
import { sessionConfiguration, type ConfigurationStep } from './configuration';
import { creationSettledEvent } from './creation/creation-receipt';
import {
  createSessionCheckout,
  toSessionInsert,
} from './creation/session-create-data';
import { initialSessionContext } from './initial-context';
import { nativePermissionEvent } from './native-permissions';
import { pendingInputRequest } from './pending-input';
import {
  permissionHookedEvent,
  toolCallHooks,
  toolCallHooksId,
} from './permission-hooks';
import { prepareQueuedPrompt } from './prepare-queued-prompt';
import { queueWrite } from './prompt-queue';
import { queueCommandStep } from './queue-command-step';
import {
  disconnectedQueueHold,
  stopQueueHolds,
} from './queue-hold-connections';
import { reserveQueueSteering, finishQueueSteering } from './queue-steering';
import {
  selectQueuedPrompt,
  removeQueuedPrompt,
  startQueuedTurn,
  withQueuePause,
  endQueuedTurn,
  hasQueuedPrompt,
} from './queue-steps';
import {
  cancelRequests,
  hookedAnswer,
  deniesPermission,
  permissionOutcome,
  rememberHookedPermission,
  withdrawRequest,
} from './request-queues';
import { restartStep } from './restart/restart-step';
import {
  acpUpdateEvent,
  setConfigEvent,
  serverStoppingEvent,
  storageFailingEvent,
  writeFeedEvent,
  type SessionContext,
  type SessionEvent,
  type SessionMachineInput,
  type SessionWrite,
} from './session-context';
import type {
  NewSessionInput,
  SessionData,
  SessionInput,
} from './session-data';
import { discardSession, type SessionDiscard } from './session-discard';
import { sessionFeedInput } from './session-feed';
import { loadSession } from './session-load';
import { SessionRowUpdateJob, SessionTitleJob } from './session-storage';
import { withShell } from './shells';
import {
  declareSubagentRole,
  flushSubagents,
  ownsSubagentUpdate,
  routeSubagentUpdate,
  subagentFeed,
} from './subagents';
import {
  sessionTurn,
  type EndTurnParameters,
  type StartTurnParameters,
  type TurnStep,
} from './turn';
import type { TurnHappening } from './turn-happenings';

type AgentUpdateEvent = Extract<FeedEvent, { type: 'feed.acpUpdate' }>;

// An update for the Feed as the Agent would send it, in the Session's ACP session and its running Turn.
const agentUpdate = (
  context: SessionContext,
  update: AgentUpdateEvent['update'],
): AgentUpdateEvent => ({
  type: 'feed.acpUpdate',
  acpSessionId: context.vendorSessionId ?? context.sessionId,
  update,
  turnId: context.activeTurnId,
});

const keepsTodoList = (context: SessionContext): boolean =>
  readTodoList(context.input.database).enabled;

export type {
  SessionCommand,
  SessionContext,
  SessionMachineInput,
} from './session-context';

const rejectedMessageEvent = 'agent.messageRejected';

const closedSessionTarget = '#session.finishing';

const discardingSessionTarget = '#session.discarding';

const acpPermissionEvent = 'acp.permissionRequested';

const acpElicitationEvent = 'acp.elicitationRequested';

const answerPermissionEvent = 'session.answerPermission';

const acpRequestWithdrawnEvent = 'acp.requestWithdrawn';

const answerElicitationEvent = 'session.answerElicitation';

const configuringState = 'configuring';

const cancellingTarget = '.cancelling';

const cancellingTurn = [
  'rememberCancellation',
  'cancelSessionRequests',
  'publishCancellation',
] as const;

/*
 * What a state means to the code outside this statechart, so a renamed state never changes admission:
 * - starting: creating, loading or opening its Agent; a command waits for it.
 * - ready: accepts Session commands, archiving included; a close while archiving is refused.
 * - settling: a choice or a cancellation is in flight; a prompt waits for it.
 * - closing: closing or flushing; a close waits for it instead of being sent again.
 * - archived: read-only; a command is refused and a close waits for the actor to stop.
 * - turn, running, requiresAction: not admission; Tool calls and the Session snapshot read them.
 */
type SessionTag =
  | 'starting'
  | 'ready'
  | 'settling'
  | 'closing'
  | 'archived'
  | 'turn'
  | 'running'
  | 'requiresAction';

type SessionDataParameters = { data: SessionData };

type FailureParameters = { error: unknown };

type CrashNoticeParameters = { duringTurn?: boolean } | undefined;

type CommitStatus = 'committed' | 'retrying' | 'failed';

type RememberedLease = Pick<
  SessionContext,
  'acpLease' | 'vendorSessionId' | 'configOptions' | 'usage'
>;

const leaseValues = (
  context: SessionContext,
  { lease, configOptions }: OpenedAcpSession,
): RememberedLease => ({
  acpLease: lease,
  vendorSessionId: lease.sessionId,
  configOptions,
  usage: context.usage
    ? acpContextUsage(context.usage, lease.initialization)
    : null,
});

type AcpUpdate = Extract<
  SessionEvent,
  { type: typeof acpUpdateEvent }
>['notification']['update'];

const titleFrom = (update: AcpUpdate): string | undefined =>
  update.sessionUpdate === 'session_info_update'
    ? update.title?.trim()
    : undefined;

type LoadSessionInput = {
  session: SessionInput;
  writer: WriterActorRef | undefined;
};

export const checkoutLimit = 10_000;

// How long an archived Session can be undone before its checkout is removed: the 5-second toast, plus time for an Undo clicked near its end to reach the Server.
const archiveUndoMs = 6_000;

const connectionLostBeforePrompt =
  'The Agent connection failed before the prompt was sent';

const writer = ({ context }: { context: SessionContext }): WriterActorRef =>
  context.input.writer;

type WriteQueue = {
  sendTo: (target: WriterActorRef, event: WriterEvent) => void;
};

const enqueueWrites = (
  enqueue: WriteQueue,
  context: SessionContext,
  writes: readonly SessionWrite[],
): void => {
  for (const write of writes)
    enqueue.sendTo(context.input.writer, { type: writeFeedEvent, ...write });
};

type StepQueue = WriteQueue & {
  assign: (change: Partial<SessionContext>) => void;
};

type ChangeAndWrites = Pick<ConfigurationStep, 'writes'> & {
  change?: Partial<SessionContext>;
};

// Any step's change to the Session, when it has one, then its writes.
const enqueueChangeAndWrites = (
  enqueue: StepQueue,
  context: SessionContext,
  step: ChangeAndWrites | undefined,
): void => {
  if (!step) return;

  if (step.change) enqueue.assign(step.change);
  enqueueWrites(enqueue, context, step.writes);
};

type TurnQueue = StepQueue & {
  sendTo: (target: FeedActorRef | 'feed', event: FeedEvent) => void;
  emit: (happening: TurnHappening) => void;
};

// Each Subagent's Feed hears its Turn end before its write is queued.
const enqueueSubagentTurns = (
  enqueue: TurnQueue,
  context: SessionContext,
  step: TurnStep,
): void => {
  for (const { feed, event, write } of step.subagentTurns) {
    enqueue.sendTo(feed, event);
    enqueueWrites(enqueue, context, [write]);
  }
};

// A Turn step: its change and writes, then its events for the Feeds, the Subagents' before the Session's own; its Turn happenings are reported last.
const enqueueTurnStep = (
  enqueue: TurnQueue,
  context: SessionContext,
  step: TurnStep,
): void => {
  enqueueChangeAndWrites(enqueue, context, step);
  enqueueSubagentTurns(enqueue, context, step);

  for (const event of step.feed) enqueue.sendTo('feed', event);

  for (const happening of step.happenings) enqueue.emit(happening);
};

// What the Agent reported the Turn ended with: a Stop wins the reason, and a denial under it is carried on.
const acpOutcome = (
  context: SessionContext,
  output: PromptResponse,
): EndTurnParameters => {
  const stopped = context.turnEnding.kind === 'cancel';

  return {
    stopReason: stopped ? 'cancelled' : output.stopReason,
    ...deniedOutcome(stopped, output.stopReason, context.permissionDenied),
    usage: acpTurnUsage(
      output.usage,
      context.acpLease?.initialization.agentInfo,
    ),
  };
};

const crashDuringTurn = (params: CrashNoticeParameters): boolean =>
  params?.duringTurn ?? false;

const recordAuthentication = (
  context: SessionContext,
  params: FailureParameters,
): void => context.acpLease?.authentication?.recordRequired(params.error);

const commitAcknowledgement = (
  committed: PromiseWithResolvers<CommitStatus>,
): WriterCommit => ({
  resolve: () => committed.resolve('committed'),
  reject: (_cause, retrying) =>
    committed.resolve(retrying ? 'retrying' : 'failed'),
});

// The Session's one child actor: its Feed, invoked under the id "feed".
type SessionChildren = { feed: 'feed'; [id: `subagent:${string}`]: 'feed' };

const sessionSetup = setup({
  // SAFETY: XState v5 reads these as type-only declarations; the empty objects are never used as runtime values.
  types: {
    input: {} as SessionMachineInput,
    children: {} as SessionChildren,
    context: {} as SessionContext,
    events: {} as SessionEvent,
    output: {} as Pick<SessionContext, 'failure' | 'openError'>,
    emitted: {} as TurnHappening,
    tags: {} as SessionTag,
  },
  actors: {
    prepareQueuedPrompt: fromPromise(({ input }: { input: SessionContext }) =>
      prepareQueuedPrompt(input),
    ),
    toolCallHooks,
    saveArchive: fromPromise<
      Awaited<ReturnType<typeof saveSessionArchive>>,
      { context: SessionContext; writer: WriterActorRef | undefined }
    >(({ input }) => saveSessionArchive(input.context, input.writer)),
    undoArchive: fromPromise<
      Awaited<ReturnType<typeof saveSessionArchive>>,
      { context: SessionContext; writer: WriterActorRef | undefined }
    >(({ input }) => saveSessionArchive(input.context, input.writer, null)),
    removeCheckout: fromPromise<void, SessionContext>(({ input, signal }) =>
      removeSessionCheckout(input.input.database, input, {
        signal,
        writer: input.input.writer,
        terminals: input.archiveTerminals,
      }),
    ),
    cancelAcp: fromPromise<void, SessionContext>(({ input }) =>
      cancelAcp(input),
    ),
    configureAcp: fromPromise<SessionConfigOption[], SessionContext>(
      ({ input }) => sessionConfiguration.send(input),
    ),
    publishTurn: fromPromise<void, AcpOperationInput>(({ input }) =>
      publishTurn(input),
    ),
    commitPrompt: fromPromise<PromptRequest, AcpOperationInput>(
      ({ input, signal }) => commitPrompt(input, signal),
    ),
    promptAcp: fromPromise<PromptResponse, SessionContext>(({ input }) =>
      promptAcp(input),
    ),
    acpSubscription: fromCallback<
      AcpLifetimeEvent,
      AcpSessionLifetime,
      AcpLifetimeEvent
    >(({ input, sendBack }) => input.bind(sendBack)),
    openAcp: fromPromise<OpenedAcpSession, SessionContext>(({ input }) =>
      openAcp(input),
    ),
    moveAcp: fromPromise<OpenedAcpSession, SessionContext>(({ input }) =>
      moveAcp(input),
    ),
    restoreAcpConfiguration: fromPromise<ConfigurationStep, SessionContext>(
      ({ input, signal }) => sessionConfiguration.restore(input, signal),
    ),
    closeAcp: fromPromise<void, AcpOperationInput>(({ input }) =>
      closeAcp(input),
    ),
    createCheckout: fromPromise<SessionData, NewSessionInput>(
      ({ input, signal }): Promise<SessionData> =>
        createSessionCheckout(input, signal),
    ),
    discardSession: fromPromise<void, SessionDiscard>(
      ({ input, signal }): Promise<void> => discardSession(input, signal),
    ),
    loadSession: fromPromise<SessionData, LoadSessionInput>(
      ({ input }): Promise<SessionData> =>
        loadSession(input.session, input.writer),
    ),
    feed: feedMachine,
  },
  actions: {
    reserveQueueSteering: assign(({ context, event }) => {
      assertEvent(event, 'session.reserveQueueSteering');

      return reserveQueueSteering(context, event);
    }),
    finishQueueSteering: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, 'session.finishQueueSteering');

      enqueueTurnStep(enqueue, context, finishQueueSteering(context, event));
    }),
    changePromptQueue: enqueueActions(({ context, event, enqueue, self }) => {
      assertEvent(event, 'session.queue');
      enqueueTurnStep(
        enqueue,
        context,
        queueCommandStep(context, event, (disconnected) =>
          self.send(disconnected),
        ),
      );
    }),
    releaseDisconnectedQueueHold: assign(({ context, event }) => {
      assertEvent(event, 'session.queueEditDisconnected');

      return disconnectedQueueHold(context, event);
    }),
    stopQueueHolds: ({ context }): void => stopQueueHolds(context),
    selectQueuedPrompt: assign(({ context }) => selectQueuedPrompt(context)),
    removeQueuedPrompt: enqueueActions(({ context, enqueue }) =>
      enqueueTurnStep(enqueue, context, removeQueuedPrompt(context)),
    ),
    pausePromptQueue: enqueueActions(({ context, enqueue }, reason: string) => {
      const promptQueue = { ...context.promptQueue, pauseReason: reason };
      enqueue.assign({ promptQueue });
      enqueue.sendTo(writer, {
        type: writeFeedEvent,
        job: queueWrite(context.sessionId, promptQueue),
      });
    }),
    abandonQueuedDispatch: assign({
      dispatchingQueueId: null,
      pendingSubmission: null,
    }),

    rememberCreationReceipt: assign(({ event }) => {
      assertEvent(event, creationSettledEvent);

      return { creationReceipt: event.receipt };
    }),
    rememberShell: assign(({ context, event }) => {
      assertEvent(event, 'agent.shellChanged');

      return { shells: withShell(context.shells, event.shell) };
    }),
    endBackgroundGrace: ({ context }): void => {
      context.acpLifetime.turnStarted();
    },
    rememberBackgroundWork: assign(({ event }) => {
      assertEvent(event, 'agent.backgroundWorkChanged');

      return { backgroundWorking: event.working };
    }),
    cancelArchiveRequest: assign({ archiveRequested: false }),
    requestArchive: assign(({ event }) => {
      assertEvent(event, 'session.archive');

      return {
        archiveRequested: true,
        archiveTerminals: event.terminals,
        failure: null,
      };
    }),
    routeSubagentUpdate: assign(({ context, event, spawn, self }) => {
      assertEvent(event, acpUpdateEvent);

      return {
        subagents: routeSubagentUpdate(
          {
            parent: context,
            parentFeed: self.getSnapshot().children.feed,
            spawn: (input) => spawn('feed', subagentFeed(input)),
            storageFailing: () => self.send({ type: storageFailingEvent }),
          },
          context.subagents,
          event.notification,
        ),
      };
    }),
    declareSubagentRole: assign(({ context, event }) => {
      assertEvent(event, 'session.declareSubagentRole');

      return {
        subagents: declareSubagentRole(context.subagents, event.role),
      };
    }),
    rememberTodos: assign(({ event }): Pick<SessionContext, 'todos'> => {
      assertEvent(event, 'session.setTodos');

      return { todos: event.todos };
    }),
    // The Feed takes the list as the ACP `plan` update an Agent would send: one row, revised in place.
    forwardTodos: sendTo('feed', ({ context, event }) => {
      assertEvent(event, 'session.setTodos');

      return agentUpdate(context, todosUpdate(event.todos));
    }),
    flushSubagents: ({ context }) => flushSubagents(context.subagents),
    finishAcpRegistration: ({ context }): void =>
      context.acpLifetime.finishRegistration(),
    queueAcpConfig: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, setConfigEvent);
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.choose(context, event, 'now'),
      );
    }),
    holdAcpConfig: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, setConfigEvent);
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.choose(context, event, 'nextTurn'),
      );
    }),
    releaseHeldConfig: enqueueActions(({ context, enqueue }) =>
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.releaseHeld(context),
      ),
    ),
    takeAcpConfig: enqueueActions(({ context, enqueue }) =>
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.begin(context),
      ),
    ),
    reportAcpConfig: enqueueActions(({ context, event, enqueue }) =>
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.report(context, event),
      ),
    ),
    settleAcpConfig: enqueueActions(
      (
        { context, enqueue },
        outcome: Parameters<typeof sessionConfiguration.settle>[1],
      ) =>
        enqueueChangeAndWrites(
          enqueue,
          context,
          sessionConfiguration.settle(context, outcome),
        ),
    ),
    rejectPendingAcpConfig: enqueueActions(({ context, enqueue }) =>
      enqueueChangeAndWrites(
        enqueue,
        context,
        sessionConfiguration.abandon(context),
      ),
    ),
    rememberAcpUsage: assign(
      ({ context, event }): Pick<SessionContext, 'usage'> => {
        assertEvent(event, acpUpdateEvent);
        const update = event.notification.update;

        if (update.sessionUpdate !== 'usage_update')
          return { usage: context.usage };

        return {
          usage: acpContextUsage(update, context.acpLease?.initialization),
        };
      },
    ),
    applyAcpTitle: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, acpUpdateEvent);
      const title = titleFrom(event.notification.update);

      if (!title) return;
      enqueue.sendTo(writer, {
        type: writeFeedEvent,
        job: new SessionTitleJob({
          id: context.sessionId,
          title,
          titleSource: 'agent',
        }),
      });
    }),
    // At the end of a Turn, finished or failed, a Session with Agent access whose Agent never started `argo mcp` says so in its Feed, once.
    noticeMissingArgoTools: enqueueActions(({ context, enqueue }) => {
      const found = argoToolsOutcome(context);

      if (found === 'unsettled') return;
      enqueue.assign({ argoToolsChecked: true });

      if (found === 'missing')
        enqueue.sendTo(
          'feed',
          agentUpdate(context, missingArgoToolsNotice(keepsTodoList(context))),
        );
    }),
    // While the person has the checklist off, one the Agent reports through ACP goes no further (ADR-0053).
    forwardAcpUpdate: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, acpUpdateEvent);
      const { sessionId, update } = event.notification;

      if (isTodoListUpdate(update) && !keepsTodoList(context)) return;
      enqueue.sendTo('feed', {
        ...agentUpdate(context, update),
        acpSessionId: sessionId,
      });
    }),
    rememberAcpOutcome: assign(
      (
        _,
        outcome: EndTurnParameters,
      ): Pick<SessionContext, 'acpTurnOutcome'> => ({
        acpTurnOutcome: outcome,
      }),
    ),
    rememberSubmission: assign(
      ({
        event,
        context,
      }): Pick<SessionContext, 'pendingSubmission' | 'followUpSuggestion'> => {
        assertEvent(event, 'session.prompt');
        context.acpLifetime.followUpSuggestions().begin(event);

        return { pendingSubmission: event, followUpSuggestion: null };
      },
    ),
    acknowledgeLocalPromptCommit: assign(
      (
        { context },
        prompt: PromptRequest,
      ): Pick<SessionContext, 'acpPrompt' | 'pendingSubmission'> => {
        if (context.pendingSubmission)
          context.acpLifetime
            .followUpSuggestions()
            .begin(context.pendingSubmission);
        resolveSubmissionCommit(context.pendingSubmission);

        return {
          acpPrompt: prompt,
          pendingSubmission: null,
        };
      },
    ),
    rejectSubmission: assign(
      (
        { context },
        params: FailureParameters,
      ): Pick<SessionContext, 'pendingSubmission'> => {
        context.pendingSubmission?.committed?.reject(params.error);

        return { pendingSubmission: null };
      },
    ),
    rememberAcpLease: assign(({ context }, opened: OpenedAcpSession) =>
      leaseValues(context, opened),
    ),
    rememberRestoredConfiguration: assign(
      (_, restored: ConfigurationStep): Partial<SessionContext> =>
        restored.change,
    ),
    // The restored options are written once the Session and its Agent session are stored.
    storeRestoredConfiguration: enqueueActions(
      ({ context, enqueue }, restored: ConfigurationStep) => {
        enqueueWrites(enqueue, context, restored.writes);

        if (restored.notice) enqueue.sendTo('feed', restored.notice);
      },
    ),
    rememberPromptFailure: assign(({ context }, params: FailureParameters) => ({
      failure:
        context.turnEnding.kind === 'cancel'
          ? context.failure
          : String(params.error),
    })),
    // A new Turn supersedes the last one's failure; the stored Turn still records it.
    forgetPromptFailure: assign({ failure: null }),
    rememberSession: assign(
      (_, params: SessionDataParameters): SessionData => params.data,
    ),
    rememberFeedEnded: assign({ feedEnded: true }),
    storeAcpSession: sendTo(writer, ({ context }) => ({
      type: writeFeedEvent,
      job: new SessionRowUpdateJob({
        id: context.sessionId,
        set: {
          vendorSessionId: context.vendorSessionId,
          configValues: context.configValues,
        },
      }),
    })),
    rememberStorageFailure: assign({ storageFailedTurn: true }),
    rememberFailure: assign(
      (_, params: FailureParameters): Pick<SessionContext, 'failure'> => ({
        failure: String(params.error),
      }),
    ),
    rememberOpenFailure: assign(
      (
        _,
        params: FailureParameters,
      ): Pick<SessionContext, 'failure' | 'openError'> => ({
        failure: String(params.error),
        openError: sessionOpenError(params.error),
      }),
    ),
    recordPromptAuthentication: (
      { context },
      params: FailureParameters,
    ): void => {
      if (context.turnEnding.kind === 'cancel') return;

      recordAuthentication(context, params);
    },
    addDiscardFailure: assign(
      ({ context, event }): Pick<SessionContext, 'failure'> => ({
        failure: `${context.failure}\nThe Session was not discarded: ${String('error' in event ? event.error : event)}`,
      }),
    ),
    /*
     * The Agent must be ready before the Session row is written. A new Session is inserted once;
     * a move to another Agent process restores it again.
     */
    storeSession: enqueueActions(({ context, enqueue }): void => {
      if (context.input.kind !== 'new' || context.stored) return;

      const committed = Promise.withResolvers<CommitStatus>();

      enqueue.assign({
        stored: true,
        sessionInsertCommitted: committed.promise,
      });
      enqueue.sendTo(writer, {
        type: writeFeedEvent,
        job: toSessionInsert(context.input, context),
        committed: commitAcknowledgement(committed),
      });
    }),
    persistTurn: enqueueActions(
      (
        { context, enqueue },
        params: Pick<StartTurnParameters, 'turnId'>,
      ): void => {
        enqueueTurnStep(
          enqueue,
          context,
          startQueuedTurn(
            context,
            params.turnId,
            wantsFollowUpSuggestions(context),
          ),
        );
      },
    ),
    endTurn: enqueueActions(
      ({ context, enqueue, self }, ended: EndTurnParameters): void => {
        enqueueTurnStep(enqueue, context, endQueuedTurn(context, ended));
        context.acpLifetime
          .followUpSuggestions()
          .finish(context, ended, (event) => self.send(event));
      },
    ),
    queuePermission: assign(
      ({ context, event }): Pick<SessionContext, 'permissionQueue'> => {
        assertEvent(event, [acpPermissionEvent, nativePermissionEvent]);

        return {
          permissionQueue: [...context.permissionQueue, event.request],
        };
      },
    ),
    hookPermission: spawnChild('toolCallHooks', {
      id: ({ event }): string => {
        assertEvent(event, acpPermissionEvent);

        return toolCallHooksId(event.request.requestId);
      },
      input: ({ context, event, self }): InputFrom<typeof toolCallHooks> => {
        assertEvent(event, acpPermissionEvent);

        return {
          hooks: context.input.hooks,
          sessionId: context.sessionId,
          projectId: context.projectId,
          request: event.request,
          session: self,
        };
      },
    }),
    rememberHookedPermission: assign(
      ({ context, event }): Pick<SessionContext, 'hookedPermissions'> => {
        assertEvent(event, permissionHookedEvent);

        return {
          hookedPermissions: rememberHookedPermission(context, event),
        };
      },
    ),
    forgetPermissionHooks: stopChild(({ event }): string => {
      assertEvent(event, permissionHookedEvent);

      return toolCallHooksId(event.requestId);
    }),
    // A hooked answer settles the first request as a person's answer does, through the Feed.
    answerHookedPermission: enqueueActions(({ context, enqueue }): void => {
      const answer = hookedAnswer(context);

      if (answer) enqueue.raise({ type: answerPermissionEvent, ...answer });
    }),
    queueElicitation: assign(
      ({ context, event }): Pick<SessionContext, 'elicitationQueue'> => {
        assertEvent(event, acpElicitationEvent);

        return {
          elicitationQueue: [...context.elicitationQueue, event.request],
        };
      },
    ),
    refuseAcpRequest: ({ context, event }): void => {
      assertEvent(event, [acpPermissionEvent, acpElicitationEvent]);
      context.acpLifetime.cancelRequest(event.request.requestId);
    },
    // The Agent withdrew a request: its Tool call shows the cancellation.
    forgetAcpRequest: enqueueActions(({ context, event, enqueue }): void => {
      assertEvent(event, acpRequestWithdrawnEvent);
      const { cancelled, queues } = withdrawRequest(context, event.requestId);

      enqueue.sendTo('feed', cancelled);
      enqueue.assign(queues);
    }),
    rememberPermissionDenial: assign(
      ({ context, event }): Pick<SessionContext, 'permissionDenied'> => {
        assertEvent(event, answerPermissionEvent);

        return {
          permissionDenied:
            context.permissionDenied ||
            deniesPermission(context, event.optionId),
        };
      },
    ),
    publishPermissionOutcome: sendTo('feed', ({ context, event }) => {
      assertEvent(event, answerPermissionEvent);

      return permissionOutcome(context, event.optionId);
    }),
    answerAcpPermission: ({ context, event }): void => {
      assertEvent(event, answerPermissionEvent);
      context.acpLifetime.answerPermission(event.requestId, event.optionId);
    },
    // An Operation's call publishes its own outcome on its Tool call.
    answerOperationPermission: ({ context, event }): void => {
      assertEvent(event, answerPermissionEvent);
      context.nativePermissions.answer(event.requestId, event.optionId);
    },
    answerAcpElicitation: ({ context, event }): void => {
      assertEvent(event, answerElicitationEvent);
      context.acpLifetime.answerElicitation(
        event.requestId,
        event.action === 'accept'
          ? { action: 'accept', content: event.content ?? {} }
          : { action: event.action },
      );
    },
    removePermission: assign({
      permissionQueue: ({ context }): SessionContext['permissionQueue'] =>
        context.permissionQueue.slice(1),
    }),
    removeElicitation: assign({
      elicitationQueue: ({ context }): SessionContext['elicitationQueue'] =>
        context.elicitationQueue.slice(1),
    }),
    // A Prompt reached the Session while it waits on Elicitations: each is cancelled, so the Agent can act on the Prompt (#2507).
    cancelElicitations: enqueueActions(({ context, enqueue }) => {
      for (const { requestId } of context.elicitationQueue)
        context.acpLifetime.answerElicitation(requestId, { action: 'cancel' });
      enqueue.assign({ elicitationQueue: [] });
    }),
    rememberCancellation: assign({
      turnEnding: ({ context }): FeedTurnEnding => ({
        ...context.turnEnding,
        kind: 'cancel',
      }),
    }),
    publishCancellation: sendTo('feed', ({ context }) => ({
      type: 'feed.completeTurn',
      turnId: context.activeTurnId ?? '',
      ending: context.turnEnding,
      published: {
        resolve: (): void => {},
        reject: (cause: unknown): void =>
          console.error(
            cause instanceof Error
              ? cause.message
              : 'Could not settle cancelled Turn',
          ),
      },
    })),
    cancelSessionRequests: enqueueActions(({ context, enqueue }): void => {
      context.nativePermissions.cancelAll();
      context.acpLifetime.cancelRequests();
      enqueue.assign(cancelRequests(context));
    }),
    recordCrash: enqueueActions(
      ({ context, event, enqueue }, params: CrashNoticeParameters): void => {
        assertEvent(event, 'acp.failed');
        const step = sessionTurn.crash(context, event, crashDuringTurn(params));
        enqueueTurnStep(
          enqueue,
          context,
          withQueuePause(context, step, 'Agent connection failed'),
        );
      },
    ),
    discloseInterruption: enqueueActions(({ context, enqueue }): void => {
      const turnId = context.undisclosedInterruptedTurnId;

      if (!turnId) return;
      enqueue.sendTo('feed', {
        type: turnEndingEvent,
        turnId,
        ending: { kind: 'interruption' },
      });
      enqueue.assign({ undisclosedInterruptedTurnId: null });
    }),
    storeFailure: enqueueActions(
      ({ context, enqueue }, params: FailureParameters): void => {
        const failure = String(params.error);
        enqueue.assign({ failure });
        enqueue.sendTo(writer, {
          type: writeFeedEvent,
          job: new SessionRowUpdateJob({
            id: context.sessionId,
            set: { failure },
          }),
        });
      },
    ),
    countRejectedMessage: assign({
      rejectedMessages: ({ context }): number =>
        countRejection(context.rejectedMessages),
    }),
    messageRejectedNotice: sendTo('feed', ({ context, event }): FeedEvent => {
      assertEvent(event, rejectedMessageEvent);

      return {
        type: messageRejectedEvent,
        turnId: context.activeTurnId,
        reason: event.reason,
      };
    }),
    logMessageRejected: ({ context, event }): void => {
      assertEvent(event, rejectedMessageEvent);
      console.error(
        `session ${context.sessionId}: rejected an Agent message: ${event.reason}`,
      );
    },
    flushFeed: sendTo('feed', { type: 'feed.flush' }),
    restartAgentSession: enqueueActions(({ context, event, enqueue }): void => {
      assertEvent(event, 'session.restart');
      const { notice, ...step } = restartStep(context, event.restart);
      enqueueChangeAndWrites(enqueue, context, step);
      enqueue.sendTo('feed', notice);
    }),
  },
  guards: {
    isArchiving: ({ context }) => context.archiveRequested,
    canArchive: and([
      ({ context }): boolean => context.kept && context.activeTurnId === null,
      or([
        stateIn({ open: { acp: 'idle' } }),
        stateIn({ open: { acp: 'configuring' } }),
        stateIn({ open: { acp: { activeTurn: 'cancelling' } } }),
      ]),
    ]),
    isSubagentUpdate: ({ context, event }): boolean => {
      assertEvent(event, acpUpdateEvent);

      return ownsSubagentUpdate(context.subagents, event.notification);
    },
    isCommandsUpdate: ({ event }): boolean =>
      event.type === acpUpdateEvent &&
      event.notification.update.sessionUpdate === 'available_commands_update',
    isConfigUpdate: ({ event }): boolean =>
      event.type === acpUpdateEvent &&
      event.notification.update.sessionUpdate === 'config_option_update',
    isTitleUpdate: ({ event }): boolean =>
      event.type === acpUpdateEvent &&
      event.notification.update.sessionUpdate === 'session_info_update',
    isReplayedHistory: ({ context, event }): boolean =>
      event.type === acpUpdateEvent &&
      isReplayedHistory(
        context.vendorSessionId,
        event.notification.update.sessionUpdate,
      ),
    hasQueuedPrompt: ({ context }) => hasQueuedPrompt(context),
    hasQueuedSubmission: ({ context }) => context.dispatchingQueueId !== null,
    hasAcpConfig: ({ context }) => context.configQueue.length > 0,
    hasSubmission: ({ context }) => context.pendingSubmission !== null,
    hasHeldSubmission: ({ context }): boolean =>
      context.pendingSubmission !== null && context.heldConfig.length > 0,
    holdsAcpConfig: or([
      stateIn({ open: { acp: 'activeTurn' } }),
      stateIn({ open: { acp: 'publishing' } }),
      ({ context }): boolean => context.heldConfig.length > 0,
    ]),
    hasConfigurationCapacity: ({ context }): boolean =>
      sessionConfiguration.hasRoom(context),
    acceptsAcpConfig: and([
      'hasConfigurationCapacity',
      or([
        stateIn({ open: { acp: 'idle' } }),
        stateIn({ open: { acp: configuringState } }),
        stateIn({ open: { acp: 'activeTurn' } }),
        stateIn({ open: { acp: 'publishing' } }),
      ]),
    ]),
    isNew: ({ context }): boolean => context.input.kind === 'new',
    // A Session no prompt reached is discarded when it closes, so it has nothing to open again.
    isKept: ({ context }): boolean => context.kept,
    isUnstored: ({ context }): boolean => !context.stored,
    closesBy: ({ context }, step: ClosureStep): boolean =>
      nextClosureStep(context) === step,
    // Argo asks about an Operation the Agent called; the Agent asks about its own Tool call.
    asksForOperation: ({ context }): boolean =>
      context.permissionQueue[0]?.operation !== undefined,
    isPermissionHead: ({ context, event }): boolean =>
      event.type === answerPermissionEvent &&
      admitsPermissionAnswer(context.permissionQueue, event),
    hasPermission: ({ context }): boolean =>
      pendingInputRequest(context)?.kind === 'permission',
    hasElicitation: ({ context }): boolean =>
      pendingInputRequest(context)?.kind === 'elicitation',
    appendsUnscheduledPrompt: ({ event }): boolean =>
      event.type === 'session.queue' &&
      event.command.action === 'append' &&
      event.sender?.type !== 'schedule',
    isPendingElicitation: ({ context, event }): boolean =>
      event.type === answerElicitationEvent &&
      answeredRequest(context.elicitationQueue, event.requestId) !== undefined,
    agentAlreadyDrained: stateIn({ open: { acp: 'flushing' } }),
    lostConnectionWhilePublishing: stateIn({
      open: { acp: { publishing: 'disconnected' } },
    }),
    // An account change retired the Agent process: no Turn starts on it, the Session moves first.
    onRetiredConnection: ({ context }): boolean =>
      context.acpLease?.retired() === true,
    endsStaleProcess: ({ context }): boolean =>
      endsStaleProcess(context.acpTurnOutcome, context.acpLease),
  },
  delays: {
    checkoutLimit,
    checkoutRemovalDelay: ({ context }) =>
      context.input.archiveUndoMs ?? archiveUndoMs,
    feedFlushLimit: 5_000,
  },
});

const sessionEntryOutcome = {
  onDone: {
    target: 'open',
    actions: {
      type: 'rememberSession',
      params: ({
        event,
      }: {
        event: { output: SessionData };
      }): SessionDataParameters => ({
        data: event.output,
      }),
    },
  },
  onError: {
    target: 'closed',
    actions: {
      type: 'rememberOpenFailure',
      params: ({
        event,
      }: {
        event: { error: unknown };
      }): FailureParameters => ({
        error: event.error,
      }),
    },
  },
} as const;

const heldPrompt = {
  guard: ({ context }: { context: SessionContext }): boolean =>
    context.queueSteering === null,
  actions: ['rememberSubmission', 'releaseHeldConfig'],
} as const;

const acpOpeningFailure = {
  ...sessionEntryOutcome.onError,
  target: 'closing',
} as const;

const acpTurnOutcome = ({
  context,
}: {
  context: SessionContext;
}): EndTurnParameters => context.acpTurnOutcome ?? { stopReason: 'error' };

const toPromptTurn = ({
  context,
}: {
  context: SessionContext;
}): StartTurnParameters => {
  if (!context.pendingSubmission) throw new Error('No Session submission');

  return context.pendingSubmission;
};

const discardsSession = { type: 'closesBy', params: 'discard' } as const;

const cancelledTurn = {
  type: 'endTurn',
  params: { stopReason: 'cancelled' },
} as const;

const acpReleaseTransitions = [
  {
    guard: discardsSession,
    target: discardingSessionTarget,
    actions: cancelledTurn,
  },
  {
    guard: { type: 'closesBy', params: 'close' },
    target: closedSessionTarget,
    actions: cancelledTurn,
  },
  { target: 'flushing', actions: cancelledTurn },
] as const;

const archiveOperationOutcome = {
  onDone: { target: 'closed' },
  onError: {
    target: 'closed',
    actions: {
      type: 'rememberFailure',
      params: ({
        event,
      }: {
        event: { error: unknown };
      }): FailureParameters => ({ error: event.error }),
    },
  },
} as const;

export const sessionMachine = sessionSetup.createMachine({
  id: 'session',
  context: ({ input, self }): SessionContext =>
    initialSessionContext(input, (event) => self.send(event)),
  on: {
    'acp.suggestion': {
      actions: assign(({ context, event }) => {
        if (context.followUpSuggestion?.turnId !== event.suggestion.turnId)
          return {};

        return { followUpSuggestion: event.suggestion };
      }),
    },
    [creationSettledEvent]: {
      guard: ({ context }) => context.input.kind === 'new',
      actions: 'rememberCreationReceipt',
    },
    // Outside a Turn a hooked answer has nothing to settle; its Hooks still end.
    [permissionHookedEvent]: { actions: 'forgetPermissionHooks' },
    'agent.shellChanged': {
      actions: 'rememberShell',
    },
    'agent.backgroundWorkChanged': { actions: 'rememberBackgroundWork' },
    // A declared role waits for the next spawn, whatever the Session is doing.
    'session.declareSubagentRole': { actions: 'declareSubagentRole' },
  },
  output: ({ context }): Pick<SessionContext, 'failure' | 'openError'> => ({
    failure: context.failure,
    openError: context.openError,
  }),
  initial: 'entering',
  states: {
    entering: {
      always: [{ guard: 'isNew', target: 'creating' }, { target: 'loading' }],
    },
    creating: {
      tags: ['starting'],
      after: {
        checkoutLimit: {
          target: 'closed',
          actions: {
            type: 'rememberOpenFailure',
            params: {
              error: `Checkout creation exceeded checkoutLimit (${checkoutLimit} ms). Retry the Session.`,
            },
          },
        },
      },
      invoke: {
        id: 'createCheckout',
        src: 'createCheckout',
        // SAFETY: `creating` is entered only through the `isNew` guard, so the input's kind is 'new'.
        input: ({ context }): NewSessionInput =>
          context.input as NewSessionInput,
        ...sessionEntryOutcome,
      },
    },
    loading: {
      tags: ['starting'],
      invoke: {
        id: 'loadSession',
        src: 'loadSession',
        input: ({ context }): LoadSessionInput => ({
          session: context.input,
          writer: context.input.writer,
        }),
        ...sessionEntryOutcome,
      },
    },
    open: {
      exit: 'stopQueueHolds',
      on: {
        'session.queue': { actions: 'changePromptQueue' },
        'session.reserveQueueSteering': { actions: 'reserveQueueSteering' },
        'session.finishQueueSteering': { actions: 'finishQueueSteering' },
        'session.queueEditDisconnected': {
          actions: 'releaseDisconnectedQueueHold',
        },
      },
      invoke: {
        id: 'feed',
        src: 'feed',
        input: ({ context, self }): FeedInput =>
          sessionFeedInput(context, () =>
            self.send({ type: storageFailingEvent }),
          ),
        onDone: [
          { guard: 'agentAlreadyDrained', target: 'finishing' },
          {
            target: '.acp.closing',
            actions: 'rememberFeedEnded',
          },
        ],
        onError: [
          {
            guard: 'agentAlreadyDrained',
            target: 'finishing',
            actions: {
              type: 'rememberFailure',
              params: ({ event }): FailureParameters => ({
                error: event.error,
              }),
            },
          },
          {
            target: '.acp.closing',
            actions: [
              'rememberFeedEnded',
              {
                type: 'rememberFailure',
                params: ({ event }): FailureParameters => ({
                  error: event.error,
                }),
              },
            ],
          },
        ],
      },
      initial: 'acp',
      states: {
        acp: {
          invoke: {
            id: 'acpSubscription',
            src: 'acpSubscription',
            input: ({ context }): AcpSessionLifetime => context.acpLifetime,
          },
          initial: 'entering',
          on: {
            'session.archive': {
              guard: 'canArchive',
              target: '.archiving',
              actions: 'requestArchive',
            },
            'session.close': { target: '.closing' },
            'acp.failed': { target: '.closing', actions: 'recordCrash' },
            'session.setTodos': {
              actions: ['rememberTodos', 'forwardTodos'],
            },
            'acp.update': [
              { guard: 'isSubagentUpdate', actions: 'routeSubagentUpdate' },
              { guard: 'isConfigUpdate', actions: 'reportAcpConfig' },
              { guard: 'isCommandsUpdate', actions: 'reportAcpConfig' },
              {
                guard: ({ event }): boolean =>
                  event.notification.update.sessionUpdate === 'usage_update',
                actions: 'rememberAcpUsage',
              },
              {
                guard: 'isTitleUpdate',
                actions: 'applyAcpTitle',
              },
              { actions: 'forwardAcpUpdate' },
            ],
            [setConfigEvent]: [
              {
                guard: and(['acceptsAcpConfig', 'holdsAcpConfig']),
                actions: 'holdAcpConfig',
              },
              { guard: 'acceptsAcpConfig', actions: 'queueAcpConfig' },
            ],
            [acpPermissionEvent]: { actions: 'refuseAcpRequest' },
            [acpElicitationEvent]: { actions: 'refuseAcpRequest' },
            [acpRequestWithdrawnEvent]: { actions: 'forgetAcpRequest' },
            [rejectedMessageEvent]: {
              actions: [
                'countRejectedMessage',
                'messageRejectedNotice',
                'logMessageRejected',
              ],
            },
          },
          states: {
            entering: {
              always: [
                { guard: 'isArchiving', target: 'archiving' },
                { target: 'opening' },
              ],
            },
            archiving: {
              tags: ['ready'],
              on: {
                'session.close': {},
                'acp.failed': { actions: 'recordCrash' },
              },
              invoke: {
                id: 'saveArchive',
                src: 'saveArchive',
                input: ({ context }) => ({
                  context,
                  writer: context.input.writer,
                }),
                onDone: {
                  target: 'closing',
                  actions: assign({
                    archivePausedSchedules: ({ event }) => event.output,
                  }),
                },
                onError: {
                  target: 'closing',
                  actions: [
                    sendTo('feed', ({ context, event }): FeedEvent =>
                      archiveFailure(
                        `${context.sessionId}:archive-failed`,
                        event.error,
                      ),
                    ),
                    'cancelArchiveRequest',
                    {
                      type: 'rememberFailure',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                  ],
                },
              },
            },
            opening: {
              tags: ['starting'],
              invoke: {
                id: 'openAcp',
                src: 'openAcp',
                input: ({ context }): SessionContext => context,
                onDone: {
                  target: 'restoring',
                  actions: [
                    {
                      type: 'rememberAcpLease',
                      params: ({ event }): OpenedAcpSession => event.output,
                    },
                    'finishAcpRegistration',
                  ],
                },
                onError: acpOpeningFailure,
              },
              on: {
                'session.close': { target: 'closing' },
                'acp.update': { guard: 'isReplayedHistory' },
              },
            },
            restoring: {
              tags: ['starting'],
              invoke: {
                id: 'restoreAcpConfiguration',
                src: 'restoreAcpConfiguration',
                input: ({ context }) => context,
                onDone: {
                  target: 'idle',
                  actions: [
                    {
                      type: 'rememberRestoredConfiguration',
                      params: ({ event }): ConfigurationStep => event.output,
                    },
                    'storeSession',
                    'storeAcpSession',
                    {
                      type: 'storeRestoredConfiguration',
                      params: ({ event }): ConfigurationStep => event.output,
                    },
                    'discloseInterruption',
                  ],
                },
                onError: acpOpeningFailure,
              },
              on: {
                'session.close': { target: 'closing' },
                'acp.update': { guard: 'isConfigUpdate' },
              },
            },
            idle: {
              tags: ['ready'],
              always: [
                { guard: 'onRetiredConnection', target: 'moving' },
                { guard: 'hasAcpConfig', target: configuringState },
                { guard: 'hasHeldSubmission', actions: 'releaseHeldConfig' },
                { guard: 'hasQueuedSubmission', target: 'preparingQueue' },
                { guard: 'hasSubmission', target: 'committing' },
                { guard: 'hasQueuedPrompt', target: 'selectingQueue' },
              ],
              on: {
                'acp.failed': { target: 'closing', actions: 'recordCrash' },
                'session.close': { target: 'closing' },
                'session.restart': {
                  guard: 'isKept',
                  target: 'closing',
                  actions: 'restartAgentSession',
                },
                'session.prompt': heldPrompt,
                'acp.retired': {
                  guard: 'onRetiredConnection',
                  target: 'moving',
                },
              },
            },
            // Loads the Agent session on a new Agent process; a Prompt sent meanwhile waits for it.
            moving: {
              tags: ['starting'],
              invoke: {
                id: 'moveAcp',
                src: 'moveAcp',
                input: ({ context }): SessionContext => context,
                onDone: {
                  target: 'restoring',
                  actions: {
                    type: 'rememberAcpLease',
                    params: ({ event }): OpenedAcpSession => event.output,
                  },
                },
                onError: acpOpeningFailure,
              },
              on: {
                'session.close': { target: 'closing' },
                'session.prompt': heldPrompt,
                'acp.update': { guard: 'isReplayedHistory' },
              },
            },
            selectingQueue: {
              entry: 'selectQueuedPrompt',
              always: 'idle',
            },
            preparingQueue: {
              tags: ['ready', 'running'],
              invoke: {
                id: 'prepareQueuedPrompt',
                src: 'prepareQueuedPrompt',
                input: ({ context }): SessionContext => context,
                onDone: [
                  {
                    guard: ({ event }): boolean => event.output === null,
                    target: 'idle',
                    actions: 'removeQueuedPrompt',
                  },
                  {
                    target: 'committing',
                    actions: assign({
                      pendingSubmission: ({ event }) => event.output,
                    }),
                  },
                ],
                onError: {
                  target: 'idle',
                  actions: [
                    {
                      type: 'pausePromptQueue',
                      params: 'Prompt could not start',
                    },
                    'abandonQueuedDispatch',
                  ],
                },
              },
              on: {
                'session.cancel': {
                  target: 'idle',
                  actions: [
                    { type: 'pausePromptQueue', params: 'Turn stopped' },
                    'abandonQueuedDispatch',
                  ],
                },
                'session.close': {
                  target: 'closing',
                  actions: ['abandonQueuedDispatch'],
                },
              },
            },
            configuring: {
              tags: ['ready', 'settling'],
              entry: 'takeAcpConfig',
              invoke: {
                src: 'configureAcp',
                id: 'configureAcp',
                input: ({ context }) => context,
                onDone: {
                  target: 'idle',
                  actions: {
                    type: 'settleAcpConfig',
                    params: ({ event }) => ({ options: event.output }),
                  },
                },
                onError: {
                  target: 'idle',
                  actions: [
                    {
                      type: 'settleAcpConfig',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                    {
                      type: 'rejectSubmission',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                    {
                      type: 'pausePromptQueue',
                      params: 'Configuration could not be applied',
                    },
                    'abandonQueuedDispatch',
                  ],
                },
              },
            },
            committing: {
              tags: ['ready', 'running'],
              entry: [
                'forgetPromptFailure',
                'endBackgroundGrace',
                { type: 'persistTurn', params: toPromptTurn },
              ],
              invoke: {
                id: 'commitPrompt',
                src: 'commitPrompt',
                input: ({ context, self }): AcpOperationInput => ({
                  context,
                  findFeed: () => self.getSnapshot().children.feed,
                }),
                onDone: {
                  target: 'activeTurn',
                  actions: {
                    type: 'acknowledgeLocalPromptCommit',
                    params: ({ event }): PromptRequest => event.output,
                  },
                },
                onError: {
                  target: 'idle',
                  actions: [
                    {
                      type: 'rejectSubmission',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                    { type: 'endTurn', params: { stopReason: 'error' } },
                  ],
                },
              },
              on: {
                'acp.failed': {
                  target: 'closing',
                  actions: [
                    'recordCrash',
                    {
                      type: 'rejectSubmission',
                      params: ({ event }): FailureParameters => ({
                        error: new Error(connectionLostBeforePrompt, {
                          cause: event.error,
                        }),
                      }),
                    },
                    { type: 'endTurn', params: { stopReason: 'error' } },
                  ],
                },
                'session.close': {
                  target: 'closing',
                  actions: {
                    type: 'rejectSubmission',
                    params: {
                      error: new Error('Session closed before prompt commit'),
                    },
                  },
                },
              },
            },
            activeTurn: {
              tags: ['ready', 'turn'],
              invoke: {
                id: 'promptAcp',
                src: 'promptAcp',
                input: ({ context }) => context,
                onDone: {
                  target: 'publishing',
                  actions: [
                    {
                      type: 'rememberAcpOutcome',
                      params: ({ context, event }): EndTurnParameters =>
                        acpOutcome(context, event.output),
                    },
                    'noticeMissingArgoTools',
                  ],
                },
                onError: {
                  target: 'publishing',
                  actions: [
                    'noticeMissingArgoTools',
                    {
                      type: 'rememberPromptFailure',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                    {
                      type: 'recordPromptAuthentication',
                      params: ({ event }): FailureParameters => ({
                        error: event.error,
                      }),
                    },
                    {
                      type: 'rememberAcpOutcome',
                      params: ({ context, event }): EndTurnParameters =>
                        promptFailureOutcome(
                          context.turnEnding.kind === 'cancel',
                          event.error,
                        ),
                    },
                  ],
                },
              },
              exit: 'cancelSessionRequests',
              on: {
                'acp.failed': {
                  target: 'interrupting',
                  actions: [
                    { type: 'recordCrash', params: { duringTurn: true } },
                  ],
                },
                'session.cancel': {
                  target: cancellingTarget,
                  actions: [
                    ...cancellingTurn,
                    { type: 'endTurn', params: { stopReason: 'cancelled' } },
                  ],
                },
                [nativePermissionEvent]: {
                  guard: ({ context, event }) =>
                    event.turnId === context.activeTurnId,
                  target: '.awaitingPermission',
                  actions: 'queuePermission',
                },
                [acpPermissionEvent]: {
                  target: '.awaitingPermission',
                  actions: ['queuePermission', 'hookPermission'],
                },
                [permissionHookedEvent]: {
                  actions: [
                    'forgetPermissionHooks',
                    'rememberHookedPermission',
                    'answerHookedPermission',
                  ],
                },
                [acpElicitationEvent]: {
                  target: '.awaitingElicitation',
                  actions: 'queueElicitation',
                },
                [acpRequestWithdrawnEvent]: {
                  target: '.working',
                  actions: 'forgetAcpRequest',
                },
                [answerPermissionEvent]: [
                  {
                    guard: and(['isPermissionHead', 'asksForOperation']),
                    target: '.working',
                    actions: ['answerOperationPermission', 'removePermission'],
                  },
                  {
                    guard: 'isPermissionHead',
                    target: '.working',
                    actions: [
                      'rememberPermissionDenial',
                      'publishPermissionOutcome',
                      'answerAcpPermission',
                      'removePermission',
                    ],
                  },
                ],
                [answerElicitationEvent]: {
                  guard: 'isPendingElicitation',
                  target: '.working',
                  actions: ['answerAcpElicitation', 'removeElicitation'],
                },
                [storageFailingEvent]: {
                  target: cancellingTarget,
                  actions: [
                    'rememberStorageFailure',
                    ...cancellingTurn,
                    { type: 'endTurn', params: { stopReason: 'error' } },
                  ],
                },
                // Stopped by the Server, not the user: the Agent's cancelled answer and `failed` Tool calls that follow are dropped.
                [serverStoppingEvent]: {
                  target: cancellingTarget,
                  actions: [
                    ...cancellingTurn,
                    {
                      type: 'endTurn',
                      params: { stopReason: 'error', error: restartTurnError },
                    },
                  ],
                },
              },
              initial: 'working',
              states: {
                working: {
                  tags: ['running'],
                  always: [
                    { guard: 'hasPermission', target: 'awaitingPermission' },
                    { guard: 'hasElicitation', target: 'awaitingElicitation' },
                  ],
                },
                awaitingPermission: {
                  tags: ['running', 'requiresAction'],
                  entry: 'answerHookedPermission',
                },
                // A Prompt settles waiting Elicitations, while a Session follow-up waits in the queue.
                awaitingElicitation: {
                  tags: ['running', 'requiresAction'],
                  on: {
                    'session.queue': {
                      guard: 'appendsUnscheduledPrompt',
                      target: 'working',
                      actions: ['changePromptQueue', 'cancelElicitations'],
                    },
                  },
                },
                cancelling: {
                  tags: ['settling'],
                  on: {
                    // The parent Turn ended; Subagents still own their active Turns.
                    'acp.update': [
                      {
                        guard: 'isSubagentUpdate',
                        actions: 'routeSubagentUpdate',
                      },
                      { guard: 'isConfigUpdate', actions: 'reportAcpConfig' },
                      { guard: 'isCommandsUpdate', actions: 'reportAcpConfig' },
                      {
                        guard: 'isTitleUpdate',
                        actions: 'applyAcpTitle',
                      },
                      {},
                    ],
                    'session.cancel': {},
                    [serverStoppingEvent]: {},
                    [storageFailingEvent]: {
                      actions: 'rememberStorageFailure',
                    },
                    [nativePermissionEvent]: {},
                    [acpPermissionEvent]: { actions: 'refuseAcpRequest' },
                    [acpElicitationEvent]: { actions: 'refuseAcpRequest' },
                    [acpRequestWithdrawnEvent]: { actions: 'forgetAcpRequest' },
                  },
                  initial: 'sending',
                  states: {
                    sending: {
                      invoke: {
                        src: 'cancelAcp',
                        id: 'cancelAcp',
                        input: ({ context }) => context,
                        onDone: { target: 'waiting' },
                        onError: {
                          target: 'waiting',
                          actions: {
                            type: 'rememberFailure',
                            params: ({ event }): FailureParameters => ({
                              error: event.error,
                            }),
                          },
                        },
                      },
                    },
                    waiting: {},
                  },
                },
              },
            },
            publishing: {
              tags: ['ready', 'running'],
              initial: 'connected',
              states: {
                connected: {
                  on: {
                    'acp.failed': {
                      target: 'disconnected',
                      actions: 'recordCrash',
                    },
                  },
                },
                disconnected: { on: { 'acp.failed': {} } },
              },
              invoke: {
                id: 'publishTurn',
                src: 'publishTurn',
                input: ({ context, self }): AcpOperationInput => ({
                  context,
                  findFeed: () => self.getSnapshot().children.feed,
                }),
                onDone: [
                  {
                    guard: or([
                      'lostConnectionWhilePublishing',
                      'endsStaleProcess',
                    ]),
                    target: 'closing',
                    actions: { type: 'endTurn', params: acpTurnOutcome },
                  },
                  {
                    target: 'idle',
                    actions: { type: 'endTurn', params: acpTurnOutcome },
                  },
                ],
                onError: {
                  target: 'closing',
                  actions: {
                    type: 'rememberFailure',
                    params: ({ event }): FailureParameters => ({
                      error: event.error,
                    }),
                  },
                },
              },
            },
            interrupting: {
              tags: ['ready'],
              on: {
                'acp.failed': {},
                'session.close': {
                  target: 'closing',
                  actions: {
                    type: 'endTurn',
                    params: sessionTurn.connectionLost,
                  },
                },
              },
              invoke: {
                id: 'publishInterruptedTurn',
                src: 'publishTurn',
                input: ({ context, self }): AcpOperationInput => ({
                  context,
                  findFeed: () => self.getSnapshot().children.feed,
                }),
                onDone: {
                  target: 'closing',
                  actions: {
                    type: 'endTurn',
                    params: sessionTurn.connectionLost,
                  },
                },
                onError: {
                  target: 'closing',
                  actions: {
                    type: 'endTurn',
                    params: sessionTurn.connectionLost,
                  },
                },
              },
            },
            closing: {
              tags: ['closing'],
              entry: [
                'rejectPendingAcpConfig',
                {
                  type: 'rejectSubmission',
                  params: {
                    error: new Error(
                      'The prompt could not be saved; no Agent work was started',
                    ),
                  },
                },
              ],
              on: {
                'session.close': {},
                'acp.update': { guard: 'isConfigUpdate' },
              },
              invoke: {
                id: 'closeAcp',
                src: 'closeAcp',
                input: ({ context, self }): AcpOperationInput => ({
                  context,
                  findFeed: () => self.getSnapshot().children.feed,
                }),
                onDone: acpReleaseTransitions,
                onError: acpReleaseTransitions,
              },
            },
            flushing: {
              tags: ['closing'],
              on: {
                'session.close': {},
              },
              entry: ['flushSubagents', 'flushFeed'],
              after: {
                feedFlushLimit: {
                  target: closedSessionTarget,
                  actions: {
                    type: 'rememberFailure',
                    params: {
                      error: 'The Feed did not flush before the Session closed',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    // A Session no prompt reached leaves no row or worktree behind.
    discarding: {
      invoke: {
        id: 'discardSession',
        src: 'discardSession',
        input: ({ context }): SessionDiscard => ({
          input: context.input,
          data: context,
          stored: context.stored,
          writer: context.input.writer,
        }),
        onDone: { target: 'closed' },
        onError: { target: 'closed', actions: 'addDiscardFailure' },
      },
    },
    finishing: {
      always: [
        { guard: 'isArchiving', target: 'archived' },
        { target: 'closed' },
      ],
    },
    archived: {
      tags: ['archived'],
      after: { checkoutRemovalDelay: { target: 'removingCheckout' } },
      on: {
        'session.unarchive': { target: 'undoingArchive' },
        'session.close': {},
        'session.shutdown': { target: 'closed' },
      },
    },
    undoingArchive: {
      invoke: {
        id: 'undoArchive',
        src: 'undoArchive',
        input: ({ context }) => ({
          context,
          writer: context.input.writer,
        }),
        ...archiveOperationOutcome,
      },
    },
    removingCheckout: {
      invoke: {
        id: 'removeCheckout',
        src: 'removeCheckout',
        input: ({ context }) => context,
        ...archiveOperationOutcome,
      },
    },
    closed: { type: 'final' },
  },
});

export type SessionActorRef = ActorRefFrom<typeof sessionMachine>;

function wantsFollowUpSuggestions(context: SessionContext): boolean {
  return context.pendingSubmission?.followUpSuggestions === true;
}

function resolveSubmissionCommit(
  submission: SessionContext['pendingSubmission'],
): void {
  submission?.committed?.resolve();
}
