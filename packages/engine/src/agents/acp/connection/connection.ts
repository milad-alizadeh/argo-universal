import type {
  AnyMessage,
  AnyRequest,
  ClientConnection,
  ClientRequestHandlersByMethod,
  InitializeResponse,
  JsonRpcId,
  McpCapabilities,
  SessionNotification,
  Stream,
} from '@agentclientprotocol/sdk/unstable';
import { RequestError } from '@agentclientprotocol/sdk/unstable';
import type { UsageLimit } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import type { AgentLaunch } from '../..';
import type { AgentAccounts } from '../../account/agent-accounts';
import type { AuthChanges } from '../../auth/auth-changes';
import { ConnectionAuthentication } from '../../auth/authenticate';
import type { UsageLimits } from '../../usage-limits';
import type { AccountUsageRefresh } from '../../usage-limits/account-refresh';
import { vendorRefusalUsageLimits, vendorUsageLimits } from '../../vendor';
import type { AuthConnection, AuthStatus } from '../account-auth';
import { authenticationMethods } from '../auth-methods';
import {
  drainProcessExit,
  rejectClosedOpening,
  launchAcpProcess,
} from '../process';
import type {
  AcpOpenInput,
  AcpProcess,
  AcpResourceInput,
  AcpSessionDestination,
  AcpConnectionLease,
  AcpSessionLease,
} from '../resources/resource-types';
import { explainAccountRefusal } from './account-refusal';
import {
  createAsyncTaskReader,
  type AsyncTaskNotification,
} from './async-tasks';
import { createAgentClient, awaitAcpOpening } from './client';
import { CursorTaskSubagents } from './cursor-task-subagents';
import { createDraftSubagentTranslator } from './draft-subagent-updates';
import { GrokSpawnSubagents } from './grok-spawn-subagents';
import { negotiateAcpInitialize } from './initialize';
import { sessionCapabilities, openProtocolSession } from './open-session';
import { cancelledElicitation, cancelledPermission } from './refusals';
import { createAcpResponseReaders } from './response-readers';
import { supportsSteering } from './steering';
import { SubagentRoutes } from './subagent-routing';
import { routeTerminalRequests } from './terminal-requests';
import {
  reportsSubagentsAsSpawnCalls,
  reportsSubagentsAsTaskCalls,
  takesMcpServers,
  takesPromptInstructions,
  takesSessionRules,
  vendorInitialization,
} from './vendor-initialization';

type AgentSession = {
  destination: AcpSessionDestination;
  discardOnClose: boolean;
  pending: Set<Promise<unknown>>;
  controller: AbortController;
  released: PromiseWithResolvers<void>;
  rejected?: unknown;
};

type Registration = { opening: AcpOpenInput; session: AgentSession };

// What the shared resources hear from one connection.
type ConnectionHooks = {
  forget: () => void;
  idle: () => void;
  authChanges: AuthChanges;
  usageLimits: UsageLimits;
  accountUsage: AccountUsageRefresh;
  // Absent on the connection that reads the account, whose own updates prompt no read.
  accounts?: Pick<AgentAccounts, 'notice' | 'signedIn'>;
};

type OpeningResponse = Extract<AnyMessage, { result: unknown }>;

type Ready = {
  connection: ClientConnection;
  initialization: InitializeResponse;
  launch: AgentLaunch;
};

const loadMethod = 'session/load';

const resumeMethod = 'session/resume';

const openingMethods = new Set(['session/new', resumeMethod, loadMethod]);

const isRequest = (message: AnyMessage): message is AnyRequest =>
  'method' in message && 'id' in message;

const isResult = (message: AnyMessage): message is OpeningResponse =>
  'result' in message;

type Permission = ClientRequestHandlersByMethod['session/request_permission'];

type Elicitation = ClientRequestHandlersByMethod['elicitation/create'];

const closeTimeoutMs = 5_000;

type ResponseInput<Result> = {
  id: string | undefined;
  invoke: (session: AgentSession) => Result | Promise<Result>;
  fallback: Result;
};

type LeaseOpening = {
  input: AcpOpenInput;
  session: AgentSession;
  opened: Pick<AcpSessionLease, 'sessionId' | 'response'>;
};

type CancelledResponse<Result> = {
  promise: Promise<Result>;
  release: () => void;
};

