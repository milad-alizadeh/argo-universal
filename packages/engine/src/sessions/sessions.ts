import type {
  AutoCompactSetting,
  SentPromptSender,
  SessionListCompactOutput,
  SessionListInput,
  SessionListOutput,
  SessionListView,
  SessionPromptInput,
  SessionStartParams,
} from '@repo/contracts';
import type { RemoteOutcome } from '@repo/contracts/operations/paired-servers';
import type {
  PluginPromptAnswer,
  PluginWithdrawAnswer,
} from '@repo/contracts/plugins/argo-calls';
import { TRPCError } from '@trpc/server';
import { readAutoCompact } from '../auto-compact';
import type { CommandRun } from '../feed';
import { readProjectCheckoutChoice } from '../projects';
import {
  archiveSessionFromPlugin,
  type PluginArchive,
} from './archive/plugin-archive';
import { SessionArchives } from './archive/session-archives';
import { AutoCompactWatch, compactCommand } from './auto-compact-watch';
import { ConversationSessionWork } from './conversation-session-work';
import { startSessionCreation } from './creation/session-creation';
import { createSessionList, type SessionList } from './list/session-list';
import { OpenSessions } from './open-sessions';
import {
  beginOperationCall,
  type CalledOperation,
  type SessionOperationCall,
} from './operation-call';
import {
  acceptRemoteOutcomes,
  acknowledgeRemoteOutcomes,
  recordForwardedFollowThrough,
  remoteOutcomeOffers,
} from './orchestration/remote-follow-through';
import { DelegatedResults } from './orchestration/results';
import { ProjectSchedules } from './project-schedules';
import type { NativeStart, NativeStartRequest } from './prompt-sender';
import { submitAppPrompt } from './queue-commands';
import { requireNoTurn } from './restart/restart-session';
import { createSessionRouter } from './router';
import { Schedules } from './schedules';
import { requireTaken, sendPrompt, withdrawPrompt } from './sent-prompt';
import { requireWritableSession } from './session-command';
import { writeSessionCommandRow } from './session-command-row';
import {
  createSessionDirectory,
  type SessionDirectory,
} from './session-directory';
import {
  sessionOperationImplementations,
  type SessionOperationImplementations,
} from './session-operations';
import { admitSessionPrompt, type PromptLanding } from './session-prompt';
import type { SessionHandlerSources, SessionSources } from './session-sources';
import { createSessionWorkSource, type SessionWorkSource } from './work-source';

/*
 * The one interface Operations and the Engine's router reach Sessions through. Each Session Operation and
 * procedure resolves its Session, admits the command and sends one event (ADR-0016 §10); what Sessions run
 * with stays behind this interface.
 */
export class Sessions {
  // Every Schedule, made as a task in Scheduled or inside a Session, fires through this one runner (ADR-0067).
  private readonly schedules: Schedules;
  public readonly projectSchedules: ProjectSchedules;
  public readonly archives: SessionArchives;
  // The Session Operations that answer with their result, keyed by Operation id.
  public readonly implementations: SessionOperationImplementations;
  // The Sessions a Session caller's scope can see.
  public readonly directory: SessionDirectory;
  // The native Session work an Operation waits for.
  public readonly work: SessionWorkSource;
  // What a Conversation reaches its Session's work through.
  public readonly conversation: ConversationSessionWork;
  // The Session procedures that are not Operations.
  public readonly router: ReturnType<typeof createSessionRouter>;
  private readonly list: SessionList;
  private readonly sources: SessionHandlerSources;
  public constructor(sources: SessionSources) {
    this.list = createSessionList(sources);

    this.sources = handlerSources(sources);
    this.schedules = new Schedules(this.sources, sources.sessionCommandSignal);
    this.projectSchedules = new ProjectSchedules(
      this.sources,
      this.schedules,
      sources.sessionCommandSignal,
    );
    this.implementations = sessionOperationImplementations(
      this.sources,
      this.list,
      this.schedules,
    );
    this.directory = createSessionDirectory(this.sources);
    this.work = createSessionWorkSource(this.sources);
    this.router = createSessionRouter({
      sources: this.sources,
      list: this.list,
      schedules: this.schedules,
    });
    this.archives = new SessionArchives(this.sources);
    this.conversation = new ConversationSessionWork(
      this.sources,
      this.implementations,
    );
  }
  // The Feed row of a command a person pressed Play on in an Agent's message.
  public writeCommandRow = (sessionId: string, run: CommandRun): void => {
    writeSessionCommandRow(this.sources, sessionId, run);
  };

