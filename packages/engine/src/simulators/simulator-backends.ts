import type {
  SimulatorBackend,
  SimulatorControl,
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorLease,
  SimulatorStatus,
} from '@repo/contracts';
import { SimulatorBackend as Backend } from '@repo/contracts';
import { z } from 'zod';
import type { RunCheckout } from '../runs';
import { peachInput } from './peach/peach-play';
import { PeachPool } from './peach/peach-pool';
import type { Peach } from './peach/peach-ports';
import { PrivateJson } from './private-json';
import type {
  DeviceConnection,
  DevicePoint,
  SimulatorsInput,
} from './simulator-ports';
import {
  checkoutKey,
  type PlayRequest,
  refusal,
  type Swipe,
} from './simulator-state';
import { Simulators } from './simulators';

export interface BackendsInput {
  // The Server's home, where the choices are kept.
  home: string;
  apple: SimulatorsInput;
  peach: Peach;
}

const howToUsePeach = (sim: string): string =>
  `The person chose Peach for this Checkout, so simctl and xcodebuild cannot use this device. Open the app with simulator.play, drive it with simulator.tap, simulator.swipe, simulator.type and simulator.home, and read it with \`peach describe --sim ${sim}\` or \`peach screenshot --sim ${sim}\`. Never open, drive or close a Peach simulator with its CLI.`;

const Choices = z.record(z.string(), Backend);

/*
 * Which Simulator Backend each Checkout uses, and the one way in to both (ADR-0085). Each backend is a `Simulators` over its
 * own devices, so the viewer, leases and input holder follow the same rules on either. A Checkout uses Apple's until the
 * person chooses, and the device it had is given back before the other can open one.
 */
export class SimulatorBackends {
  private readonly byBackend: Record<SimulatorBackend, Simulators>;
  private readonly peachPool: PeachPool;
  private readonly choices: Map<string, SimulatorBackend>;
  private readonly kept: PrivateJson<Record<string, SimulatorBackend>>;
  // Each watcher of a Checkout, told when its backend changes.
  private readonly watchers = new Map<string, Set<() => void>>();
  // Each Checkout giving its old device back, which its next device waits for.
  private readonly leaving = new Map<string, Promise<unknown>>();

  public constructor(private readonly input: BackendsInput) {
    this.peachPool = new PeachPool(input.peach);
    this.byBackend = {
      apple: new Simulators(input.apple),
      peach: new Simulators(
        peachInput(input.apple, input.peach, this.peachPool),
      ),
    };
    this.kept = new PrivateJson(input.home, 'choices.json', Choices);
    this.choices = new Map(Object.entries(this.kept.read() ?? {}));
  }

  public async useBackend(
    checkout: RunCheckout,
    backend: SimulatorBackend,
  ): Promise<void> {
    if (backend === 'peach' && !this.input.peach.installed())
      throw refusal('Peach is not installed on this Server Device.');

    const previous = this.backendOf(checkout);

    if (previous === backend) return;

    this.choices.set(checkoutKey(checkout), backend);

    const given = this.giveBack(checkout, { from: previous, to: backend });

    for (const moved of this.watchers.get(checkoutKey(checkout)) ?? []) moved();

    await Promise.all([
      given,
      this.kept.write(Object.fromEntries(this.choices)),
    ]);
  }

  public async status(checkout: RunCheckout): Promise<SimulatorStatus> {
    const simulators = this.current(checkout);

    return this.shown(checkout, await simulators.status(checkout));
  }

