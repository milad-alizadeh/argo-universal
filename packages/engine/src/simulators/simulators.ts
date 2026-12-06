import { EventEmitter, on } from 'node:events';
import type {
  SimulatorControl,
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { openDevelopmentBuild, type BuildSurface } from './development-build';
import { chooseDevice } from './device-choice';
import { listDevices } from './device-use';
import { appRunsOf, DeviceOwners } from './play-choice';
import { SimulatorLeases } from './simulator-leases';
import { keepSimulatorLinked, stopWatchingLink } from './simulator-link';
import type {
  DeviceConnection,
  DevicePoint,
  SimulatorsInput,
} from './simulator-ports';
import { openingFailure, startApp } from './simulator-start';
import {
  changedStatuses,
  type CheckoutSimulator,
  checkoutKey,
  defaultSwipeMs,
  failureOf,
  isUsingDevice,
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
  public readonly leases: SimulatorLeases;

  public constructor(private readonly input: SimulatorsInput) {
    this.leases = new SimulatorLeases(input, this.checkouts, {
      moveOn: (state): number => this.moveOn(state),
      changed: (checkout): void => this.changed(checkout),
    });
  }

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
      appRuns: appRunsOf(app?.targets),
      available: app !== undefined,
      devices: await listDevices(this.input, checkout),
      selected: state.selected,
      build: state.build,
      appRun:
        app?.targets?.find(({ target }) => target.id === state.candidateId)
          ?.target.run.name ??
        app?.metro?.runName ??
        null,
      phase:
        state.reconnectAttempts === undefined
          ? state.phase
          : { kind: 'reconnecting', attempts: state.reconnectAttempts },
      streaming: state.connection !== undefined,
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
      yield* changedStatuses(() => this.status(checkout), changes);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      await changes.return?.();
    }
  }

  public async select(
    checkout: RunCheckout,
    { udid }: { udid?: string },
  ): Promise<void> {
    await this.open(checkout, { udid, play: false, rebuild: false });
  }

  public play(
    checkout: RunCheckout,
    request: PlayRequest,
  ): Promise<string | undefined> {
    return this.open(checkout, {
      ...request,
      play: true,
      rebuild: false,
    });
  }

  public async rebuildNative(checkout: RunCheckout): Promise<void> {
    const { selected } = this.stateOf(checkout);

    if (!selected) throw refusal('Open a device before rebuilding the app.');

    await this.open(checkout, { udid: selected, play: true, rebuild: true });
  }

  public async shutdown(checkout: RunCheckout, udid: string): Promise<void> {
    const known = (await this.input.host.list()).some(
      (device) => device.udid === udid,
    );

    // Only a device `simctl` listed: `all` or an option-like value never reaches it.
    if (!known) throw refusal('That device is not an iOS Simulator here.');

    const state = this.stateOf(checkout);

    if (
      state.selected !== udid ||
      (!state.connection && state.reconnectAttempts === undefined)
    )
      throw refusal('This Checkout has not opened that Simulator.');

    this.moveOn(state);
    state.phase = null;

    await this.input.host.shutdown(udid);
    this.changed(checkout);
  }

  // The Server is closing: every companion ends. The leased devices keep running; the pool's free ones shut down.
  public close(): Promise<void> {
    for (const state of this.checkouts.values()) {
      state.generation += 1;
      state.cancel.abort();
      stopWatchingLink(state);
    }

    return this.leases.close();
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

  public type(
    checkout: RunCheckout,
    text: string,
    actor: SimulatorControl,
  ): Promise<SimulatorInputResult> {
    return this.act(checkout, actor, (link) => link.type(text));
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
  ): string | undefined {
    state.phase = phase;
    this.changed(checkout);

    if (phase.kind === 'failed') return phase.reason;

    return phase.kind === 'metro-stopped'
      ? `${phase.runName} is stopped.`
      : undefined;
  }

  private setControl(checkout: RunCheckout, control: SimulatorControl): void {
    const state = this.stateOf(checkout);

    if (state.control === control) return;
    state.control = control;
    this.changed(checkout);
  }

  // Ends the link and whatever start or reconnect is under way. The device keeps running.
  private moveOn(state: CheckoutSimulator, keepConnection = false): number {
    state.generation += 1;
    state.cancel.abort();
    state.cancel = new AbortController();

    if (!keepConnection) stopWatchingLink(state);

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
    request: PlayRequest & {
      play: boolean;
      rebuild: boolean;
    },
  ): Promise<string | undefined> {
    const state = this.stateOf(checkout);
    const app = await this.input.apps.find(checkout);

    if (!app) throw refusal('No app in this Checkout can open in a Simulator.');

    const device = await chooseDevice(this.input, checkout, {
      named: request.udid,
      selected: state.selected,
    });

    const generation = this.moveOn(
      state,
      request.play &&
        state.selected === device &&
        state.connection !== undefined,
    );

    Object.assign(state, { selected: device, build: app.build });

    if (this.input.play && app.targets)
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

    return this.start(checkout, state, {
      device,
      generation,
      runName: app.metro?.runName ?? null,
      open: (progress) => startApp(this.input, { device, app }, progress),
    });
  }

  // Each step shows while it runs; a failure names the step and, for a development build, the Run to read.
  private async start(
    checkout: RunCheckout,
    state: CheckoutSimulator,
    request: Opening,
  ): Promise<string | undefined> {
    const current = (): boolean => state.generation === request.generation;

    if (
      [...this.checkouts.values()].some(
        (other) => other !== state && isUsingDevice(other, request.device),
      )
    )
      return this.show(checkout, state, takenDevice);

    const failure = await openingFailure(() =>
      request.open({
        connection: state.connection,
        began: (step, plan) => {
          if (current()) this.show(checkout, state, startingAt(step, plan));
        },
        linked: (link) => {
          if (!current()) return link.close();

          state.connection = link;
          this.changed(checkout);
          void keepSimulatorLinked(
            {
              input: this.input,
              state,
              device: request.device,
              onChange: () => this.changed(checkout),
            },
            link,
          );
        },
      }),
    );

    if (!current()) return;

    if (failure)
      return this.show(checkout, state, failureOf(failure, request.runName));

    return this.show(checkout, state, { kind: 'live' });
  }
}
