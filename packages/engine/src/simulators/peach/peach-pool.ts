import { createHash } from 'node:crypto';
import type { SimulatorDevice } from '@repo/contracts';
import type { RunCheckout } from '../../runs';
import { holderKey } from '../simulator-pool-plan';
import { defaultPoolSettings } from '../simulator-pool-settings';
import type {
  DeviceCompanions,
  DevicePool,
  LeaseUse,
  SimulatorHost,
} from '../simulator-ports';
import { connectPeach } from './peach-link';
import type { Peach, PeachSim } from './peach-ports';

const devicePrefix = 'peach-';

const idLength = 12;

// A Checkout has one Peach device, so its id comes from the Checkout and stays the same between leases.
const deviceId = (checkout: RunCheckout): string =>
  devicePrefix +
  createHash('sha256')
    .update(holderKey(checkout))
    .digest('hex')
    .slice(0, idLength);

interface PeachDevice {
  udid: string;
  checkout: RunCheckout;
  usedAt: number;
  running?: PeachSim;
  // Gives up the start under way.
  starting?: AbortController;
}

const { maxLeased, activeMs, idleMs } = defaultPoolSettings;

const fullMessage = `This Mac has ${maxLeased} Peach Simulators in use and allows ${maxLeased}. Wait a few minutes, then call simulator.lease again: a lease nobody uses is taken over then, so do not ask the person about Simulators.`;

const notOurs = (): Error =>
  new Error('This Checkout no longer leases that Peach Simulator.');

/*
 * The Peach simulators this Server runs, lent as the Simulator Pool lends Apple's (ADR-0074): one to a Checkout, given back
 * when its Session is archived, its app Run stops or it sits idle. Peach's own list also holds the person's and other tools'
 * simulators; Argo touches only those it opened.
 */
export class PeachPool implements DevicePool {
  private readonly devices = new Map<string, PeachDevice>();
  // One simulator starts at a time, as each is a whole browser.
  private starting: Promise<unknown> = Promise.resolve();
  private use: LeaseUse | undefined;
  private closed = false;

  public constructor(private readonly peach: Peach) {}

  public readonly host: SimulatorHost = {
    list: async () => [...this.devices.values()].map(shownDevice),
    boot: (udid) => this.boot(udid),
    shutdown: (udid) => this.shutdown(udid),
    launchApp: async () => {
      throw new Error('Peach opens an app from its Metro.');
    },
  };

  public readonly companions: DeviceCompanions = {
    connect: async (udid) => {
      const running = this.devices.get(udid)?.running;

      if (!running) throw new Error('The Peach simulator is not running.');

      return connectPeach(this.peach, running);
    },
  };

  // Peach's id for a device, for its own commands.
  public simOf(udid: string): string | undefined {
    return this.devices.get(udid)?.running?.sim;
  }

  public async lease(checkout: RunCheckout): Promise<string> {
    if (this.closed) throw new Error('The Server is closing.');

    const udid = deviceId(checkout);
    const held = this.devices.get(udid);

    if (held) {
      held.usedAt = Date.now();

      return udid;
    }

    await this.place({ udid, checkout, usedAt: Date.now() });

    return udid;
  }

  public async leased(checkout: RunCheckout): Promise<string | undefined> {
    return this.devices.get(deviceId(checkout))?.udid;
  }

  public async holder(udid: string): Promise<RunCheckout | undefined> {
    return this.devices.get(udid)?.checkout;
  }

  public async owns(udid: string): Promise<boolean> {
    return udid.startsWith(devicePrefix);
  }

  public async release(checkout: RunCheckout): Promise<string | undefined> {
    const device = this.devices.get(deviceId(checkout));

    if (!device) return undefined;

    this.devices.delete(device.udid);
    await this.stop(device);

    return device.udid;
  }

  public observe(use: LeaseUse): void {
    this.use = use;
  }

  public async sweep(): Promise<void> {
    const now = Date.now();

    for (const device of this.devices.values()) {
      if (this.use?.busy(device.checkout)) device.usedAt = now;

      if (
        now - device.usedAt >= idleMs ||
        this.use?.inSession(device.checkout) === false
      )
        await this.end(device);
      else if (device.running)
        await this.peach.claim(device.running.sim).catch(() => void 0);
    }
  }

  public async close(): Promise<void> {
    const devices = [...this.devices.values()];

    this.closed = true;
    this.devices.clear();
    await Promise.all(devices.map((device) => this.stop(device)));
    await this.starting;
  }

  // The place changes hands before the old device closes, so Checkouts that ask together never share it.
  private async place(device: PeachDevice): Promise<void> {
    const stalest =
      this.devices.size >= maxLeased ? this.leftAlone() : undefined;

    const ended = stalest && this.end(stalest);

    this.devices.set(device.udid, device);
    await ended;
  }

  // At the cap, a lease no open Session uses goes to the Checkout that asks, else the stalest one left alone (ADR-0074).
  private leftAlone(): PeachDevice {
    const now = Date.now();
    const devices = [...this.devices.values()];

    const orphan = devices.find(
      ({ checkout }) => this.use?.inSession(checkout) === false,
    );

    if (orphan) return orphan;

    const [stalest] = devices
      .filter(
        ({ checkout, usedAt }) =>
          !this.use?.busy(checkout) && now - usedAt >= activeMs,
      )
      .sort((a, b) => a.usedAt - b.usedAt);

    if (!stalest) throw new Error(fullMessage);

    return stalest;
  }

  private async end(device: PeachDevice): Promise<void> {
    this.use?.ended(device.checkout, device.udid);
    this.devices.delete(device.udid);
    await this.stop(device).catch(() => void 0);
  }

  private boot(udid: string): Promise<void> {
    const booting = this.starting
      .catch(() => void 0)
      .then(() => this.start(udid));

    this.starting = booting.catch(() => void 0);

    return booting;
  }

  private async start(udid: string): Promise<void> {
    const device = this.devices.get(udid);

    if (!device) throw notOurs();

    if (device.running) return;

    const running = await this.opened(device);

    device.running = running;
    // One that ended unasked took its app with it, so its viewer lets it go and can start another.
    void running.closed.then(() => {
      if (device.running !== running) return;

      device.running = undefined;
      void this.end(device);
    });
  }

  // A simulator for the device, unless its lease ended while that started: nobody would ever close it.
  private async opened(device: PeachDevice): Promise<PeachSim> {
    const lent = (): boolean => this.devices.get(device.udid) === device;

    device.starting = new AbortController();

    try {
      const running = await this.peach.open(device.starting.signal);

      if (lent()) return running;

      await running.close();
    } catch (error) {
      if (lent()) throw error;
    }

    throw notOurs();
  }

  private async shutdown(udid: string): Promise<void> {
    const device = this.devices.get(udid);

    if (device) await this.stop(device);
  }

  private async stop(device: PeachDevice): Promise<void> {
    const { running, starting } = device;

    starting?.abort();

    if (!running) return;

    device.running = undefined;
    await running.close();
  }
}

const shownDevice = ({ udid, running }: PeachDevice): SimulatorDevice => ({
  udid,
  name: 'Peach iPhone 16',
  family: 'iphone',
  booted: running !== undefined,
});
