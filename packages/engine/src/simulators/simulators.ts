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
import { chooseUnlessMoved } from './device-choice';
import { isOutside, listDevices } from './device-use';
import { appRunOf, appRunsOf, DeviceOwners } from './play-choice';
import { SimulatorLeases } from './simulator-leases';
import { endLink, keepSimulatorLinked } from './simulator-link';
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
  type Departure,
  failureOf,
  isUsingDevice,
  newCheckoutSimulator,
  type Opening,
  type DeviceRequest,
  type PlayRequest,
  refusal,
  sendInput,
  shownPhase,
  startingAt,
  takenDevice,
  type Swipe,
  framesOf,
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
      open: (checkout, udid): Promise<void> => this.select(checkout, { udid }),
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
      available: app !== undefined || (await this.leases.hasDevice(checkout)),
      devices: await listDevices(this.input, checkout),
      selected: state.selected,
      build: state.build,
      appRun: appRunOf(app, state.candidateId),
      phase: shownPhase(state),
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
    return this.open(checkout, { ...request, play: true, rebuild: false });
  }

  public async rebuildNative(checkout: RunCheckout): Promise<void> {
    const { selected } = this.stateOf(checkout);

    if (!selected) throw refusal('Open a device before rebuilding the app.');

    await this.open(checkout, { udid: selected, play: true, rebuild: true });
  }

  /*
   * Shuts a device down, which is never a Run's Stop. The viewer's own device, and an Outside Simulator, which a person shuts
   * down to make room for a lease at the Mac's cap (ADR-0074). Argo never shuts one down by itself.
   */
  public async shutdown(checkout: RunCheckout, udid: string): Promise<void> {
    const device = (await this.input.host.list()).find(
      (one) => one.udid === udid,
    );

    // Only a device `simctl` listed: `all` or an option-like value never reaches it.
    if (!device) throw refusal('That device is not an iOS Simulator here.');

    const state = this.stateOf(checkout);

    const shown =
      state.selected === udid &&
      (state.connection !== undefined || state.reconnectAttempts !== undefined);

    // Without a pool nothing is an Outside Simulator, so only the viewer's own device shuts down.
    if (!shown && !(await isOutside(this.input.pool, device)))
      throw refusal('This Checkout has not opened that Simulator.');

    if (shown) {
      this.moveOn(state);
      state.phase = null;
    }

    await this.input.host.shutdown(udid);
    this.changed(checkout);
  }

  // The Server is closing: every companion ends. The leased devices keep running; the pool's free ones shut down.
  public close(): Promise<void> {
    for (const state of this.checkouts.values()) endLink(state);

    return this.leases.close();
  }

  /*
   * The Checkout moves to the other Simulator Backend: its viewer closes, a start under way stops and its lease ends. A
   * person's own device keeps running, as it does when the viewer switches devices. Says who held input, which goes along.
   */
  public leave(checkout: RunCheckout): Departure {
    const state = this.stateOf(checkout);

    state.departures += 1;
    this.moveOn(state);
    Object.assign(state, { selected: null, build: null, phase: null });
    this.changed(checkout);

    return { control: state.control, left: this.leases.release(checkout) };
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

  // One input from an actor: an Agent's is refused while a person holds input, and a person's takes it.
  public act(
    checkout: RunCheckout,
    actor: SimulatorControl,
    send: (link: DeviceConnection) => Promise<void>,
  ): Promise<SimulatorInputResult> {
    const state = this.stateOf(checkout);
    const takeInput = (): void => this.setControl(checkout, 'person');

    return sendInput({ state, actor, takeInput }, send);
  }

  // Video for one viewer, from a keyframe. It ends when the link does; the viewer asks again once the preview is live.
  public frames(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncGenerator<SimulatorFrame> {
    return framesOf(this.stateOf(checkout), signal);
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

    if (control === 'person') state.connection?.interrupt?.();

    this.changed(checkout);
  }

  // Ends the link and whatever start or reconnect is under way. The device keeps running.
  private moveOn(state: CheckoutSimulator, keepConnection = false): number {
    endLink(state, keepConnection);
    state.cancel = new AbortController();

    return state.generation;
  }

  private async open(
    checkout: RunCheckout,
    request: DeviceRequest,
  ): Promise<string | undefined> {
    const state = this.stateOf(checkout);
    const { departures } = state;
    const app = await this.input.apps.find(checkout);

    // With no app, the device still opens to show what the Agent builds and installs on it; only Play needs an app.
    if (!app && request.play)
      throw refusal('No app in this Checkout can open in a Simulator.');

    const device = await chooseUnlessMoved(this.input, checkout, {
      named: request.udid,
      state,
      departures,
      show: (phase) => this.show(checkout, state, phase),
      giveBack: () => this.leases.release(checkout),
    });

    const generation = this.moveOn(
      state,
      request.play &&
        state.selected === device &&
        state.connection !== undefined,
    );

    Object.assign(state, { selected: device, build: app?.build ?? null });

    if (this.input.play && app?.targets)
      return openDevelopmentBuild(this.surface, {
        checkout,
        state,
        targets: app.targets,
        request: { ...request, device, generation },
      });

    if (app?.metro && !app.metro.ready)
      return this.show(checkout, state, {
        kind: 'metro-stopped',
        runName: app.metro.runName,
      });

    return this.start(checkout, state, {
      device,
      generation,
      runName: app?.metro?.runName ?? null,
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
