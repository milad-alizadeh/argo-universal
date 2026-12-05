import { allFree, type MachineLoad } from './simulator-pool-settings';

export interface CalmLimits {
  loadLimit: number;
  minFreeMemoryPercent: number;
}

// Whether this Mac's load and free memory are within the limits; a reading that cannot be had never holds a boot back.
export async function isCalm(
  machine: () => Promise<MachineLoad>,
  limits: CalmLimits,
): Promise<boolean> {
  const { load, freeMemoryPercent } = await machine().catch(() => ({
    load: 0,
    freeMemoryPercent: allFree,
  }));

  return (
    load <= limits.loadLimit && freeMemoryPercent >= limits.minFreeMemoryPercent
  );
}

interface GateSettings extends CalmLimits {
  // After a boot, how long the next one waits at most for the Mac to calm down.
  settleMs: number;
}

const pollMs = 2000;

// A short wait is checked this many times.
const checksPerSettle = 4;

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/*
 * A device that has finished booting keeps the Mac busy for a while with its own start-up work, so the next boot, a lease's or a
 * spare's, waits until the load average and free memory are within the limits again, for at most `settleMs` after the last boot.
 * The wait is only ever for another boot of this pool: the first boot goes ahead whatever the load.
 */
export class BootGate {
  private lastEnd = 0;

  public constructor(
    private readonly machine: () => Promise<MachineLoad>,
    private readonly settings: GateSettings,
  ) {}

  public async run(boot: () => Promise<void>): Promise<void> {
    const until = this.lastEnd + this.settings.settleMs;

    while (Date.now() < until && !(await this.calm()))
      await pause(Math.min(pollMs, this.settings.settleMs / checksPerSettle));

    try {
      await boot();
    } finally {
      this.lastEnd = Date.now();
    }
  }

  private calm(): Promise<boolean> {
    return isCalm(this.machine, this.settings);
  }
}
