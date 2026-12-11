import type { OperationId } from '@repo/contracts/operations';
import { TRPCError } from '@trpc/server';
import type { OperationParams } from '../implementations';
import type { SessionCaller } from '../session-tokens';
import { callerSessionParam, ownSessionOnly } from './caller-session-targets';

// What a default reads beyond the caller: the Agent a Session runs.
export type TargetDirectory = { agent: (sessionId: string) => string };

type Defaults = {
  [Id in OperationId]?: (
    params: OperationParams<Id>,
    caller: SessionCaller,
    directory: TargetDirectory,
  ) => OperationParams<Id>;
};

function ownSessionTarget<Params extends { sessionId?: string }>(
  params: Params,
  caller: SessionCaller,
): Params {
  if (params.sessionId !== undefined && params.sessionId !== caller.sessionId)
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Close follow-through from its starter Session.',
    });

  return callerSessionParam(params, caller);
}

const defaults: Defaults = {
  'project.scheduleList': (params, caller) => ({
    ...params,
    projectId: params.projectId ?? caller.projectId,
  }),
  // The caller's own Project and Agent, as session.new starts with, unless the params name a Session.
  'session.listSlashCommands': (params, caller, directory) =>
    params.sessionId === undefined
      ? {
          ...params,
          projectId: params.projectId ?? caller.projectId,
          agent: params.agent ?? directory.agent(caller.sessionId),
        }
      : params,
  'session.closeFollowThrough': ownSessionTarget,
  'session.rename': callerSessionParam,
  'session.declareSubagentRole': callerSessionParam,
  'session.setTodos': callerSessionParam,
  'session.setTodoStep': callerSessionParam,
  'plugin.new': callerSessionParam,
  'plugin.draft.show': ownSessionOnly(
    'A Session records only itself as the one drawing a Draft; an App names any Session',
  ),
  'conversation.end': callerSessionParam,
  'run.start': callerSessionParam,
  'run.stop': callerSessionParam,
  'run.restart': callerSessionParam,
  'run.startGroup': callerSessionParam,
  'run.stopGroup': callerSessionParam,
  'run.status': callerSessionParam,
  'run.logs': callerSessionParam,
  'run.draft': callerSessionParam,
  'terminal.read': callerSessionParam,
  'terminal.send': callerSessionParam,
  'conversation.hangUp': ownSessionOnly(),
};

export function scopedParams<Id extends OperationId>(
  id: Id,
  params: OperationParams<Id>,
  { caller, directory }: { caller: SessionCaller; directory: TargetDirectory },
): OperationParams<Id> {
  return defaults[id]?.(params, caller, directory) ?? params;
}
