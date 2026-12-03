import { EventEmitter, on } from 'node:events';
import { isDeepStrictEqual } from 'node:util';
import type {
  SimulatorControl,
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { openDevelopmentBuild, type BuildSurface } from './development-build';
import { DeviceOwners } from './play-choice';
import { keepLinked } from './simulator-link';
import type {
  DeviceConnection,
  DevicePoint,
  SimulatorsInput,
} from './simulator-ports';
import { startApp, StartFailure } from './simulator-start';
import {
  bootedFirst,
  type CheckoutSimulator,
  checkoutKey,
  defaultSwipeMs,
  deviceToOpen,
  failureOf,
  newCheckoutSimulator,
  type Opening,
  type PlayRequest,
  refusal,
  startingAt,
  takenDevice,
  type Swipe,
  toBase64,
} from './simulator-state';

/*
 * Each Checkout's Simulator on this Server Device (ADR-0070): one device shown at a time, started from an installed build or a
 * development build whose Metro is ready. Shutting a device down and stopping a Run never share a call.
 */
export class Simulators {
  private readonly events = new EventEmitter().setMaxListeners(0);
  private readonly checkouts = new Map<string, CheckoutSimulator>();
  // Which Checkout last opened an app on a device, so another never takes or overwrites it while it shows.
  private readonly owners = new DeviceOwners();

  public constructor(private readonly input: SimulatorsInput) {}

  // What the development build's opening needs of this class: its state, its owners and the two ways to draw and start.
  private get surface(): BuildSurface {
    return {
      input: this.input,
      owners: this.owners,
      checkouts: this.checkouts,
      show: (checkout, state, phase) => this.show(checkout, state, phase),
      start: (checkout, state, opening) => this.start(checkout, state, opening),
    };
  }

  public async status(checkout: RunCheckout): Promise<SimulatorStatus> {
    const app = await this.input.apps.find(checkout);
    const state = this.stateOf(checkout);

    return {
      available: app !== undefined,
      devices: bootedFirst(await this.input.host.list()),
      selected: state.selected,
      build: state.build,
      appRun: app?.metro?.runName ?? null,
      phase: state.phase,
      control: state.control,
    };
  }

  public async *watch(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncGenerator<SimulatorStatus> {
    if (signal.aborted) return;
    const changes = on(this.events, checkoutKey(checkout), { signal });

    try {
      yield* this.changedStatuses(checkout, changes);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      await changes.return?.();
    }
  }

  // Opens a device for the Checkout: the one named, else the last one shown, else the first booted iPhone.
  public select(
    checkout: RunCheckout,
    { udid }: { udid?: string },
  ): Promise<void> {
    return this.open(checkout, { udid, play: false, rebuild: false });
  }

  // Starts or reuses the Checkout's Metro Run and opens the app on a device, building the native app only when it must.
  public play(checkout: RunCheckout, request: PlayRequest): Promise<void> {
    return this.open(checkout, { ...request, play: true, rebuild: false });
  }

  // Builds the native app again on the open device, then opens it on this Checkout's Metro.
  public rebuildNative(checkout: RunCheckout): Promise<void> {
    const { selected } = this.stateOf(checkout);

    if (!selected) throw refusal('Open a device before rebuilding the app.');

    return this.open(checkout, { udid: selected, play: true, rebuild: true });
  }

  // Shuts the device down. The Checkout's Runs are not its business.
  public async shutdown(checkout: RunCheckout, udid: string): Promise<void> {
    const known = (await this.input.host.list()).some(
      (device) => device.udid === udid,
    );

    // Only a device `simctl` listed: `all` or an option-like value never reaches it.
    if (!known) throw refusal('That device is not an iOS Simulator here.');

    const state = this.stateOf(checkout);

    if (
      state.selected !== udid ||
      (state.phase?.kind !== 'live' && state.phase?.kind !== 'reconnecting')
    )
      throw refusal('This Checkout has not opened that Simulator.');

    this.moveOn(checkout, state);
    state.phase = null;

    await this.input.host.shutdown(udid);
    this.changed(checkout);
  }

  // The Server is closing: every companion ends. The devices keep running.
  public close(): void {
    for (const state of this.checkouts.values()) {
      state.generation += 1;
      state.cancel.abort();
      state.connection?.close();
      state.connection = undefined;
    }
  }

  public takeControl(checkout: RunCheckout): void {
    this.setControl(checkout, 'person');
  }

  public handBack(checkout: RunCheckout): void {
    this.setControl(checkout, 'agent');
  }

  public tap(
    checkout: RunCheckout,
    point: DevicePoint,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.act(checkout, actor, (link) => link.tap(point));
  }

  public swipe(
    checkout: RunCheckout,
    { from, to, durationMs = defaultSwipeMs }: Swipe,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.act(checkout, actor, (link) =>
      link.swipe(from, to, durationMs),
    );
  }

  // Video for one viewer, from a keyframe. It ends when the link does; the viewer asks again once the preview is live.
  public async *frames(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncGenerator<SimulatorFrame> {
    const link = this.stateOf(checkout).connection;

    if (!link) return;

    for await (const { keyframe, data } of link.frames(signal)) {
      yield { ...link.size, keyframe, data: toBase64(data) };
    }
  }

  private async *changedStatuses(
    checkout: RunCheckout,
    changes: AsyncIterable<unknown>,
  ): AsyncGenerator<SimulatorStatus> {
    let previous = await this.status(checkout);
    yield previous;

    for await (const _ of changes) {
      const status = await this.status(checkout);

      if (isDeepStrictEqual(previous, status)) continue;
      previous = status;
      yield status;
    }
  }

  private stateOf(checkout: RunCheckout): CheckoutSimulator {
    const key = checkoutKey(checkout);
    const known = this.checkouts.get(key);

    if (known) return known;

    const created = newCheckoutSimulator();

    this.checkouts.set(key, created);

    return created;
  }

  private changed(checkout: RunCheckout): void {
    this.events.emit(checkoutKey(checkout));
  }

  private show(
    checkout: RunCheckout,
    state: CheckoutSimulator,
    phase: SimulatorPhase,
  ): void {
    state.phase = phase;
    this.changed(checkout);
  }

  private setControl(checkout: RunCheckout, control: SimulatorControl): void {
    const state = this.stateOf(checkout);

    if (state.control === control) return;
    state.control = control;
    this.changed(checkout);
  }

  // Ends the link and whatever start or reconnect is under way. The device keeps running.
  private moveOn(checkout: RunCheckout, state: CheckoutSimulator): number {
    state.generation += 1;
    state.cancel.abort();
    state.cancel = new AbortController();
    state.connection?.close();
    state.connection = undefined;
    this.changed(checkout);

    return state.generation;
  }

  private async act(
    checkout: RunCheckout,
    actor: SimulatorControl,
    send: (link: DeviceConnection) => Promise<void>,
  ): Promise<SimulatorInputResult> {
    const state = this.stateOf(checkout);

    if (actor === 'agent' && state.control === 'person')
      return { accepted: false, control: 'person' };

    const link = state.connection;

    if (!link) throw refusal('The Simulator is not open.');

    if (actor === 'person') this.setControl(checkout, 'person');

    await send(link);

    return { accepted: true, control: state.control };
  }

  private async open(
    checkout: RunCheckout,
    request: PlayRequest & { play: boolean; rebuild: boolean },
  ): Promise<void> {
    const state = this.stateOf(checkout);
    const app = await this.input.apps.find(checkout);

    if (!app) throw refusal('No app in this Checkout can open in a Simulator.');

    const device = deviceToOpen(await this.input.host.list(), {
      remembered: state.selected,
      named: request.udid,
    });

    const generation = this.moveOn(checkout, state);

    Object.assign(state, { selected: device, build: app.build });

    const play = this.input.play;

    if (play && app.targets)
      return openDevelopmentBuild(this.surface, {
        checkout,
        state,
        targets: app.targets,
        request: { ...request, device, generation },
      });

    if (app.metro && !app.metro.ready)
      return this.show(checkout, state, {
        kind: 'metro-stopped',
        runName: app.metro.runName,
      });

    await this.start(checkout, state, {
      device,
      generation,
      runName: app.metro?.runName ?? null,
      open: (began) => startApp(this.input, { device, app }, began),
    });
  }

  // Each step shows while it runs; a failure names the step and, for a development build, the Run to read.
  private async start(
    checkout: RunCheckout,
    state: CheckoutSimulator,
    request: Opening,
  ): Promise<void> {
    const current = (): boolean => state.generation === request.generation;

    if (this.deviceInUse(state, request.device))
      return this.show(checkout, state, takenDevice);

    try {
      const link = await request.open((step, plan) => {
        if (current()) this.show(checkout, state, startingAt(step, plan));
      });

      if (!current()) return link.close();
      state.connection = link;
      this.show(checkout, state, { kind: 'live' });
      void this.keepLinked({ checkout, state, ...request }, link);
    } catch (error) {
      if (!(error instanceof StartFailure)) throw error;

      if (current())
        this.show(checkout, state, failureOf(error, request.runName));
    }
  }

  private deviceInUse(state: CheckoutSimulator, device: string): boolean {
    return [...this.checkouts.values()].some(
      (other) =>
        other !== state &&
        other.selected === device &&
        (other.phase?.kind === 'starting' ||
          other.phase?.kind === 'live' ||
          other.phase?.kind === 'reconnecting'),
    );
  }

  private keepLinked(
    {
      checkout,
      state,
      device,
      generation,
    }: Opening & {
      checkout: RunCheckout;
      state: CheckoutSimulator;
    },
    link: DeviceConnection,
  ): Promise<void> {
    return keepLinked(
      {
        device,
        companions: this.input.companions,
        retryMs: this.input.retryMs,
        current: () => state.generation === generation,
        lost: (attempts) => {
          state.connection = undefined;
          this.show(checkout, state, { kind: 'reconnecting', attempts });
        },
        regained: (next) => {
          state.connection = next;
          this.show(checkout, state, { kind: 'live' });
        },
      },
      link,
    );
  }
}
