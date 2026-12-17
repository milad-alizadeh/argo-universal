import { operations, type OperationId } from '@repo/contracts/operations';
import {
  ForwardedOperationId,
  type ForwardedOperation,
} from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import type { RpcIdentity } from '../rpc';
import type { ScreenSight } from '../screen-sight';
import {
  userOrigin,
  type NativeStartRequest,
  type SessionDirectory,
  type SessionOperationCall,
  type SessionOrigin,
  type StartingDevice,
} from '../sessions';
import { requireAppCaller, requireAppRunAllowed } from './app-only';
import {
  followThroughCallerRequired,
  newSession,
  requireForwarded,
} from './forwarded-policy';
import {
  answer,
  type CallerImplementations,
  type AppRun,
  type UserRun,
  type SessionRun,
  type NativeStartImplementations,
  type OperationImplementations,
  type OperationParams,
  type OperationResult,
  type OperationRunResult,
  type PlainImplementations,
  type PlainOperationId,
  type SessionInvoke,
  type TokenImplementations,
} from './implementations';
import {
  acceptedResult,
  parsedStartedWork,
  eachNativeStart,
  isNativeStartOperation,
  type NativeStartId,
  type StartedWork,
} from './native-start';
import {
  requireNonAppArchiveInput,
  type OperationArchive,
} from './operation-archive';
import {
  operationPermission,
  requirePermissionTurn,
} from './operation-permission';
import type { PairedServerRelay } from './paired-servers';
import { parseResult, validateParams } from './params';
import type { createRunStarts } from './runs';
import {
  listSession,
  parseRemoteOperationResult,
  parseSessionListResult,
  type SessionListOperationResult,
} from './session-list-operation';
import { sessionOnly } from './session-only';
import type { SessionScope } from './session-scope';
import type { SessionCaller } from './session-tokens';
import type { createSimulatorInput } from './simulators';
import { sessionStarts } from './start-from-session';
import { wireJson } from './wire-json';

export type { AppRun, UserRun, SessionRun } from './implementations';

const followThroughRefusal = (): TRPCError =>
  new TRPCError({ code: 'BAD_REQUEST', message: followThroughCallerRequired });

// The `argo` CLI's user token is the Server Device's own.
const cliOrigin: SessionOrigin = {
  ...userOrigin,
  startedFrom: { type: 'cli' },
};

type SessionContext = { caller: SessionCaller; call: SessionOperationCall };

type RunnerPorts = {
  archive: OperationArchive;
  relay: PairedServerRelay;
  appRunStarts: ReturnType<typeof createRunStarts>;
  // The App's taps are a person's.
  appSimulatorInput: ReturnType<typeof createSimulatorInput>;
  requireClearTarget: (sessionId: string) => void;
  listForOperation: (
    params: OperationParams<'session.list'>,
  ) => Promise<SessionListOperationResult>;
  scope: SessionScope;
  directory: SessionDirectory;
  screenSight: ScreenSight;
  // The Device an App's Connection proved, as a Session it starts records it.
  startingDevice: (identity: RpcIdentity) => StartingDevice | undefined;
  // A calling Session's running Turn, which a forwarded Follow-through reports to (ADR-0071).
  runningTurn: (sessionId: string) => string | undefined;
  // Remembers that a starter Turn forwarded Follow-through to a paired Server, so only that Server's outcome is taken.
  recordForwardedFollowThrough: (
    server: string,
    starterTurnId: string,
  ) => Promise<void>;
};

