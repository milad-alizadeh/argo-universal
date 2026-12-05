import type { RunCheckout } from '../runs';
import { BootGate } from './boot-gate';
import { LeaseWaiters } from './lease-waiters';
import { clearEnded } from './pool-clear';
import { type PoolServers, shutDownLeft } from './pool-servers';
import { PoolSpares } from './pool-spares';
import {
  freeDevices,
  holderKey,
  crowding,
  nextPoolName,
  pickDevice,
  type PoolDevice,
  planPool,
  planSweep,
  recordLease,
  type PoolRecord,
  type PoolTemplate,
} from './simulator-pool-plan';
import {
  type MachineLoad,
  defaultPoolSettings,
  type PoolSettings,
} from './simulator-pool-settings';
import type { DevicePool } from './simulator-ports';

// What the pool asks of `simctl`, only ever about devices it lists or made.
export interface PoolHost {
  list: () => Promise<PoolDevice[]>;
  // The device type and runtime the pool makes; undefined when this Mac has no iOS runtime with an iPhone.
  template: () => Promise<PoolTemplate | undefined>;
  create: (name: string, template: PoolTemplate) => Promise<string>;
  // Boots the device and returns once it has finished booting, so the next boot does not pile on this one.
  boot: (udid: string) => Promise<void>;
  // How busy this Mac is: its 1-minute load average and the percentage of its memory that is free.
  machine: () => Promise<MachineLoad>;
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

export { defaultPoolSettings, type MachineLoad, type PoolSettings };

export interface PoolInput {
  host: PoolHost;
  registry: PoolRegistry;
  now?: () => number;
  settings?: Partial<PoolSettings>;
  // Other Servers on this Mac; without it no Server's leftovers are looked for.
  servers?: PoolServers;
}

// Whether a Checkout's Simulator is starting, live or reconnecting, so its lease is in use.
export type InUse = (checkout: RunCheckout) => boolean;

const noOneBusy: InUse = () => false;

// A lease waiting for a device looks again this often, since a Simulator elsewhere may have been shut down.
const recheckMs = 5000;

/*
 * The Simulator Pool (ADR-0074): devices the Engine made, each lent to at most one Checkout, cleared and returned when the lease
 * ends, with a shut-down spare and nothing beyond a cap. Every change runs one at a time, since the Engine is the only process
 * that touches these devices; so devices boot one at a time too, each until it is up. A lease boots its device whatever the load
 * and goes ahead of any spare; a spare boots only while this Mac is quiet.
 */
export class SimulatorPool implements DevicePool {
  private readonly settings: PoolSettings;
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();
  // When this Server last lent a device; spares are kept only once it has.
  private lentAt: number | undefined;
  // Leases being lent or waiting for a device; spares stand aside for them.
  private asking = 0;
  private readonly waiters = new LeaseWaiters();
  // The devices this pool booted, so it shuts down only those when the Server closes.
  private readonly booted = new Set<string>();
  private readonly gate: BootGate;
  private registered = false;

  public constructor(private readonly input: PoolInput) {
    this.settings = { ...defaultPoolSettings, ...input.settings };
    this.now = input.now ?? Date.now;
    this.gate = new BootGate(() => input.host.machine(), this.settings);
  }

  /*
   * The device this Checkout leases, lending or making one when it has none, and booted. At the cap of leased devices it waits,
   * outside the queue so a lease can end, and is refused with the reason once `leaseWaitMs` is up.
   */
  public async lease(checkout: RunCheckout): Promise<string> {
    this.asking += 1;

    try {
      return await this.untilLent(checkout);
    } finally {
      this.asking -= 1;
    }
  }

  private async untilLent(checkout: RunCheckout): Promise<string> {
    const giveUp = Date.now() + this.settings.leaseWaitMs;

    for (;;) {
      const attempt = await this.exclusive(() => this.tryLease(checkout));

      if ('udid' in attempt) return attempt.udid;

      const left = giveUp - Date.now();

      if (left <= 0) throw new Error(this.fullMessage(attempt.held));

      await this.waiters.wait(Math.min(left, recheckMs));
    }
  }