const cancelledResponse = <Result>(
  session: AgentSession,
  fallback: Result,
): CancelledResponse<Result> => {
  const aborted = Promise.withResolvers<Result>();
  const abort = (): void => aborted.resolve(fallback);
  session.controller.signal.addEventListener('abort', abort, { once: true });

  return {
    promise: aborted.promise,
    release: (): void =>
      session.controller.signal.removeEventListener('abort', abort),
  };
};

const asError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

const createAgentSession = ({
  destination,
  discardOnClose,
}: AcpOpenInput): AgentSession => ({
  destination,
  discardOnClose: discardOnClose === true,
  pending: new Set(),
  controller: new AbortController(),
  released: Promise.withResolvers<void>(),
});

const elicitationSessionId = (
  params: Parameters<Elicitation>[0]['params'],
): string | undefined =>
  'sessionId' in params && typeof params.sessionId === 'string'
    ? params.sessionId
    : undefined;

export class AcpConnection {
  private readonly agentSessions = new Map<string, AgentSession>();
  private readonly subagents = new SubagentRoutes(this.agentSessions);
  private readonly registrations = new Map<
    JsonRpcId,
    Registration | undefined
  >();
  private readonly openings: Registration[] = [];
  private readonly readers = createAcpResponseReaders(
    createRejectionCounter('ACP responses'),
  );
  private readonly readAsyncTask = createAsyncTaskReader(
    createRejectionCounter('ACP async task updates'),
  );
  private readonly translateDraftSubagents = createDraftSubagentTranslator(
    createRejectionCounter('ACP draft subagent updates'),
  );
  // Set for a Cursor launch, whose Task tool calls are its Subagents.
  private cursorTasks: CursorTaskSubagents | undefined;
  // Set for a Grok Build launch, whose spawn_subagent tool calls are its Subagents.
  private grokSpawns: GrokSpawnSubagents | undefined;
  private readonly usageLimitRejections =
    createRejectionCounter('ACP Usage limits');
  private connection: ClientConnection | undefined;
  private initialized: Omit<Ready, 'connection'> | undefined;
  private launching: Promise<AcpProcess> | undefined;
  private failure: Error | undefined;
  private stopping: Promise<void> | undefined;
  private authentication?: ConnectionAuthentication;
  // The account generation this process started under; its readings belong to no later one.
  private usageGeneration = 0;
  public constructor(
    private readonly input: AcpResourceInput,
    private readonly hooks: ConnectionHooks,
  ) {}
  public async start(launch: AgentLaunch): Promise<this> {
    this.launching =
      this.input.launchProcess?.(launch) ??
      launchAcpProcess(launch, this.input.runtimeDirectory);
    const process = await this.launching;

    if (reportsSubagentsAsTaskCalls(launch))
      this.cursorTasks = new CursorTaskSubagents(
        createRejectionCounter('ACP Cursor task tool calls'),
      );

    if (reportsSubagentsAsSpawnCalls(launch))
      this.grokSpawns = new GrokSpawnSubagents(
        createRejectionCounter('ACP Grok spawn tool calls'),
      );
    this.connection = this.connect(process.stream);
    this.observeExit(process, this.connection);

    const initialization = await negotiateAcpInitialize(
      this.connection.agent,
      this.readers,
    ).catch((cause: unknown) => this.rejectOpening(cause));

    this.acceptInitialization(launch, initialization);

    return this;
  }
  private acceptInitialization(
    launch: AgentLaunch,
    initialization: InitializeResponse,
  ): void {
    const capabilities = sessionCapabilities(initialization);

    if (
      capabilities !== undefined &&
      'subagents' in capabilities &&
      capabilities.subagents !== null &&
      capabilities.subagents !== undefined
    )
      this.cursorTasks?.enableNativeSubagents();

    this.usageGeneration = this.hooks.usageLimits.generation(launch.agentId);
    this.initialized = {
      initialization: vendorInitialization(launch, initialization),
      launch,
    };
    this.prepareAuthentication(launch);
    this.inheritAuthentication(launch);
  }
  private inheritAuthentication(launch: AgentLaunch): void {
    this.authentication?.inheritRequired(
      this.hooks.authChanges.requiredDescription(
        launch.agentId,
        launch.projectId,
      ),
    );
  }
  // A stopping connection hands out no authentication, so nothing starts after shutdown.
  public getAuthentication(): ConnectionAuthentication | undefined {
    return this.stopping ? undefined : this.authentication;
  }
  private prepareAuthentication(launch: AgentLaunch): void {
    this.authentication = new ConnectionAuthentication({
      launch,
      methods: authenticationMethods(this.requireReady().initialization),
      authenticate: (methodId): Promise<void> => this.authenticate(methodId),
      drop: this.hooks.forget,
      settled: (outcome): void => this.settleSignIn(launch, outcome.status),
      changed: (change): void =>
        this.hooks.authChanges.publish(
          { agent: launch.agentId, projectId: launch.projectId },
          change,
        ),
      launchTerminal: this.input.launchLoginTerminal,
    });
  }
  private settleSignIn(launch: AgentLaunch, status: 'ok' | 'failed'): void {
    if (status === 'ok') this.hooks.accounts?.signedIn(launch.agentId);
    this.hooks.idle();
  }
  // What the account methods are called on.
  public accountConnection(): AuthConnection {
    const { connection, initialization } = this.requireReady();

    const readStatus = this.readers['auth/status'];

    return { agent: connection.agent, initialization, readStatus };
  }
  private readonly authStatus = (status: AuthStatus): void => {
    const launch = this.initialized?.launch;

    if (launch) this.hooks.accounts?.notice(launch.agentId, status);
  };
  private async authenticate(methodId: string): Promise<void> {
    this.readers.authenticate.parse(
      await this.requireReady().connection.agent.request('authenticate', {
        methodId,
      }),
    );
  }
  private connect(stream: Stream): ClientConnection {
    return createAgentClient({
      stream: this.registerBeforeDispatch(stream),
      acceptSessionUpdate: this.update,
      authStatus: this.authStatus,
      requestPermission: this.permission,
      createElicitation: this.elicitation,
      terminalRequests: routeTerminalRequests(
        (id) => this.find(id)?.destination.terminalRequests,
      ),
    });
  }
  private observeExit(process: AcpProcess, connection: ClientConnection): void {
    void process.exited
      .then(() =>
        this.fail(process.exitError?.() ?? new Error('ACP process exited')),
      )
      .catch((cause: unknown) => this.fail(asError(cause)));
    this.observeConnectionClose(process, connection);
  }
  private observeConnectionClose(
    process: AcpProcess,
    connection: ClientConnection,
  ): void {
    void connection.closed
      .then(async () => {
        await drainProcessExit(process);
        this.fail(process.exitError?.() ?? asError(connection.signal.reason));
      })
      .catch((cause: unknown) => this.fail(asError(cause)));
  }
  private readonly update = (notification: SessionNotification): undefined => {
    this.publishUsageLimits(notification);
    const owner = this.subagents.owner(notification.sessionId);

    if (!owner) return this.unknownUpdate(notification.sessionId);

    if (this.subagents.associate(notification, owner))
      owner.destination.update(notification);
  };
  private asyncTask(notification?: AsyncTaskNotification): undefined {
    if (!notification) return;

    this.subagents
      .owner(notification.sessionId)
      ?.destination.asyncTask?.(notification.update);
  }
  // Usage limits belong to the Agent's account, so an update from any of the connection's sessions counts.
  private publishUsageLimits(notification: SessionNotification): void {
    this.publishReadings(
      vendorUsageLimits(
        notification.update._meta,
        new Date(),
        this.usageLimitRejections,
      ),
    );
  }
  // A request the account's limit refused reports that limit spent, as an update would.
  private publishRefusedLimits(cause: unknown): void {
    if (!(cause instanceof RequestError)) return;
    this.publishReadings(
      vendorRefusalUsageLimits(cause, new Date(), this.usageLimitRejections),
    );
  }
  private publishReadings(readings: UsageLimit[]): void {
    const launch = this.initialized?.launch;

    // A process on an earlier account reads that account's limits, never the current one's (ADR-0080).
    if (!launch || launch.onCurrentAccount?.() === false) return;

    this.hooks.usageLimits.publish(
      { agent: launch.agentId },
      readings,
      this.usageGeneration,
    );
  }
  private unknownUpdate(id: string): undefined {
    if (!this.isLoading(id)) this.find(id);

    return undefined;
  }
  private isLoading(id: string): boolean {
    if (this.supportsResume()) return false;

    return [...this.registrations.values()].some((registration) =>
      this.matchesExistingOpening(registration, id),
    );
  }
  private matchesExistingOpening(
    registration: Registration | undefined,
    id: string,
  ): boolean {
    if (!registration) return false;

    const opening = registration.opening.opening;

    return opening.method === resumeMethod && opening.params.sessionId === id;
  }
  private readonly permission: Permission = (context) =>
    this.respond({
      id: context.params.sessionId,
      invoke: (session) =>
        session.destination.requestPermission({
          ...context,
          signal: AbortSignal.any([context.signal, session.controller.signal]),
        }),
      fallback: cancelledPermission,
    });
  private readonly elicitation: Elicitation = (context) =>
    this.respond({
      id: elicitationSessionId(context.params),
      invoke: (session) =>
        session.destination.createElicitation({
          ...context,
          signal: AbortSignal.any([context.signal, session.controller.signal]),
        }),
      fallback: cancelledElicitation,
    });
  private find(id: string | undefined): AgentSession | undefined {
    const session = id === undefined ? undefined : this.agentSessions.get(id);

    if (!session)
      console.warn(
        `Unknown Agent session ${String(id)}; dropping Agent message`,
      );

    return session;
  }
  private async respond<Result>(input: ResponseInput<Result>): Promise<Result> {
    const session = this.find(input.id);

    if (!session) return input.fallback;
    const cancelled = cancelledResponse(session, input.fallback);

    try {
      const work = Promise.race([
        Promise.resolve(input.invoke(session)),
        cancelled.promise,
      ]);

      return await this.trackResponse(session, work);
    } finally {
      cancelled.release();
    }
  }
  private async trackResponse<Result>(
    session: AgentSession,
    work: Promise<Result>,
  ): Promise<Result> {
    session.pending.add(work);

    try {
      return await work;
    } finally {
      session.pending.delete(work);
    }
  }
  private registerBeforeDispatch(stream: Stream): Stream {
    return {
      writable: this.registeredOutput(stream.writable.getWriter()),
      readable: this.registeredInput(stream.readable),
    };
  }
  private registeredOutput(
    writer: WritableStreamDefaultWriter<AnyMessage>,
  ): WritableStream<AnyMessage> {
    return new WritableStream({
      write: async (message) => {
        this.recordOpening(message);
        this.cursorTasks?.sent(message);
        await writer.write(message);
      },
      close: () => writer.close(),
      abort: (error) => writer.abort(error),
    });
  }
  private registeredInput(readable: Stream['readable']): Stream['readable'] {
    return readable.pipeThrough(
      new TransformStream({
        transform: async (message, controller) => {
          const task = this.readAsyncTask(message);

          if (task.held) return this.asyncTask(task.notification);
          const registered = this.registerResponse(message);

          const read = this.cursorTasks?.received(message) ??
            this.grokSpawns?.received(message) ?? [message];

          for (const translated of read.flatMap(this.translateDraftSubagents))
            controller.enqueue(translated);
          await registered;
        },
      }),
    );
  }
  private recordOpening(message: AnyMessage): void {
    if (!isRequest(message)) return;

    if (openingMethods.has(message.method))
      this.registrations.set(message.id, this.openings.shift());
  }
  private registerResponse(message: AnyMessage): Promise<void> | undefined {
    // Agent requests count their ids separately, so only a response can answer an opening.
    if (!('id' in message) || 'method' in message) return undefined;
    const registration = this.registrations.get(message.id);
    this.registrations.delete(message.id);

    const registered = this.registerKnown(registration, message);
    this.hooks.idle();

    return registered;
  }
  private registerKnown(
    registration: Registration | undefined,
    message: AnyMessage,
  ): Promise<void> | undefined {
    if (!registration || !isResult(message)) return undefined;

    return this.register(registration, message);
  }
  private register(
    registration: Registration,
    response: OpeningResponse,
  ): Promise<void> | undefined {
    const id = this.readNewIdentity(registration, response);

    if (id === undefined) return undefined;

    return this.registerIdentity(id, registration);
  }
  private registerIdentity(
    id: string,
    { opening, session }: Registration,
  ): Promise<void> | undefined {
    if (opening.signal?.aborted) return undefined;
    this.agentSessions.set(id, session);

    return opening.destination.registrationFinished;
  }
  // A bad or duplicate identity fails only its own open, in `requireRegistered`; a throw here would end the shared connection.
  private readNewIdentity(
    { opening, session }: Registration,
    response: OpeningResponse,
  ): string | undefined {
    try {
      const id = this.readIdentity(opening, response);

      return this.agentSessions.has(id) ? undefined : id;
    } catch (error) {
      session.rejected = error;

      return undefined;
    }
  }
  private readIdentity(
    { opening }: AcpOpenInput,
    response: OpeningResponse,
  ): string {
    if (opening.method === 'session/new')
      return this.readers['session/new'].parse(response.result).sessionId;

    if (this.supportsResume())
      this.readers[resumeMethod].parse(response.result);
    else this.readers[loadMethod].parse(response.result);

    return opening.params.sessionId;
  }
  public async open(input: AcpOpenInput): Promise<AcpConnectionLease> {
    this.requireAvailable(input);
    const session = createAgentSession(input);
    this.openings.push({ opening: input, session });
    const opened = this.openProtocol(input);

    return awaitAcpOpening(
      opened.then((result) => this.lease({ input, session, opened: result })),
      input.signal,
    );
  }
  private openProtocol(input: AcpOpenInput): Promise<LeaseOpening['opened']> {
    const ready = this.requireReady();

    return openProtocolSession({
      agent: ready.connection.agent,
      initialization: ready.initialization,
      opening: input.opening,
    }).catch((cause: unknown) => this.rejectOpening(cause));
  }
  private connectionClosed(): boolean {
    return this.connection?.signal.aborted ?? false;
  }
  private async rejectOpening(cause: unknown): Promise<never> {
    this.authentication?.recordRequired(cause);

    if (!this.connectionClosed()) throw cause;

    return rejectClosedOpening(await this.launchedProcess(), cause);
  }
  private requireAvailable(input: AcpOpenInput): void {
    if (this.failure) throw this.failure;
    input.signal?.throwIfAborted();
    this.requireOpeningMethod(input);
  }
  private requireOpeningMethod({ opening }: AcpOpenInput): void {
    if (opening.method !== resumeMethod) return;

    if (this.supportsExisting()) return;

    throw new Error('Agent does not support session/resume or session/load');
  }
  private supportsExisting(): boolean {
    return this.supportsResume() || this.supportsLoad();
  }
  private supportsLoad(): boolean {
    return !!this.requireReady().initialization.agentCapabilities?.loadSession;
  }
  // ACP `sessionCapabilities.systemPrompt`: the Agent appends a Client's text to its system prompt when a Session opens.
  public takesSystemPrompt(): boolean {
    const capabilities =
      sessionCapabilities(this.requireReady().initialization) ?? {};

    return 'systemPrompt' in capabilities && capabilities.systemPrompt != null;
  }
  // An Agent that takes no ACP system prompt but appends `_meta.rules` from session/new to its own.
  public takesSessionRules(): boolean {
    return takesSessionRules(this.requireReady().launch);
  }
  // An Agent that takes the Argo instructions only as one more block of the first prompt.
  public takesPromptInstructions(): boolean {
    return takesPromptInstructions(this.requireReady().launch);
  }
  // Whether this Agent takes the MCP servers a Session opens with at all; ACP declares no capability for stdio ones.
  public takesMcpServers(): boolean {
    return takesMcpServers(this.requireReady().launch);
  }
  // ACP `agentCapabilities.mcpCapabilities`: the http, sse and acp MCP transports this Agent accepts.
  public mcpCapabilities(): McpCapabilities {
    return (
      this.requireReady().initialization.agentCapabilities?.mcpCapabilities ??
      {}
    );
  }
  private supportsResume(): boolean {
    return !!sessionCapabilities(this.requireReady().initialization)?.resume;
  }
  private requireReady(): Ready {
    if (!this.connection || !this.initialized)
      throw new Error('ACP connection is unavailable');

    return { connection: this.connection, ...this.initialized };
  }
  private async lease(opening: LeaseOpening): Promise<AcpConnectionLease> {
    await this.releaseAbandoned(opening);

    this.requireRegistered(opening);

    const ready = this.requireReady();
    const lease = this.registeredLease(opening, ready);

    const trackTurn: AcpSessionLease['trackTurn'] = () =>
      this.hooks.accountUsage.trackTurn(lease.launch.agentId);

    return { ...lease, authentication: this.authentication, trackTurn };
  }
  private registeredLease(
    opening: LeaseOpening,
    { connection, initialization, launch }: Ready,
  ): Omit<AcpConnectionLease, 'trackTurn'> {
    return {
      ...opening.opened,
      launch,
      agent: connection.agent,
      initialization,
      steering: supportsSteering(initialization),
      close: this.leaseClose(opening),
      rejectRequest: this.leaseRejection(opening.session, launch),
      released: opening.session.released.promise,
    };
  }
  /*
   * The SDK rejects pending requests as soon as the Agent's output closes, before the exit
   * drain reports why. Waiting for the release, which `fail` gives every Session after its
   * failure, lets the exit end the Turn instead of the closure.
   */
  private leaseRejection(
    session: AgentSession,
    launch: AgentLaunch,
  ): (cause: unknown) => Promise<never> {
    return (cause) => this.rejectRequest(session, launch, cause);
  }
  private async rejectRequest(
    session: AgentSession,
    launch: AgentLaunch,
    cause: unknown,
  ): Promise<never> {
    this.publishRefusedLimits(cause);

    if (this.connectionClosed()) await session.released.promise;
    throw cause instanceof Error
      ? await explainAccountRefusal(launch, cause)
      : cause;
  }
  private leaseClose({ opened, session }: LeaseOpening): () => Promise<void> {
    let closing: Promise<void> | undefined;

    return () => (closing ??= this.close(opened.sessionId, session));
  }
  private requireRegistered(opening: LeaseOpening): void {
    if (this.failure) throw this.failure;
    this.requireOwnIdentity(opening);
  }
  private requireOwnIdentity({ opened, session }: LeaseOpening): void {
    if (session.rejected) throw session.rejected;

    if (this.agentSessions.get(opened.sessionId) !== session)
      throw new Error(`Agent session ${opened.sessionId} could not be opened`);
  }
  private async releaseAbandoned({
    input,
    opened,
    session,
  }: LeaseOpening): Promise<void> {
    if (!input.signal?.aborted) return;
    await this.close(opened.sessionId, session);
    input.signal.throwIfAborted();
  }
  private async close(id: string, session: AgentSession): Promise<void> {
    const deadline = Promise.withResolvers<never>();

    const timer = setTimeout(
      () => deadline.reject(new Error('ACP Session close timed out')),
      this.input.closeTimeoutMs ?? closeTimeoutMs,
    );

    try {
      await Promise.race([this.closeAndDrain(id, session), deadline.promise]);
    } catch (error) {
      console.error('ACP Session close failed; releasing', error);
    } finally {
      clearTimeout(timer);
      this.release(id, session);
    }
  }
  private async closeAndDrain(
    id: string,
    session: AgentSession,
  ): Promise<void> {
    await this.closeProtocolSession(id, session.discardOnClose);
    session.controller.abort();
    await Promise.allSettled(session.pending);
  }
  private async closeProtocolSession(
    id: string,
    discard: boolean,
  ): Promise<void> {
    const method = this.closingMethod(discard && this.supportsDiscard());

    if (!method) return;

    this.readers[method].parse(
      await this.requireReady().connection.agent.request(method, {
        sessionId: id,
      }),
    );
  }
  private closingMethod(
    discard: boolean,
  ): 'session/close' | 'session/delete' | undefined {
    if (discard) return 'session/delete';

    return this.supportsClose() ? 'session/close' : undefined;
  }
  private supportsDiscard(): boolean {
    return (
      !this.failure &&
      !!sessionCapabilities(this.requireReady().initialization)?.delete
    );
  }
  private supportsClose(): boolean {
    return (
      !this.failure &&
      !!sessionCapabilities(this.requireReady().initialization)?.close
    );
  }
  private release(id: string, session: AgentSession): void {
    session.controller.abort();

    if (this.agentSessions.get(id) === session) this.agentSessions.delete(id);
    this.subagents.release(session);
    session.released.resolve();
    this.hooks.idle();
  }
  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    this.hooks.forget();

    for (const [id, session] of this.agentSessions) {
      session.destination.failed(error);
      this.release(id, session);
    }

    this.abandon(error);
  }
  // Transport failure can precede process exit; shutdown stays idempotent.
  private abandon(error: Error): void {
    this.connection?.close(error);
    void this.shutdown().catch(console.error);
  }
  public get inUse(): boolean {
    return (
      this.agentSessions.size + this.registrations.size > 0 ||
      this.authenticating
    );
  }
  public get authenticating(): boolean {
    return this.authentication?.state().pending != null;
  }
  public shutdown(): Promise<void> {
    this.stopping ??= this.stop();

    return this.stopping;
  }
  private cancelAuthentication(): Promise<void> | undefined {
    return this.authentication?.close();
  }
  private async stop(): Promise<void> {
    const cancellation = this.cancelAuthentication();
    const process = await this.launchedProcess();
    this.connection?.close();

    if (!process) return;
    await process.terminate();
    await process.exited;
    await cancellation;
  }
  // A failed launch has no process to stop; start() already reported it.
  private async launchedProcess(): Promise<AcpProcess | undefined> {
    try {
      return await this.launching;
    } catch {
      return;
    }
  }
}
