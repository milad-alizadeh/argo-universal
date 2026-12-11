import type {
  SessionNewOutput,
  SessionNewParams,
  SessionStartParams,
  SessionPromptInput,
  SessionPromptOutput,
} from '@repo/contracts';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import type { OperationGrants } from '../../agent-access';
import type { SessionDirectory } from '../../sessions';
import type { OperationParams, OperationResult } from '../implementations';
import type { NativeStartId } from '../native-start';
import { validateParams } from '../params';
import type { SessionCaller } from '../session-tokens';
import type { ScopedRun } from './confirmation';

// The Session directory the scope reads and the Always allow grants.
export type ScopePorts = {
  directory: SessionDirectory;
  canReadShell: (callerId: string, targetId: string) => boolean;
  grants: OperationGrants;
};

// Each native start's own delegation rule, keyed by the one list of native starts.
type DelegationRules = {
  [Id in NativeStartId]: (
    context: ScopedRun,
    params: OperationParams<Id>,
  ) => Promise<OperationResult<Id>>;
};

/*
 * What a Session may start and prompt. Argo puts no count, depth, concurrency or Prompt chain limit on it: an
 * Agent may delegate as far as the person could by hand (ADR-0044).
 */
export class Delegation {
  private readonly rules: DelegationRules = {
    'session.new': (context, params) => this.start(context, params),
    'session.prompt': (context, params) => prompt(context, params),
  };
  public constructor(private readonly directory: SessionDirectory) {}
  // Params are parsed once here, and the start runs with exactly these.
  public run<Id extends NativeStartId>(
    context: ScopedRun,
    { id, params }: { id: Id; params: Json },
  ): Promise<OperationResult<Id>> {
    return this.rules[id](context, validateParams(id, params));
  }
  // session.new: in the caller's Project and with its Agent, unless it names others.
  private start(
    context: ScopedRun,
    params: SessionNewParams,
  ): Promise<SessionNewOutput> {
    return context.invoke({
      id: 'session.new',
      params: this.callerDefaults(context.caller, params),
    });
  }
  private callerDefaults(
    caller: SessionCaller,
    params: SessionNewParams,
  ): SessionStartParams {
    return {
      ...params,
      projectId: params.projectId ?? caller.projectId,
      agent: params.agent ?? this.directory.agent(caller.sessionId),
    };
  }
}

// session.prompt: any Session but the caller's own.
function prompt(
  context: ScopedRun,
  input: SessionPromptInput,
): Promise<SessionPromptOutput> {
  if (input.sessionId === context.caller.sessionId)
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'A Session cannot send an Operation Prompt to itself',
    });

  return context.invoke({ id: 'session.prompt', params: input });
}