  public get counts(): SessionList['counts'] {
    return this.list.counts;
  }

  // Operations (Agents, CLI, forwarded calls) page by most recent activity, compact by default.
  public listForOperation({
    view,
    ...input
  }: SessionListInput & {
    view?: SessionListView;
  }): Promise<SessionListCompactOutput | SessionListOutput> {
    return view === 'full'
      ? this.list.list(input, { order: 'activity' })
      : this.list.listCompact(input);
  }

  // A calling Session's running Turn, which a forwarded Follow-through reports to (ADR-0071).
  public runningTurn(sessionId: string): string | undefined {
    return this.sources.open.context(sessionId)?.activeTurnId ?? undefined;
  }
  // Destination: the outcomes a Paired Device's App carries home, offered until it acknowledges them (ADR-0071).
  public remoteOutcomes(
    deviceId: string,
    signal: AbortSignal,
  ): AsyncGenerator<RemoteOutcome[]> {
    return remoteOutcomeOffers(this.sources, deviceId, signal);
  }
  public acknowledgeRemoteOutcomes(
    deviceId: string,
    ids: readonly string[],
  ): Promise<void> {
    return this.sources.open.write(acknowledgeRemoteOutcomes(deviceId, ids));
  }
  public recordForwardedFollowThrough(
    server: string,
    starterTurnId: string,
  ): Promise<void> {
    return this.sources.open.write(
      recordForwardedFollowThrough(server, starterTurnId),
    );
  }
  // Originating Server: a paired Server's outcomes, stored once each and queued in their starters.
  public acceptRemoteOutcomes(
    server: string,
    outcomes: readonly RemoteOutcome[],
  ): Promise<void> {
    return this.sources.open.write(
      acceptRemoteOutcomes(server, outcomes, Date.now()),
    );
  }
  // The Engine's background work over every Session: delegated results and Auto-compact.
  public startWatchers(
    signal: AbortSignal,
    log: (message: string) => void,
  ): void {
    this.startDelegatedResults(signal, log);
    this.startAutoCompact(signal, log);
  }

