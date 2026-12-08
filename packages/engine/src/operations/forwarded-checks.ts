import { operations } from '@repo/contracts/operations';
import type { ForwardedOperation } from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import { requireNonAppArchiveInput } from './operation-archive';
import { operationPermission } from './operation-permission';
import { validateParams } from './params';

export const newSession = 'session.new';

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

// What both Servers check of a forwarded Operation (ADR-0071): only what runs there with no local Session or person.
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
