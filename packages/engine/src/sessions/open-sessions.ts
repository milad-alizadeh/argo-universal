import { TRPCError } from '@trpc/server';
import type { Observer, Subscription } from 'xstate';
import type { AcpResources } from '../agents';
import { writeDatabaseJobAndWaitForCommit, type WriterJob } from '../storage';
import {
  openSessionActor,
  type OpenSessionsActorRef,
  type OpenSessionsCommand,
} from './open-sessions-machine';
import {
  requireWritableSession,
  type ReadySessionCommandType,
  waitForReadySession,
} from './session-command';
import type { SessionContext } from './session-context';
import type { SessionActorRef } from './session-machine';
import { createQueuedSessionReader } from './session-record';
import type { SessionSources } from './session-sources';
import type { TurnHappening } from './turn-happenings';

type SessionOpening = Exclude<
  OpenSessionsCommand,
  { type: 'sessions.stopAll' | 'sessions.stopTurns' }
>;

type QueuedSession = ReturnType<ReturnType<typeof createQueuedSessionReader>>;

type OpenSessionsSources = Pick<
  SessionSources,
  | 'sessions'
  | 'readSession'
  | 'database'
  | 'findWriter'
  | 'sessionCommandSignal'
>;

/*
 * The Engine's open Sessions as a thin Session handler reaches them (ADR-0016 §10): it admits a command,
 * finds or opens the Session's actor, and reads and writes the Session's row through the Writer. Readiness
 * is asked of the Session statechart's tags, never of its state names.
 */
export class OpenSessions {
  private readonly actor: OpenSessionsActorRef;
  private readonly stopping: AbortSignal | undefined;
  private readonly readSession: SessionSources['readSession'];
  private readonly findWriter: SessionSources['findWriter'];
  private readonly readQueued: (sessionId: string) => QueuedSession;
  public constructor(sources: OpenSessionsSources) {
    this.actor = sources.sessions;
    this.stopping = sources.sessionCommandSignal;
    this.readSession = sources.readSession;
    this.findWriter = sources.findWriter;
    this.readQueued = createQueuedSessionReader(sources);
  }
  // A Session command is accepted while the Engine and its caller wait for it and the open Sessions admit it.
  public admit(signal?: AbortSignal): void {
    if (anyAborted(this.stopping, signal))
      throw conflict('The Engine is stopping');

    if (!admitting(this.actor)) throw this.refusal('commands');
  }
  // The Session's actor once it may take the command; a Session that is not open opens from storage first.
  public async ready(
    sessionId: string,
    commandType: ReadySessionCommandType = 'session.prompt',
    signal?: AbortSignal,
  ): Promise<SessionActorRef> {
    this.admit(signal);

    return waitForReadySession(
      this.session(sessionId) ?? this.openStored(sessionId),
      commandType,
    );
  }
  // The Session's actor while it runs; a stopped one waits in the open Sessions only until they drop it.
  public session(sessionId: string): SessionActorRef | undefined {
    const actor = openSessionActor(this.actor.getSnapshot().context, sessionId);

    return actor?.getSnapshot().status === 'active' ? actor : undefined;
  }
  // Whether the Session has a Turn running; a Session that is not open runs none.
  public isRunning(sessionId: string): boolean {
    return this.session(sessionId)?.getSnapshot().hasTag('running') ?? false;
  }
  public runningSessionIds(): string[] {
    return Object.keys(this.actor.getSnapshot().context.sessions).filter((id) =>
      this.isRunning(id),
    );
  }
  // Hears what an open Session reports of its Turns until the returned function is called; a closed Session reports none.
  public watchTurns(
    sessionId: string,
    listener: (happening: TurnHappening) => void,
  ): () => void {
    const subscription = this.session(sessionId)?.on('*', listener);

    return (): void => subscription?.unsubscribe();
  }
  public context(sessionId: string): SessionContext | undefined {
    return this.session(sessionId)?.getSnapshot().context;
  }
  // Whether the Session's latest launch failed (either still closing or already closed).
  public isLaunchFailed(sessionId: string): boolean {
    const live = this.session(sessionId);

    if (live) return live.getSnapshot().context.openError !== null;

    return Object.hasOwn(
      this.actor.getSnapshot().context.failedOpens,
      sessionId,
    );
  }
  public live(sessionId: string): SessionActorRef {
    return (
      this.session(sessionId) ?? fail('NOT_FOUND', `No Session ${sessionId}`)
    );
  }
  // Sends an opening the open Sessions machine accepts now, and returns the Session actor it opened.
  public open(command: SessionOpening): SessionActorRef {
    if (!this.actor.getSnapshot().can(command))
      throw this.refusal(command.type);
    this.actor.send(command);

    return (
      this.session(command.sessionId) ??
      fail('INTERNAL_SERVER_ERROR', `Session ${command.sessionId} did not open`)
    );
  }
  // The ids of the Sessions open now.
  public ids(): string[] {
    return Object.keys(this.actor.getSnapshot().context.sessions);
  }
  public subscribe(observer: Observer<unknown>): Subscription {
    return this.actor.subscribe(observer);
  }
  public get acpResources(): AcpResources {
    return this.actor.getSnapshot().context.acpResources;
  }
  // Where the Engine keeps its own files, such as each Agent's account directories.
  public get runtimeDirectory(): string {
    return this.actor.getSnapshot().context.runtimeDirectory;
  }
  // The Session's row as the Writer will leave it: its queued jobs replayed over the stored row.
  public queued(sessionId: string): QueuedSession {
    return this.readQueued(sessionId);
  }
  public async write(job: WriterJob): Promise<void> {
    const writer =
      this.findWriter() ??
      fail('INTERNAL_SERVER_ERROR', 'Database Writer is not available');

    await writeDatabaseJobAndWaitForCommit(writer, job);
  }
  private openStored(sessionId: string): SessionActorRef {
    const { agent } = requireWritableSession(this.readSession(sessionId));

    return this.open({ type: 'sessions.open', sessionId, agent });
  }
  private refusal(commandType: string): TRPCError {
    return conflict(
      `The open Sessions machine cannot accept ${commandType} in ${JSON.stringify(this.actor.getSnapshot().value)}`,
    );
  }
}

const anyAborted = (...signals: (AbortSignal | undefined)[]): boolean =>
  signals.some((signal) => signal?.aborted === true);

const admitting = (actor: OpenSessionsActorRef): boolean => {
  const snapshot = actor.getSnapshot();

  return snapshot.status === 'active' && snapshot.hasTag('admitting');
};

const conflict = (message: string): TRPCError =>
  new TRPCError({ code: 'CONFLICT', message });

const fail = (code: TRPCError['code'], message: string): never => {
  throw new TRPCError({ code, message });
};