// Every caller runs an Operation here; its kind picks its steps before the implementation runs and its result is parsed.
export class OperationRunner {
  private readonly plain: PlainImplementations;
  private readonly native: NativeStartImplementations;
  private readonly app: CallerImplementations<
    [signal?: AbortSignal, identity?: RpcIdentity]
  >;
  public constructor(
    implementations: OperationImplementations,
    private readonly ports: RunnerPorts,
  ) {
    this.plain = this.native = implementations;
    this.app = {
      ...implementations,
      ...this.ports.appRunStarts,
      ...this.ports.appSimulatorInput,
      'session.archive': this.ports.archive.app,
      ...eachNativeStart((id, params, ...[, identity]) =>
        acceptedResult(this.native[id](params, this.appOrigin(identity))),
      ),
    };
  }
  public run<Id extends OperationId>(
    run: AppRun<Id>,
  ): Promise<OperationResult<Id>>;
  public run(run: UserRun | SessionRun): Promise<OperationRunResult>;
  public run<Id extends OperationId>(
    run: AppRun<Id> | UserRun | SessionRun,
  ): Promise<OperationResult<Id> | OperationRunResult> {
    requireAppCaller(run);

    if (run.kind === 'app') {
      requireAppRunAllowed(run);

      return this.runApp(run);
    }

    const remote = this.remote(run);

    if (remote) return remote;

    const local =
      run.kind === 'user' ? this.runUser(run) : this.runSession(run);

    return run.id === getSession ? this.getAcrossServers(local, run) : local;
  }
  private async getAcrossServers(
    local: Promise<OperationRunResult>,
    run: UserRun | SessionRun,
  ): Promise<OperationRunResult> {
    try {
      return await local;
    } catch (error) {
      if (!(error instanceof TRPCError) || error.code !== 'NOT_FOUND')
        throw error;

      return this.findPairedSession(run, error);
    }
  }
  private async findPairedSession(
    { kind: caller, params }: UserRun | SessionRun,
    missing: TRPCError,
  ): Promise<OperationRunResult> {
    try {
      const servers = await this.ports.relay.list();

      return await Promise.any(
        servers.map(async ({ id: server }) => {
          const result = await this.ports.relay.request({
            type: 'run',
            server,
            operation: { id: getSession, caller, params },
          });

          return answer(await parseResult(getSession, result));
        }),
      );
    } catch {
      throw missing;
    }
  }
  private remote(
    run: UserRun | SessionRun,
  ): Promise<OperationRunResult> | undefined {
    const id = ForwardedOperationId.safeParse(run.id);

    if (!id.success || !hasServer(run.params)) return;

    const { server, ...params } = validateParams(id.data, run.params);

    if (!server) return;

    const operation: ForwardedOperation = {
      id: id.data,
      params: wireJson(params),
      caller: run.kind,
    };

    if (operation.id === newSession && run.kind === 'session')
      operation.starterSessionId = run.sessionId;

    if ('followThrough' in params && params.followThrough)
      Object.assign(operation, this.forwardedFollowThrough(run));

    requireForwarded(operation);

    return this.forward(server, operation)
      .then((result) => parseRemoteOperationResult(id.data, params, result))
      .then(answer);
  }
  // The starter and its running Turn, read here because the destination cannot see them.
  private forwardedFollowThrough(
    run: UserRun | SessionRun,
  ): Pick<ForwardedOperation, 'starterSessionId' | 'starterTurnId'> {
    if (run.kind !== 'session') throw followThroughRefusal();
    const starterTurnId = this.ports.runningTurn(run.sessionId);

    if (!starterTurnId) throw followThroughRefusal();

    return { starterSessionId: run.sessionId, starterTurnId };
  }
  // Recorded before the Prompt leaves, so an outcome that comes back at once is already expected.
  private async forward(
    server: string,
    operation: ForwardedOperation,
  ): Promise<Json> {
    if (operation.starterTurnId)
      await this.ports.recordForwardedFollowThrough(
        server,
        operation.starterTurnId,
      );

    return this.ports.relay.request({ type: 'run', server, operation });
  }
  // The Paired Device whose Connection carried the call; a Follow-through's outcome goes back only to it.
  public async runForwarded(
    operation: ForwardedOperation,
    deviceId: string,
  ): Promise<Json> {
    const { id, params, caller, starterSessionId, starterTurnId } = operation;

    requireForwarded(operation);

    // requireForwarded lets a starter Turn through only with `followThrough: true`.
    const followThrough =
      starterSessionId && starterTurnId
        ? { deviceId, starterSessionId, starterTurnId }
        : undefined;

    if (id === listSession)
      return wireJson(
        await this.invokeSessionList(validateParams(listSession, params)),
      );

    if (!isNativeStartOperation(id))
      return wireJson(await this.invoke(id, params));

    const origin: NativeStartRequest =
      caller === 'session'
        ? {
            startedBySessionId: null,
            remoteStarterSessionId:
              id === newSession ? operation.starterSessionId : undefined,
            sender: {
              type: 'remote-agent',
              title: 'Agent on a paired Server',
              ...(followThrough && { followThrough }),
            },
          }
        : { ...userOrigin, startedFrom: { type: 'paired-server' } };

    const started = await this.begin(id, params, origin);

    if (id === newSession)
      return wireJson(await parseResult(id, { sessionId: started.sessionId }));

    return wireJson((await started.accepted()).result);
  }
  private runApp<Id extends OperationId>(
    run: AppRun<Id>,
  ): Promise<OperationResult<Id>> {
    return this.app[run.id](run.params, run.connectionSignal, run.identity);
  }
  // A person's start through an App names the Device its Connection proved.
  private appOrigin(identity: RpcIdentity | undefined): SessionOrigin {
    const startedFrom = identity && this.ports.startingDevice(identity);

    return startedFrom ? { ...userOrigin, startedFrom } : userOrigin;
  }
  private async runUser(run: UserRun): Promise<OperationRunResult> {
    const { id, params, admission } = run;
    this.requireCliAdmission(run);

    if (id === listSession)
      return answer(
        await this.invokeSessionList(validateParams(listSession, params)),
      );

    if (!isNativeStartOperation(id))
      return answer(await this.invoke(id, params));

    return admission.admit((signal) =>
      this.begin(id, params, { ...cliOrigin, signal }),
    );
  }
  private requireCliAdmission({ id, params }: UserRun): void {
    if (operationPermission(operations[id].policy, false) === 'ask')
      requirePermissionTurn();

    if (id === 'session.archive')
      requireNonAppArchiveInput(validateParams(id, params));
  }
  private async runSession({
    call,
    id,
    params,
    ...caller
  }: SessionRun): Promise<OperationRunResult> {
    if (id === 'session.clear')
      this.ports.requireClearTarget(validateParams(id, params).sessionId);
    const context = { caller, call };

    const result = await this.ports.scope.run(
      { ...context, invoke: this.invokeSession(context) },
      { id, params },
    );

    return answer(result);
  }
  private invokeSession(context: SessionContext): SessionInvoke {
    const implementations: TokenImplementations = {
      ...this.plain,
      ...sessionOnly(this.ports.screenSight, context.caller),
      'session.archive': this.ports.archive.forSession(
        context.caller.sessionId,
      ),
      ...sessionStarts(context, this.ports.directory, this.native),
      'session.list': (params) => this.invokeSessionList(params),
    };

    return async ({ id, params }) => {
      const value = await implementations[id](params);

      if (id === listSession) return value;

      return parseResult(id, value);
    };
  }
  private async invokeSessionList(
    params: OperationParams<'session.list'>,
  ): Promise<SessionListOperationResult> {
    return parseSessionListResult(
      params,
      await this.ports.listForOperation(params),
    );
  }
  private async invoke<Id extends PlainOperationId>(
    id: Id,
    params: Json,
  ): Promise<OperationResult<Id>> {
    return parseResult(id, await this.plain[id](validateParams(id, params)));
  }
  private async begin<Id extends NativeStartId>(
    id: Id,
    params: Json,
    request: NativeStartRequest,
  ): Promise<StartedWork<OperationResult<Id>>> {
    return parsedStartedWork(
      id,
      this.native[id](validateParams(id, params), request),
    );
  }
}

const getSession = 'session.get';

const hasServer = (params: Json): boolean =>
  params !== null && typeof params === 'object' && 'server' in params;