  public async *watch(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncGenerator<SimulatorStatus> {
    while (!signal.aborted) {
      const moved = new AbortController();

      yield* this.watchUntilMoved(checkout, signal, moved);

      if (!moved.signal.aborted) return;
    }
  }

  public frames(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncGenerator<SimulatorFrame> {
    return this.current(checkout).frames(checkout, signal);
  }

  public async select(
    checkout: RunCheckout,
    request: { udid?: string },
  ): Promise<void> {
    await this.leaving.get(checkoutKey(checkout));

    return this.current(checkout).select(checkout, request);
  }

  public async play(
    checkout: RunCheckout,
    request: PlayRequest,
  ): Promise<string | undefined> {
    await this.leaving.get(checkoutKey(checkout));

    return this.current(checkout).play(checkout, request);
  }

  public rebuildNative(checkout: RunCheckout): Promise<void> {
    return this.current(checkout).rebuildNative(checkout);
  }

  public shutdown(checkout: RunCheckout, udid: string): Promise<void> {
    return this.current(checkout).shutdown(checkout, udid);
  }

  public takeControl(checkout: RunCheckout): void {
    this.current(checkout).takeControl(checkout);
  }

  public handBack(checkout: RunCheckout): void {
    this.current(checkout).handBack(checkout);
  }

  public tap(
    checkout: RunCheckout,
    point: DevicePoint,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.current(checkout).tap(checkout, point, actor);
  }

  public swipe(
    checkout: RunCheckout,
    swipe: Swipe,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.current(checkout).swipe(checkout, swipe, actor);
  }

  public type(
    checkout: RunCheckout,
    text: string,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.current(checkout).type(checkout, text, actor);
  }

  public act(
    checkout: RunCheckout,
    actor: SimulatorControl,
    send: (link: DeviceConnection) => Promise<void>,
  ): Promise<SimulatorInputResult> {
    return this.current(checkout).act(checkout, actor, send);
  }

  // The Checkout's lease on the backend it uses. A lease ends on both, so nothing is left running on one it moved from.
  public readonly leases = {
    lease: async (checkout: RunCheckout): Promise<SimulatorLease> => {
      await this.leaving.get(checkoutKey(checkout));

      const udid = await this.current(checkout).leases.lease(checkout);
      const sim = this.peachPool.simOf(udid);

      return sim === undefined
        ? { udid }
        : { udid, peach: { sim, howToUse: howToUsePeach(sim) } };
    },
    release: async (checkout: RunCheckout): Promise<void> => {
      await Promise.all(
        this.all().map(({ leases }) => leases.release(checkout)),
      );
    },
    runStopped: async (checkout: RunCheckout, name: string): Promise<void> => {
      await Promise.all(
        this.all().map(({ leases }) => leases.runStopped(checkout, name)),
      );
    },
  };

  public async close(): Promise<void> {
    await Promise.all(this.all().map((simulators) => simulators.close()));
  }

  // Ends what the Checkout has on the backend it leaves, and takes who holds input along to the next one.
  private async giveBack(
    checkout: RunCheckout,
    { from, to }: Record<'from' | 'to', SimulatorBackend>,
  ): Promise<void> {
    const key = checkoutKey(checkout);
    const { control, left } = this.byBackend[from].leave(checkout);
    const given = Promise.all([this.leaving.get(key), left]);

    this.leaving.set(key, given);

    if (control === 'person') this.byBackend[to].takeControl(checkout);
    else this.byBackend[to].handBack(checkout);

    await given;

    if (this.leaving.get(key) === given) this.leaving.delete(key);
  }

  private async *watchUntilMoved(
    checkout: RunCheckout,
    signal: AbortSignal,
    moved: AbortController,
  ): AsyncGenerator<SimulatorStatus> {
    const stop = this.onMove(checkout, () => moved.abort());

    try {
      const statuses = this.current(checkout).watch(
        checkout,
        AbortSignal.any([signal, moved.signal]),
      );

      for await (const status of statuses)
        if (!moved.signal.aborted) yield this.shown(checkout, status);
    } finally {
      stop();
    }
  }

  private all(): Simulators[] {
    return Object.values(this.byBackend);
  }

  private backendOf(checkout: RunCheckout): SimulatorBackend {
    return this.choices.get(checkoutKey(checkout)) ?? 'apple';
  }

  private current(checkout: RunCheckout): Simulators {
    return this.byBackend[this.backendOf(checkout)];
  }

  // A Checkout on Peach always shows its Simulator, so the person can start a device or go back to Apple's.
  private shown(
    checkout: RunCheckout,
    status: SimulatorStatus,
  ): SimulatorStatus {
    const backend = this.backendOf(checkout);
    const choice = backend === 'peach' || this.input.peach.installed();

    return {
      ...status,
      available: status.available || backend === 'peach',
      backend,
      ...(choice && { backends: [...Backend.options] }),
    };
  }

  private onMove(checkout: RunCheckout, moved: () => void): () => void {
    const key = checkoutKey(checkout);
    const watchers = this.watchers.get(key) ?? new Set();

    this.watchers.set(key, watchers.add(moved));

    return () => {
      watchers.delete(moved);

      if (watchers.size === 0) this.watchers.delete(key);
    };
  }
}
