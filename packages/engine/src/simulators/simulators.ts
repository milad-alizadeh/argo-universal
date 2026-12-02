import { EventEmitter, on } from 'node:events';
import { isDeepStrictEqual } from 'node:util';
import type {
  SimulatorControl,
  SimulatorDevice,
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import type { RunCheckout } from '../runs';
import { keepLinked } from './simulator-link';
import type {
  CheckoutApp,
  DeviceConnection,
  DevicePoint,
  SimulatorsInput,
} from './simulator-ports';
import {
  blamedRun,
  type DeviceStart,
  startApp,
  StartFailure,
  type StartStep,
  stepsAt,
} from './simulator-start';

const defaultSwipeMs = 300;

const checkoutKey = ({ projectId, checkoutPath }: RunCheckout): string =>
  JSON.stringify([projectId, checkoutPath]);

// What one Checkout's viewer is doing: the device it shows and what it is doing on it.
interface CheckoutSimulator {
  selected: string | null;
  build: 'installed' | 'metro' | null;
  phase: SimulatorPhase | null;
  control: SimulatorControl;
  connection: DeviceConnection | undefined;
  // Bumped whenever the viewer moves on, so a start or a reconnect that is still running stops.
  generation: number;
}

// A swipe's two points, which the App and an Agent both give as fractions of the screen.
interface Swipe {
  from: DevicePoint;
  to: DevicePoint;
  durationMs?: number;
}

const bootedFirst = (devices: SimulatorDevice[]): SimulatorDevice[] => [
  ...devices.filter(({ booted }) => booted),
  ...devices.filter(({ booted }) => !booted),
];

const toBase64 = (data: Uint8Array): string =>
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');

const refusal = (message: string): TRPCError =>
  new TRPCError({ code: 'CONFLICT', message });

const startingAt = (step: StartStep): SimulatorPhase => ({
  kind: 'starting',
  steps: stepsAt(step, Date.now()),
});

const failureOf = (error: StartFailure, app: CheckoutApp): SimulatorPhase => ({
  kind: 'failed',
  step: error.step,
  reason: error.message,
  runName: blamedRun(error.step, app),
});

/*
 * Each Checkout's Simulator on this Server Device (ADR-0070): one device shown at a time, started from an installed build or a
 * development build whose Metro is ready. Shutting a device down and stopping a Run never share a call.
 */
export class Simulators {
  private readonly events = new EventEmitter().setMaxListeners(0);
  private readonly checkouts = new Map<string, CheckoutSimulator>();

  public constructor(private readonly input: SimulatorsInput) {}

  public async status(checkout: RunCheckout): Promise<SimulatorStatus> {
    const app = await this.input.apps.find(checkout);
    const state = this.stateOf(checkout);

    return {
      available: app !== undefined,
      devices: bootedFirst(await this.input.host.list()),
      selected: state.selected,
      build: state.build,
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
  public async select(
    checkout: RunCheckout,
    { udid }: { udid?: string },
  ): Promise<void> {
    const state = this.stateOf(checkout);
    const app = await this.input.apps.find(checkout);

    if (!app) throw refusal('No app in this Checkout can open in a Simulator.');
    const device = await this.deviceToOpen(state, udid);
    const generation = this.moveOn(checkout, state);

    Object.assign(state, { selected: device, build: app.build });

    if (app.metro && !app.metro.ready)
      return this.show(checkout, state, {
        kind: 'metro-stopped',
        runName: app.metro.runName,
      });

    await this.start(checkout, state, { device, app, generation });
  }

  // Shuts the device down. The Checkout's Runs are not its business.
  public async shutdown(checkout: RunCheckout, udid: string): Promise<void> {
    const known = (await this.input.host.list()).some(
      (device) => device.udid === udid,
    );

    // Only a device `simctl` listed: `all` or an option-like value never reaches it.
    if (!known) throw refusal('That device is not an iOS Simulator here.');

    const state = this.stateOf(checkout);

    if (state.selected === udid) {
      this.moveOn(checkout, state);
      state.phase = null;
    }

    await this.input.host.shutdown(udid);
    this.changed(checkout);
  }

  // The Server is closing: every companion ends. The devices keep running.
  public close(): void {
    for (const state of this.checkouts.values()) {
      state.generation += 1;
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

    const created: CheckoutSimulator = {
      selected: null,
      build: null,
      phase: null,
      control: 'agent',
      connection: undefined,
      generation: 0,
    };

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
    state.connection?.close();
    state.connection = undefined;
    this.changed(checkout);

    return state.generation;
  }

  private async deviceToOpen(
    state: CheckoutSimulator,
    udid: string | undefined,
  ): Promise<string> {
    const devices = bootedFirst(await this.input.host.list());
    const named = devices.find((device) => device.udid === udid);
    const remembered = devices.find((device) => device.udid === state.selected);

    const chosen =
      named ??
      remembered ??
      devices.find(({ family }) => family === 'iphone') ??
      devices[0];

    if (!chosen) throw refusal('This Mac has no iOS Simulator devices.');

    return chosen.udid;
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

  // Each step shows while it runs; a failure names the step and, for a development build, the Run to read.
  private async start(
    checkout: RunCheckout,
    state: CheckoutSimulator,
    request: DeviceStart & { generation: number },
  ): Promise<void> {
    const current = (): boolean => state.generation === request.generation;

    try {
      const link = await startApp(this.input, request, (step) => {
        if (current()) this.show(checkout, state, startingAt(step));
      });

      if (!current()) return link.close();
      state.connection = link;
      this.show(checkout, state, { kind: 'live' });
      void this.keepLinked({ checkout, state, ...request }, link);
    } catch (error) {
      if (!(error instanceof StartFailure)) throw error;

      if (current()) this.show(checkout, state, failureOf(error, request.app));
    }
  }

  private keepLinked(
    {
      checkout,
      state,
      device,
      generation,
    }: DeviceStart & {
      checkout: RunCheckout;
      state: CheckoutSimulator;
      generation: number;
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
