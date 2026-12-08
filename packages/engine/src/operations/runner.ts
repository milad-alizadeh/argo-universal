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
import { requireAppCaller } from './app-only';
import {
  answer,
  type CallerImplementations,
  type AppRun,
  type UserRun,
  type SessionRun,
  type NativeStartImplementations,
  type OperationImplementations,
  type OperationResult,
  type OperationRunResult,
  type PlainImplementations,
  type PlainOperationId,
  type SessionInvoke,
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
import { sessionOnly } from './session-only';
import type { SessionScope } from './session-scope';
import type { SessionCaller } from './session-tokens';
import type { createSimulatorInput } from './simulators';
import { sessionStarts } from './start-from-session';
import { wireJson } from './wire-json';

export type { AppRun, UserRun, SessionRun } from './implementations';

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
  scope: SessionScope;
  directory: SessionDirectory;
  screenSight: ScreenSight;
  // The Device an App's Connection proved, as a Session it starts records it.
  startingDevice: (identity: RpcIdentity) => StartingDevice | undefined;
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
      if (run.id === 'server.listPaired')
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Use an Agent or CLI token to list paired Servers',
        });

      if ('server' in run.params && run.params.server !== undefined)
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Use operations.run to select a paired Server',
        });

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

    requireForwarded(operation);

    return this.ports.relay
      .request({ type: 'run', server, operation })
      .then((result) => parseResult(id.data, result))
      .then(answer);
  }
  public async runForwarded(operation: ForwardedOperation): Promise<Json> {
    const { id, params, caller } = operation;

    requireForwarded(operation);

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
    const implementations: CallerImplementations = {
      ...this.plain,
      ...sessionOnly(this.ports.screenSight, context.caller),
      'session.archive': this.ports.archive.forSession(
        context.caller.sessionId,
      ),
      ...sessionStarts(context, this.ports.directory, this.native),
    };

    return async ({ id, params }) =>
      parseResult(id, await implementations[id](params));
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

const newSession = 'session.new';

const hasServer = (params: Json): boolean =>
  params !== null && typeof params === 'object' && 'server' in params;

function requireForwardedSessionTarget(
  id: ForwardedOperation['id'],
  params: Json,
): void {
  // The paired Server's App asks its person about a Checkout; a forwarded archive would skip that question.
  if (id === 'session.archive')
    requireNonAppArchiveInput(validateParams(id, params));

  // A Session renames itself by default, and the caller is no Session on the paired Server.
  if (
    id === 'session.rename' &&
    validateParams(id, params).sessionId === undefined
  )
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Pass the Session to rename on a paired Server',
    });
}

function requireForwarded({ id, params }: ForwardedOperation): void {
  if (operationPermission(operations[id].policy, false, true) !== 'allow')
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Operation cannot run on a paired Server',
    });

  const input = validateParams(id, params);

  if (input.server !== undefined)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'A forwarded Operation cannot select another Server',
    });

  if ('followThrough' in input && input.followThrough)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Follow-through requires Sessions on one Server',
    });

  requireForwardedSessionTarget(id, params);

  if ('checkout' in input && input.checkout?.type === 'starter')
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'The starter Checkout requires Sessions on one Server',
    });

  if (
    (id === 'session.list' || id === newSession) &&
    (!('projectId' in input) || !input.projectId)
  )
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Pass the destination Server’s projectId',
    });
}
