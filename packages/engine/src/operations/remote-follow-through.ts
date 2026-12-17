import type { RemoteOutcome } from '@repo/contracts/operations/paired-servers';
import type { OperationsDeps } from './operations-deps';

// What the paired Connection's Follow-through procedures need (ADR-0071).
export type RemoteFollowThroughPorts = {
  offers: (
    deviceId: string,
    signal: AbortSignal,
  ) => AsyncGenerator<RemoteOutcome[]>;
  acknowledge: (deviceId: string, ids: readonly string[]) => Promise<void>;
  accept: (server: string, outcomes: readonly RemoteOutcome[]) => Promise<void>;
};

export const remoteFollowThroughPorts = ({
  sessions,
}: OperationsDeps): RemoteFollowThroughPorts => ({
  offers: (deviceId, signal) => sessions.remoteOutcomes(deviceId, signal),
  acknowledge: (deviceId, ids) =>
    sessions.acknowledgeRemoteOutcomes(deviceId, ids),
  accept: (server, outcomes) => sessions.acceptRemoteOutcomes(server, outcomes),
});
