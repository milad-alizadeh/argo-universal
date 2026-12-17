import type { RemoteStarter } from '@repo/contracts';
import type { ForwardedOperation } from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import { followThroughCallerRequired } from './forwarded-policy';
import type { UserRun, SessionRun } from './implementations';
import type { PairedServerRelay } from './paired-servers';

// Follow-through on a forwarded Operation (ADR-0071), on both Servers.
export type FollowThroughPorts = {
  relay: PairedServerRelay;
  // A calling Session's running Turn, which a forwarded Follow-through reports to.
  runningTurn: (sessionId: string) => string | undefined;
  // Remembers that a starter Turn forwarded Follow-through to a paired Server, so only that Server's outcome is taken.
  recordForwardedFollowThrough: (
    server: string,
    starterTurnId: string,
  ) => Promise<void>;
};

const refusal = (): TRPCError =>
  new TRPCError({ code: 'BAD_REQUEST', message: followThroughCallerRequired });

// Originating Server: the starter and its running Turn, read here because the destination cannot see them.
export function addStarterTurn(
  run: UserRun | SessionRun,
  operation: ForwardedOperation,
  { runningTurn }: Pick<FollowThroughPorts, 'runningTurn'>,
): void {
  const { params } = operation;

  if (
    typeof params !== 'object' ||
    params === null ||
    Array.isArray(params) ||
    params.followThrough !== true
  )
    return;

  if (run.kind !== 'session') throw refusal();
  const starterTurnId = runningTurn(run.sessionId);

  if (!starterTurnId) throw refusal();
  operation.starterSessionId = run.sessionId;
  operation.starterTurnId = starterTurnId;
}

// Originating Server: recorded before the Prompt leaves, so an outcome that comes back at once is already expected.
export async function forwardRecorded(
  { relay, recordForwardedFollowThrough }: FollowThroughPorts,
  server: string,
  operation: ForwardedOperation,
): Promise<Json> {
  if (operation.starterTurnId)
    await recordForwardedFollowThrough(server, operation.starterTurnId);

  return relay.request({ type: 'run', server, operation });
}

// Destination: the sender's Remote starter; requireForwarded lets a starter Turn through only with `followThrough: true`.
export function remoteStarterOf(
  { starterSessionId, starterTurnId }: ForwardedOperation,
  deviceId: string,
): { followThrough?: RemoteStarter } {
  return starterSessionId && starterTurnId
    ? { followThrough: { deviceId, starterSessionId, starterTurnId } }
    : {};
}
