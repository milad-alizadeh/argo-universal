import type { Crowded, PoolLimits, SweepLimits } from './simulator-pool-plan';

// The share of memory that is free when nothing can be read.
export const allFree = 100;

export interface MachineLoad {
  load: number;
  freeMemoryPercent: number;
}

export interface PoolSettings extends PoolLimits, SweepLimits {
  // Leased devices, all booted, at once on this Mac; a lease beyond it waits.
  maxLeased: number;
  // How long a lease waits for a device to free before it is refused.
  leaseWaitMs: number;
  // A spare is not booted while the 1-minute load average is above this, or the free memory is below `minFreeMemoryPercent`.
  loadLimit: number;
  minFreeMemoryPercent: number;
  // After a device boots, how long the next boot waits at most for the Mac to calm down.
  settleMs: number;
  // After this long with no lease in use, the free devices are shut down.
  coolMs: number;
  // How often the Engine sweeps the pool.
  sweepMs: number;
}

const minute = 60_000;

const hour = 60 * minute;

const sweepEvery = 300_000;

/*
 * Simulators in use at once on one Mac, booted or leased, whoever booted them. Three on the Mac mini this Server was measured
 * on, an M4 Pro with 12 cores and 48 GB: a booted device costs about a core while it starts and some 4 GB, so three leave the
 * Mac enough for the Agents and builds beside them. It is one number here so a Settings option can replace it later.
 */
export const maxSimulatorsInUse = 3;

export const defaultPoolSettings: PoolSettings = {
  spares: 1,
  spareState: 'shutdown',
  keep: 2,
  maxLeased: maxSimulatorsInUse,
  leaseWaitMs: 2 * minute,
  loadLimit: 30,
  minFreeMemoryPercent: 25,
  settleMs: 90_000,
  idleMs: 2 * hour,
  legacyAgeMs: 24 * hour,
  coolMs: hour,
  sweepMs: sweepEvery,
};

/*
 * Why a lease was refused: the Mac was at its cap of Simulators in use for as long as the lease waited. The count can pass the
 * cap, since a Server with nothing in use leases anyway, so it is not read as `N of N`. Any booted outside Argo are named,
 * since Argo never shuts one down itself and only a person can make room by doing so.
 */
export const fullMessage = ({ held, outside }: Crowded, cap: number): string =>
  [
    `This Mac has ${held} Simulators in use, booted or leased, and allows ${cap}; none ended in time.`,
    outside.length > 0
      ? `These were booted outside Argo: ${outside.join(', ')}. Only a person shuts one down, so ask them to; otherwise wait for a Session or Run that uses one to end.`
      : 'Try again when a Session or Run that uses one ends.',
  ].join(' ');
