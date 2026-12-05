import type { PoolHost } from './simulator-pool';
import {
  bootedCount,
  type PoolPlan,
  type PoolRecord,
  type PoolTemplate,
} from './simulator-pool-plan';
import type { PoolSettings } from './simulator-pool-settings';

const allFree = 100;

interface SparesInput {
  host: PoolHost;
  settings: PoolSettings;
  // Whether a lease is being lent or waits; spares stand aside for it.
  leaseWaiting: () => boolean;
  boot: (udid: string) => Promise<void>;
  create: (template: PoolTemplate) => Promise<string>;
}

// Brings the free devices to the plan (ADR-0074), booting spares only one at a time and only while the Mac is quiet.
export class PoolSpares {
  public constructor(private readonly input: SparesInput) {}

  // Deletes and shuts down what the plan says. One device that fails leaves the others to their plan; the next sweep tries it again.
  public async apply(record: PoolRecord, plan: PoolPlan): Promise<void> {
    const { host } = this.input;
    const removed = new Set<string>();

    await Promise.all([
      ...plan.remove.map((udid) =>
        host.remove(udid).then(
          () => removed.add(udid),
          () => void 0,
        ),
      ),
      ...plan.shutdown.map((udid) => host.shutdown(udid).catch(() => void 0)),
    ]);

    record.devices = record.devices.filter(({ udid }) => !removed.has(udid));
  }

  // Booting is what loads the Mac, so spares boot one at a time, each up before the next, and only while the Mac is quiet.
  public async boot(
    plan: PoolPlan,
    template: PoolTemplate | undefined,
  ): Promise<void> {
    const { boot, create, settings } = this.input;

    for (const udid of plan.boot) {
      if (!(await this.quiet())) return;

      await boot(udid).catch(() => void 0);
    }

    const booting = settings.spareState === 'booted';

    for (let made = 0; template && made < plan.create; made += 1) {
      if (booting && !(await this.quiet())) return;

      const udid = await create(template);

      if (booting) await boot(udid).catch(() => void 0);
    }
  }

  /*
   * Whether a spare may boot now: no lease is waiting, this Mac's load and free memory are within the limits, and the Simulators
   * booted on it, whoever booted them, are fewer than the cap.
   */
  private async quiet(): Promise<boolean> {
    const { host, leaseWaiting, settings } = this.input;

    if (leaseWaiting()) return false;

    const { load, freeMemoryPercent } = await host
      .machine()
      .catch(() => ({ load: 0, freeMemoryPercent: allFree }));

    const booted = bootedCount(await host.list());

    return (
      load <= settings.loadLimit &&
      freeMemoryPercent >= settings.minFreeMemoryPercent &&
      booted < settings.maxLeased
    );
  }
}