  private fullMessage(held: number): string {
    return `This Mac already has ${held} of ${this.settings.maxLeased} Simulators in use, booted or leased, and none ended in time. Try again when a Session or Run that uses one ends.`;
  }

  // One go at leasing: the device, booted, or how many are leased when that is the cap.
  private async tryLease(
    checkout: RunCheckout,
  ): Promise<{ udid: string } | { held: number }> {
    const record = await this.read();
    const lent = await this.lend(record, checkout);

    if ('held' in lent) return lent;

    this.lentAt = this.now();
    await this.bootLent(record, lent);
    this.settle();

    return { udid: lent.udid };
  }

  // Records the lease and boots the device. One that would not boot is not lent, nor does it hold a slot.
  private async bootLent(
    record: PoolRecord,
    { udid, cold }: { udid: string; cold: boolean },
  ): Promise<void> {
    try {
      await this.input.registry.write(record);

      if (cold) await this.boot(udid);
    } catch (error) {
      record.leases = record.leases.filter((lease) => lease.udid !== udid);
      await this.input.registry.write(record);

      throw error;
    }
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
      await this.reapDead(record);
      await this.reconcile(record);
      await this.input.registry.write(record);
    });
  }

  // The Server is closing: the free devices this pool booted shut down. Leased ones stay booted for the Checkouts that hold them.
  public close(): Promise<void> {
    return this.exclusive(async () => {
      const [record, listed] = await Promise.all([
        this.read(),
        this.input.host.list(),
      ]);

      await Promise.all(
        freeDevices(record, listed)
          .filter(({ udid, booted }) => booted && this.booted.has(udid))
          .map(({ udid }) =>
            this.input.host.shutdown(udid).catch(() => void 0),
          ),
      );
    });
  }

  private async reapDead(record: PoolRecord): Promise<void> {
    const { host, servers } = this.input;

    await servers
      ?.reap((udids) =>
        shutDownLeft(
          host,
          udids,
          new Set(record.devices.map((one) => one.udid)),
        ),
      )
      .catch(() => void 0);
  }

  // Records the lease, of a device the Checkout holds, a free one or a new one, as used now. At the cap it records nothing.
  private async lend(
    record: PoolRecord,
    checkout: RunCheckout,
  ): Promise<{ udid: string; cold: boolean } | { held: number }> {
    const template = await this.input.host.template();

    if (!template)
      throw new Error('This Mac has no iOS runtime with an iPhone Simulator.');

    const listed = await this.input.host.list();
    const pick = pickDevice(record, listed, { checkout, template });

    const crowded = crowding({
      record,
      listed,
      pick,
      cap: this.settings.maxLeased,
    });

    if (crowded !== undefined) return { held: crowded };

    const udid =
      pick.kind === 'create' ? await this.create(record, template) : pick.udid;

    recordLease(record, { udid, checkout, now: this.now() });

    return {
      udid,
      cold: !listed.some((one) => one.udid === udid && one.booted),
    };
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

    await clearEnded(this.input.host, record, { udids, known });
    this.waiters.wake();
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

    const spares = new PoolSpares({
      host,
      settings: this.settings,
      leaseWaiting: (): boolean => this.asking > 0,
      boot: (udid): Promise<void> => this.boot(udid),
      create: (made): Promise<string> => this.create(record, made),
    });

    await spares.apply(record, plan);
    await spares.boot(plan, template);
  }

  private async boot(udid: string): Promise<void> {
    await this.gate.run(() => this.input.host.boot(udid));
    this.booted.add(udid);
  }

  private async create(
    record: PoolRecord,
    template: PoolTemplate,
  ): Promise<string> {
    await this.register();

    const name = nextPoolName(record);
    const udid = await this.input.host.create(name, template);

    record.devices.push({ udid, name });

    // Recorded at once, so a crash before the lease is written never leaves a device the pool forgot it made.
    await this.input.registry.write(record);

    return udid;
  }

  // Lists this Server with the others on this Mac once it makes its first device.
  private async register(): Promise<void> {
    if (this.registered) return;

    this.registered = true;
    await this.input.servers?.register().catch(() => void 0);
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
