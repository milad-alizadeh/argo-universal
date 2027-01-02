import type { RunCheckout } from '../runs';
import type { SimulatorsInput } from './simulator-ports';
import {
  type CheckoutSimulator,
  checkoutKey,
  isInUse,
  isUsingDevice,
  movedAway,
  refusal,
} from './simulator-state';

// Long enough that a short-lived Server, such as a test's, ends before it sweeps.
const firstSweepMs = 30_000;

// How the Simulators open and end a Checkout's viewer: its link and start end, and it is redrawn.
interface Viewer {
  moveOn: (state: CheckoutSimulator) => void;
  changed: (checkout: RunCheckout) => void;
  open: (checkout: RunCheckout, udid: string) => Promise<void>;
}

type LeaseInput = Pick<
  SimulatorsInput,
  'pool' | 'sweepMs' | 'apps' | 'host' | 'sessions'
>;

/*
 * Each Checkout's lease of a Simulator Pool device (ADR-0074): lent on request, ended when the Session is archived, its app
 * Run stops or it sits idle, and swept on a timer. Without a pool there is nothing to lease or end.
 */
export class SimulatorLeases {
  // Cleared when the Server closes.
  private readonly stopTimers: (() => void)[] = [];

  public constructor(
    private readonly input: LeaseInput,
    private readonly viewers: ReadonlyMap<string, CheckoutSimulator>,
    private readonly viewer: Viewer,
  ) {
    const { pool, sweepMs } = input;

    pool?.observe?.({
      busy: (checkout) => this.inUse(checkout),
      inSession: (checkout) => this.inSession(checkout),
      ended: (checkout, udid) => this.letGo(checkout, udid),
    });

    if (!pool || !sweepMs) return;

    // The first sweep, soon after the Server starts, clears what earlier Servers and hand-made devices left.
    const first = setTimeout(() => void this.sweep(), firstSweepMs);
    const periodic = setInterval(() => void this.sweep(), sweepMs);

    this.stopTimers.push(
      () => clearTimeout(first),
      () => clearInterval(periodic),
    );
  }

  /*
   * The pool device this Checkout leases, lent now when it has none and booted. The viewer opens it too, so the person
   * sees what the Agent drives; the UDID returns once the device is booted, not once the viewer is live.
   */
  public async lease(checkout: RunCheckout): Promise<string> {
    const { pool } = this.input;

    if (!pool) throw refusal('This Server has no Simulator Pool.');

    const departures = this.departuresOf(checkout);

    // Booted before it is handed out, so simctl and xcodebuild find it ready.
    const udid = await pool.lease(checkout).catch((error: Error) => {
      throw refusal(error.message);
    });

    if (this.hasLeft(checkout, departures)) return this.giveBack(checkout);

    await this.input.host.boot(udid).catch((error: Error) => {
      throw refusal(error.message);
    });

    // Nothing may run between this look and the viewer's opening, or a change of backend in between goes unseen.
    if (this.hasLeft(checkout, departures)) return this.giveBack(checkout);

    const state = this.viewers.get(checkoutKey(checkout));

    if (!state || !isUsingDevice(state, udid))
      void this.viewer.open(checkout, udid).catch(() => void 0);

    return udid;
  }

  // A Checkout that moved to the other backend while its lease was lent or booted gives it back.
  private async giveBack(checkout: RunCheckout): Promise<never> {
    await this.release(checkout);

    throw movedAway();
  }

  private hasLeft(checkout: RunCheckout, departures: number): boolean {
    return this.departuresOf(checkout) !== departures;
  }

  private departuresOf(checkout: RunCheckout): number {
    return this.viewers.get(checkoutKey(checkout))?.departures ?? 0;
  }

  // Whether the Checkout has a device: one its viewer opened, or a pool device it leases.
  public async hasDevice(checkout: RunCheckout): Promise<boolean> {
    if (this.viewers.get(checkoutKey(checkout))?.selected) return true;

    const leased = await this.input.pool?.leased(checkout).catch(() => void 0);

    return leased !== undefined;
  }

  // Ends the Checkout's lease: its viewer closes and the device is cleared and goes back to the pool. It never throws.
  public async release(checkout: RunCheckout): Promise<void> {
    const { pool } = this.input;

    if (!pool) return;

    const leased = await pool.leased(checkout).catch(() => void 0);

    if (leased === undefined) return;

    this.letGo(checkout, leased);

    // A failed release keeps the lease, which the next sweep ends.
    await pool.release(checkout).catch(() => void 0);
  }

  // The Checkout's viewer closes the device its ended lease held, if it shows it.
  private letGo(checkout: RunCheckout, udid: string): void {
    const state = this.viewers.get(checkoutKey(checkout));

    if (!state || state.selected !== udid) return;

    this.viewer.moveOn(state);
    Object.assign(state, { selected: null, phase: null });
    this.viewer.changed(checkout);
  }

  // A stopped Run that serves the Checkout's app ends the Checkout's lease.
  public async runStopped(checkout: RunCheckout, name: string): Promise<void> {
    if (!this.input.pool) return;

    const app = await this.input.apps.find(checkout).catch(() => void 0);

    const serves =
      app?.metro?.runName === name ||
      app?.targets?.some(({ target }) => target.run.name === name);

    if (serves) await this.release(checkout);
  }

  /*
   * Idle leases end, and those of Checkouts no open Session uses any more, as after a Session was archived while the Server was
   * down; the pool settles. A Checkout whose Simulator is in use keeps its lease.
   */
  public async sweep(): Promise<void> {
    await this.input.pool?.sweep().catch(() => void 0);
  }

  // Whether an open Session still uses the Checkout; without a way to tell, it does.
  private inSession(checkout: RunCheckout): boolean {
    return this.input.sessions?.hasOpen(checkout) ?? true;
  }

  // Whether the Checkout's Simulator is watched, starting or was just driven; a link that is merely up is idle.
  private inUse(checkout: RunCheckout): boolean {
    const state = this.viewers.get(checkoutKey(checkout));

    return state !== undefined && isInUse(state, Date.now());
  }

  // Stops the sweeps and shuts down the free devices the pool booted; the leased ones keep running.
  public async close(): Promise<void> {
    for (const stop of this.stopTimers) stop();

    await this.input.pool?.close?.().catch(() => void 0);
  }
}