  private startDelegatedResults(
    signal: AbortSignal,
    log: (message: string) => void,
  ): void {
    new DelegatedResults(this.sources, signal, log).start();
  }
  // Compacts a Session whose context reached the Auto-compact count when its Turn ends (ADR-0081).
  private startAutoCompact(
    signal: AbortSignal,
    log: (message: string) => void,
  ): void {
    const watch = new AutoCompactWatch(
      {
        open: this.sources.open,
        setting: (): AutoCompactSetting =>
          readAutoCompact(this.sources.database),
        compact: async (sessionId): Promise<void> => {
          await submitAppPrompt(this.sources, {
            sessionId,
            prompt: [{ type: 'text', text: compactCommand }],
          });
        },
      },
      log,
    );

    watch.start(signal);
  }
  // Gives each Project Schedule stored before ADR-0067 its one Session.
  public startScheduleMigration(log: (message: string) => void): void {
    void this.projectSchedules.migrate(log);
  }
  // Opens a Session from storage, or waits for its open, without a Turn.
  public async open(sessionId: string): Promise<void> {
    await this.sources.open.ready(sessionId, 'session.open');
    this.sources.autoStartRuns?.(sessionId);
  }
  // Starts a new Session, in the Project's Checkout choice unless it names one; the request's signal also stops its admission.
  public async create(
    input: SessionStartParams,
    request: NativeStartRequest,
  ): ReturnType<typeof startSessionCreation> {
    const { followThrough, checkout, ...creation } = input;

    const sender = followThrough
      ? this.delegatedSender(request.sender, input.prompt.length > 0)
      : request.sender;

    return startSessionCreation(
      this.sources,
      {
        ...creation,
        checkout:
          checkout ??
          (await readProjectCheckoutChoice(
            this.sources.database,
            creation.projectId,
          )),
      },
      { ...request, sender },
    );
  }
  // Follow-through on a Prompt reaches only a Session its sender started, here or from a paired Server.
  private startedBy(
    sessionId: string,
    from: NativeStartRequest['sender'],
  ): boolean {
    const target = this.sources.readSession(sessionId);

    if (from.type === 'remote-agent')
      return (
        !!from.followThrough &&
        target.remoteStarterSessionId === from.followThrough.starterSessionId
      );

    return (
      from.type === 'session' && target.startedBySessionId === from.sessionId
    );
  }
  private delegatedSender(
    sender: NativeStartRequest['sender'],
    allowed: boolean,
  ): NativeStartRequest['sender'] {
    // The paired Server's Engine read its starter's running Turn and forwarded it (ADR-0071).
    if (sender.type === 'remote-agent' && sender.followThrough && allowed)
      return sender;

    const starterTurnId =
      sender.type === 'session' ? this.runningTurn(sender.sessionId) : null;

    if (sender.type !== 'session' || !allowed || !starterTurnId)
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message:
          'Follow-through requires a running Session caller delegating a Prompt to its own Started Session.',
      });

    return {
      type: 'session',
      sessionId: sender.sessionId,
      title: sender.title,
      followThrough: starterTurnId,
    };
  }
  /*
   * The user's Prompt starts a Turn; another Session's is a Sent Prompt, steered into a running Turn or queued behind
   * it (ADR-0054), under an id allocated first so its caller can follow the Turn it lands in. The request's signal
   * also stops its admission.
   */
  public prompt(
    input: SessionPromptInput,
    { sender: from, signal }: NativeStartRequest,
  ): NativeStart<PromptLanding> {
    const sender = input.followThrough
      ? this.delegatedSender(from, this.startedBy(input.sessionId, from))
      : from;

    const id = this.sources.createId();

    const accepted =
      sender.type === 'user'
        ? admitSessionPrompt(this.sources, input, { id, sender, signal })
        : sendPrompt(this.sources, input, { id, sender, signal });

    return { sessionId: input.sessionId, turnId: id, accepted };
  }
  // A Plugin's Prompt: starts a Turn on an idle Session, else joins the end of its queue (ADR-0055).
  public async promptFromPlugin(
    input: Pick<SessionPromptInput, 'sessionId' | 'prompt'>,
    sender: SentPromptSender,
  ): Promise<PluginPromptAnswer> {
    const sent = requireTaken(
      await sendPrompt(this.sources, input, { sender }),
    );

    return sent.status === 'queued'
      ? { status: 'queued', queuedId: sent.queuedId }
      : { status: 'started' };
  }
  // Takes back a Queued Prompt the Plugin sent; one that started, is gone or is held for editing stays (ADR-0055).
  public async withdrawFromPlugin(
    sessionId: string,
    queuedId: string,
    pluginId: string,
  ): Promise<PluginWithdrawAnswer> {
    const withdrawal = { sessionId, queuedId, pluginId };

    return { withdrawn: await withdrawPrompt(this.sources, withdrawal) };
  }
  // A Plugin's archive: the App's, refused while the Checkout has uncommitted files (ADR-0055).
  public archiveFromPlugin(
    request: PluginArchive,
  ): ReturnType<typeof archiveSessionFromPlugin> {
    return archiveSessionFromPlugin(this.sources, request);
  }
  public requireClearTarget(sessionId: string): void {
    requireWritableSession(this.sources.readSession(sessionId));
    const live = this.sources.open.session(sessionId);

    if (live) requireNoTurn(live);
  }
  // Begins the Tool call of an Operation that a Session calls.
  public call(
    sessionId: string,
    operation: CalledOperation,
  ): SessionOperationCall {
    return beginOperationCall(this.sources, sessionId, operation);
  }
}

// Handlers reach the open Sessions' actor and command signal only through `OpenSessions`.
const handlerSources = (sources: SessionSources): SessionHandlerSources => ({
  ...sources,
  open: new OpenSessions(sources),
});
