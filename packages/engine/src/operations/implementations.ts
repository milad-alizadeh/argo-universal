import type { SessionListCompactOutput } from '@repo/contracts';
import type { operations, OperationId } from '@repo/contracts/operations';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import type { z } from 'zod';
import type { RpcIdentity } from '../rpc';
import type { NativeStartRequest, SessionOperationCall } from '../sessions';
import { createAgentAccessOperations } from './agent-access';
import { createAgentAccountOperations } from './agent-account';
import { createAgentUsageOperations } from './agent-usage';
import { createAppOperations } from './app';
import { createChartOperations } from './chart';
import { createConversationOperations } from './conversation';
import { createDiagramOperations } from './diagram';
import { createMcpOAuthOperations } from './mcp-oauth';
import { createMcpServerOperations } from './mcp-servers';
import { createMcpSignInOperations } from './mcp-sign-ins';
import type { NativeStartId, StartedWork } from './native-start';
import { createNotificationOperations } from './notifications';
import type { OperationsDeps } from './operations';
import type { PairedServerRelay } from './paired-servers';
import { createPluginOperations } from './plugins';
import { createProjectOperations } from './projects';
import { createRegistryOperations } from './registry';
import { createRunOperations } from './runs';
import type { AppCaller, SessionCaller, UserCaller } from './session-tokens';
import { sessionImplementations } from './sessions';
import { createSimulatorOperations } from './simulators';
import { createTerminalOperations } from './terminals';
import type { WorkExecution, UserAdmission } from './work';

type ParamsById = {
  [Id in OperationId]: z.output<(typeof operations)[Id]['params']>;
};

type ResultsById = {
  [Id in OperationId]: z.output<(typeof operations)[Id]['result']>;
};

type TokenResultsById = Omit<ResultsById, 'session.list'> & {
  'session.list': ResultsById['session.list'] | SessionListCompactOutput;
};

export type OperationParams<Id extends OperationId = OperationId> =
  ParamsById[Id];

export type OperationResult<Id extends OperationId = OperationId> =
  ResultsById[Id];

export type OperationTokenResult<Id extends OperationId = OperationId> =
  TokenResultsById[Id];

// What a token caller is answered: the Operation's own result, or the native work it started.
export type RunAnswer<Result> =
  | { kind: 'result'; result: Result }
  | WorkExecution;

export type OperationRunResult = RunAnswer<OperationTokenResult>;

export const answer = <Result>(result: Result): RunAnswer<Result> => ({
  kind: 'result',
  result,
});

export type PlainOperationId = Exclude<OperationId, NativeStartId>;

/*
 * What an Operation may be given beside its params: the Connection that is waiting on it, and the Device that
 * Connection proved. `mcp.connect` reads the Device, because a browser sign-in is refused anywhere but the Server
 * Device; only an App may run a person-only Operation, so only an App's run ever carries one.
 */
export type PlainImplementations = {
  [Id in PlainOperationId]: (
    params: ParamsById[Id],
    ...connection: Id extends
      | 'session.queue'
      | 'conversation.start'
      | 'mcp.connect'
      ? [connectionSignal?: AbortSignal, identity?: RpcIdentity]
      : []
  ) => Promise<ResultsById[Id]>;
};

export type NativeStartImplementations = {
  [Id in NativeStartId]: (
    params: ParamsById[Id],
    request: NativeStartRequest,
  ) => Promise<StartedWork<ResultsById[Id]>>;
};

export type OperationImplementations = PlainImplementations &
  NativeStartImplementations;

// Every Operation as one caller kind runs it, with its params parsed.
export type CallerImplementations<Args extends unknown[] = []> = {
  [Id in OperationId]: (
    params: ParamsById[Id],
    ...args: Args
  ) => Promise<ResultsById[Id]>;
};

export type TokenImplementations = {
  [Id in OperationId]: (
    params: ParamsById[Id],
  ) => Promise<OperationTokenResult<Id>>;
};

export function createImplementations(
  deps: OperationsDeps,
  relay: PairedServerRelay,
): OperationImplementations {
  return {
    ...createAgentAccessOperations(deps),
    ...createAgentAccountOperations(deps),
    ...createAgentUsageOperations(deps),
    ...createAppOperations(deps),
    'server.listPaired': () => relay.list(),
    ...createDiagramOperations(),
    ...createChartOperations(deps.chartPreview),
    ...createMcpServerOperations(deps),
    ...createMcpSignInOperations(deps),
    ...createMcpOAuthOperations(deps),
    ...createNotificationOperations(deps.notifications),
    ...sessionImplementations(deps.sessions),
    ...createPluginOperations(deps.plugins, deps.sessions),
    ...createRegistryOperations(deps),
    ...createProjectOperations(deps),
    ...createRunOperations(deps),
    ...createSimulatorOperations(deps),
    ...createTerminalOperations(deps),
    ...createConversationOperations(deps.conversation, deps.sessions),
  };
}

// A Session caller's Operation, with the params its scope parsed, after its scope allows it.
export type SessionInvoke = <Id extends OperationId>(operation: {
  id: Id;
  params: ParamsById[Id];
}) => Promise<OperationTokenResult<Id>>;

type Operation = { id: OperationId; params: Json };

// The App's procedure has parsed the params, and parses the result itself.
export type AppRun<Id extends OperationId> = AppCaller & {
  id: Id;
  params: OperationParams<Id>;
};

export type UserRun = UserCaller & Operation & { admission: UserAdmission };

export type SessionRun = SessionCaller &
  Operation & {
    call: SessionOperationCall;
  };
