import { operations } from '@repo/contracts/operations';
import type { ForwardedOperation } from '@repo/contracts/operations/paired-servers';
import { TRPCError } from '@trpc/server';
import { requireNonAppArchiveInput } from './operation-archive';
import { operationPermission } from './operation-permission';
import { validateParams } from './params';

export const newSession = 'session.new';

// What a forwarded Operation may carry: both Servers check it, so the origin refuses before it relays.
export function requireForwarded({ id, params }: ForwardedOperation): void {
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

  // No Session on the destination runs it, so a rename must name one.
  if (id === 'session.rename' && !('sessionId' in input && input.sessionId))
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Pass the destination Server’s sessionId',
    });

  if (id === 'session.archive')
    requireNonAppArchiveInput(validateParams(id, params));
}
