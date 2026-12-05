import type { RunCheckout } from '../runs';
import {
  freeDevices,
  holderKey,
  nextPoolName,
  pickDevice,
  type PoolDevice,
  type PoolLimits,
  planPool,
  planSweep,
  type PoolRecord,
  type PoolTemplate,
  type SweepLimits,
} from './simulator-pool-plan';
import type { DevicePool } from './simulator-ports';

// What the pool asks of `simctl`, only ever about devices it lists or made.
export interface PoolHost {
  list: () => Promise<PoolDevice[]>;
  // The device type and runtime the pool makes; undefined when this Mac has no iOS runtime with an iPhone.
  template: () => Promise<PoolTemplate | undefined>;
  create: (name: string, template: PoolTemplate) => Promise<string>;
  // Starts the boot and returns; whoever opens the device waits for it.
  boot: (udid: string) => Promise<void>;
  shutdown: (udid: string) => Promise<void>;
  // Shuts the device down and deletes it.
  remove: (udid: string) => Promise<void>;
  // Leaves no app or data from the last holder: a booted device loses its user apps, a shut-down one is erased.
  clear: (device: PoolDevice) => Promise<void>;
}

// Where the pool keeps its devices and leases across Server restarts.
export interface PoolRegistry {
  read: () => Promise<PoolRecord>;
  write: (record: PoolRecord) => Promise<void>;
}

export interface PoolSettings extends PoolLimits, SweepLimits {
  // After this long with no lease in use, the free devices are shut down.
  coolMs: number;
  // How often the Engine sweeps the pool.
  sweepMs: number;
}

const minute = 60_000;

const hour = 60 * minute;

const sweepEvery = 300_000;

export const defaultPoolSettings: PoolSettings = {
  spares: 2,
  keep: 3,
  idleMs: 2 * hour,
  legacyAgeMs: 24 * hour,
  coolMs: hour,
  sweepMs: sweepEvery,
};

export interface PoolInput {
  host: PoolHost;
  registry: PoolRegistry;
  now?: () => number;
  settings?: Partial<PoolSettings>;
}

// Whether a Checkout's Simulator is starting, live or reconnecting, so its lease is in use.
export type InUse = (checkout: RunCheckout) => boolean;

const noOneBusy: InUse = () => false;

/*
 * The Simulator Pool (ADR-0074): devices the Engine made, each lent to at most one Checkout, cleared and returned when the lease
 * ends, with a few booted spares and nothing beyond a cap. Every change runs one at a time, since the Engine is the only process
 * that touches these devices.
 */
export class SimulatorPool implements DevicePool {
  private readonly settings: PoolSettings;
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();
  // When this Server last lent a device; spares are kept only once it has.
  private lentAt: number | undefined;

  public constructor(private readonly input: PoolInput) {
    this.settings = { ...defaultPoolSettings, ...input.settings };
    this.now = input.now ?? Date.now;
  }

  // The device this Checkout leases, lending or making one when it has none.
  public lease(checkout: RunCheckout): Promise<string> {
    return this.exclusive(async () => {
      const record = await this.read();
      const udid = await this.lend(record, checkout);

      this.lentAt = this.now();
      await this.input.registry.write(record);
      this.settle();

      return udid;
    });
  }

  // The device this Checkout leases, if any.
  public async leased(checkout: RunCheckout): Promise<string | undefined> {
    const key = holderKey(checkout);

    return (await this.read()).leases.find(
      (lease) => holderKey(lease.checkout) === key,
    )?.udid;
  }

  // The Checkout that leases a pool device, if any.
  public async holder(udid: string): Promise<RunCheckout | undefined> {
    return (await this.read()).leases.find((lease) => lease.udid === udid)
      ?.checkout;
  }

  public async owns(udid: string): Promise<boolean> {
    return (await this.read()).devices.some((device) => device.udid === udid);
  }

  // Ends the Checkout's lease: its device is cleared and goes back to the pool. Returns the device, if it had one.
  public release(checkout: RunCheckout): Promise<string | undefined> {
    return this.exclusive(async () => {
      const record = await this.read();
      const key = holderKey(checkout);

      const lease = record.leases.find(
        (held) => holderKey(held.checkout) === key,
      );

      if (!lease) return void 0;

      await this.endLeases(record, [lease.udid]);
      await this.input.registry.write(record);
      this.settle();

      return lease.udid;
    });
  }

  /*
   * Ends idle leases, forgets devices deleted elsewhere, deletes old hand-made `Argo …` devices and brings the free devices to
   * the plan. A lease in use counts as used now.
   */
  public sweep(busy: InUse = noOneBusy): Promise<void> {
    return this.exclusive(async () => {
      const record = await this.read();

      await this.tidy(record, busy);
      await this.input.registry.write(record);
      await this.reconcile(record);
      await this.input.registry.write(record);
    });
  }

