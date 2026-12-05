import type { PoolLimits, SweepLimits } from './simulator-pool-plan';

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

export const defaultPoolSettings: PoolSettings = {
  spares: 1,
  spareState: 'shutdown',
  keep: 2,
  maxLeased: 2,
  leaseWaitMs: 2 * minute,
  loadLimit: 30,
  minFreeMemoryPercent: 25,
  settleMs: 90_000,
  idleMs: 2 * hour,
  legacyAgeMs: 24 * hour,
  coolMs: hour,
  sweepMs: sweepEvery,
};

// Why a lease was refused: the Mac was at the cap of Simulators in use for as long as the lease waited.
export const fullMessage = (inUse: number, cap: number): string =>
  `This Mac already has ${inUse} of ${cap} Simulators in use, booted or leased, and none ended in time. Try again when a Session or Run that uses one ends.`;
