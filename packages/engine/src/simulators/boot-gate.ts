import type { MachineLoad } from './simulator-pool-settings';

interface GateSettings {
  loadLimit: number;
  minFreeMemoryPercent: number;
  // After a boot, how long the next one waits at most for the Mac to calm down.
  settleMs: number;
}

const pollMs = 2000;

// A short wait is checked a few times, not once.
const quarters = 4;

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
      await pause(Math.min(pollMs, this.settings.settleMs / quarters));

    try {
      await boot();
    } finally {
      this.lastEnd = Date.now();
    }
  }

  private async calm(): Promise<boolean> {
    const { load, freeMemoryPercent } = await this.machine().catch(() => ({
      load: 0,
      freeMemoryPercent: 100,
    }));

    return (
      load <= this.settings.loadLimit &&
      freeMemoryPercent >= this.settings.minFreeMemoryPercent
    );
  }
}