  // Records the lease, of a device the Checkout holds, a free one or a new one, as used now.
  private async lend(
    record: PoolRecord,
    checkout: RunCheckout,
  ): Promise<string> {
    const template = await this.input.host.template();

    if (!template)
      throw new Error('This Mac has no iOS runtime with an iPhone Simulator.');

    const now = this.now();

    const pick = pickDevice(record, await this.input.host.list(), {
      checkout,
      template,
    });

    if (pick.kind === 'held') {
      for (const lease of record.leases)
        if (lease.udid === pick.udid) lease.usedAt = now;

      return pick.udid;
    }

    const udid =
      pick.kind === 'claim' ? pick.udid : await this.create(record, template);

    record.leases.push({ udid, checkout, leasedAt: now, usedAt: now });

    return udid;
  }

  private async tidy(record: PoolRecord, busy: InUse): Promise<void> {
    const listed = await this.input.host.list();
    const now = this.now();

    for (const lease of record.leases)
      if (busy(lease.checkout)) lease.usedAt = now;

    const plan = planSweep(record, listed, {
      now,
      busy,
      limits: this.settings,
    });

    const gone = new Set(plan.forget);

    record.devices = record.devices.filter(({ udid }) => !gone.has(udid));
    record.leases = record.leases.filter(({ udid }) => !gone.has(udid));

    await this.endLeases(
      record,
      plan.release.map(({ udid }) => udid),
      listed,
    );
    await Promise.all(
      plan.legacy.map((udid) =>
        this.input.host.remove(udid).catch(() => void 0),
      ),
    );
  }

  // Brings the free devices to the plan once the work under way is done. A failure leaves them for the next sweep.
  private settle(): void {
    void this.exclusive(async () => {
      const record = await this.read();

      await this.reconcile(record);
      await this.input.registry.write(record);
    }).catch(() => void 0);
  }

  private async endLeases(
    record: PoolRecord,
    udids: readonly string[],
    known?: readonly PoolDevice[],
  ): Promise<void> {
    if (udids.length === 0) return;

    const listed = known ?? (await this.input.host.list());
    const ending = new Set(udids);

    record.leases = record.leases.filter(({ udid }) => !ending.has(udid));

    // A device that cannot be cleared may still hold the last holder's data, so it is deleted instead.
    const clear = async (device: PoolDevice): Promise<void> => {
      await this.input.host.clear(device).catch(async () => {
        await this.input.host.remove(device.udid).catch(() => void 0);

        record.devices = record.devices.filter(
          ({ udid }) => udid !== device.udid,
        );
      });
    };

    await Promise.all(
      listed.flatMap((device) =>
        ending.has(device.udid) ? [clear(device)] : [],
      ),
    );
  }

  // Spares stay booted from the first lease since the Server started until no lease has been used for a while.
  private warm(record: PoolRecord): boolean {
    if (this.lentAt === undefined) return false;

    const lastUse = Math.max(
      this.lentAt,
      ...record.leases.map(({ usedAt }) => usedAt),
    );

    return this.now() - lastUse < this.settings.coolMs;
  }

  private async reconcile(record: PoolRecord): Promise<void> {
    const { host } = this.input;

    const [listed, template] = await Promise.all([
      host.list(),
      host.template(),
    ]);

    const plan = planPool(freeDevices(record, listed), {
      template,
      warm: this.warm(record),
      limits: this.settings,
    });

    // One device that fails leaves the others to their plan; the next sweep tries it again.
    const removed = new Set<string>();

    await Promise.all([
      ...plan.remove.map((udid) =>
        host.remove(udid).then(
          () => removed.add(udid),
          () => void 0,
        ),
      ),
      ...plan.shutdown.map((udid) => host.shutdown(udid).catch(() => void 0)),
      ...plan.boot.map((udid) => host.boot(udid).catch(() => void 0)),
    ]);

    record.devices = record.devices.filter(({ udid }) => !removed.has(udid));

    for (let made = 0; template && made < plan.create; made += 1) {
      const udid = await this.create(record, template);

      await host.boot(udid);
    }
  }

  private async create(
    record: PoolRecord,
    template: PoolTemplate,
  ): Promise<string> {
    const name = nextPoolName(record);
    const udid = await this.input.host.create(name, template);

    record.devices.push({ udid, name });

    // Recorded at once, so a crash before the lease is written never leaves a device the pool forgot it made.
    await this.input.registry.write(record);

    return udid;
  }

  private read(): Promise<PoolRecord> {
    return this.input.registry.read();
  }

  private exclusive<Done>(work: () => Promise<Done>): Promise<Done> {
    const next = this.queue.then(work, work);

    this.queue = next.catch(() => void 0);

    return next;
  }
}
