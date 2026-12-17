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
  // At the cap, a lease nobody watches and nobody has used for this long is taken over by the Checkout that asks.
  activeMs: number;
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
const maxSimulatorsInUse = 3;

export const defaultPoolSettings: PoolSettings = {
  spares: 1,
  spareState: 'shutdown',
  keep: 2,
  maxLeased: maxSimulatorsInUse,
  leaseWaitMs: 2 * minute,
  activeMs: 10 * minute,
  loadLimit: 30,
  minFreeMemoryPercent: 25,
  settleMs: 90_000,
  idleMs: 2 * hour,
  legacyAgeMs: 24 * hour,
  coolMs: hour,
  sweepMs: sweepEvery,
};

/*
 * Why a lease was refused: the Mac was at its cap of Simulators in use, and every lease was in use, for as long as the lease
 * waited. The count can pass the cap, since a Server with nothing in use leases anyway, so it is not read as `N of N`. Any
 * booted outside Argo are named for the record. The answer tells the Agent what to do: wait and lease again, and leave the
 * person out of it, since leases go idle and are taken over by themselves.
 */
export const fullMessage = (
  { held, outside }: Crowded,
  { maxLeased: cap, activeMs }: Pick<PoolSettings, 'maxLeased' | 'activeMs'>,
): string =>
  [
    `This Mac has ${held} Simulators in use, booted or leased, and allows ${cap}; each lease is in use now.`,
    ...(outside.length > 0
      ? [`These were booted outside Argo: ${outside.join(', ')}.`]
      : []),
    `Wait a few minutes, then call simulator.lease again: a lease nobody uses for ${Math.max(1, Math.round(activeMs / minute))} minutes is taken over then, so do not ask the person about Simulators, and do not create, boot or shut one down yourself.`,
  ].join(' ');
