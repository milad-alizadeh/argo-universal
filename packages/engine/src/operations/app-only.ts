import { operations, type OperationId } from '@repo/contracts/operations';
import { TRPCError } from '@trpc/server';
import type { AppRun } from './implementations';
import { operationPermission } from './operation-permission';
import { listSession } from './session-list-operation';

export const appOnlyRefusal = (id: string): TRPCError =>
  new TRPCError({ code: 'FORBIDDEN', message: `Only an App can run ${id}` });

export function requireAppCaller(caller: {
  kind: string;
  id: OperationId;
}): void {
  if (
    operationPermission(operations[caller.id].policy, caller.kind === 'app') ===
    'person-only'
  )
    throw appOnlyRefusal(caller.id);
}

// Rejects token-only options on the App's own tRPC procedure.
export function requireAppRunAllowed<Id extends OperationId>(
  run: AppRun<Id>,
): void {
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

  if (
    run.id === listSession &&
    'view' in run.params &&
    run.params.view === 'compact'
  )
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Use operations.run for compact Session list',
    });
}
