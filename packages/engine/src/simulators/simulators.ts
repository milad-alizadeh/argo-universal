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
import { playApp, type PlayStart } from './play-app';
import type { PlayTarget } from './play-ports';
import { keepLinked } from './simulator-link';
import type {
  CheckoutApp,
  DeviceConnection,
  DevicePoint,
  SimulatorsInput,
} from './simulator-ports';
import {
  blamedRun,
  startApp,
  StartFailure,
  type StartStep,
  stepsAt,
} from './simulator-start';

interface PlayRequest {
  udid?: string;
  candidateId?: string;
}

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
  // The app the person chose when discovery found more than one way to run it.
  candidateId: string | null;
  // Bumped whenever the viewer moves on, so a start or a reconnect that is still running stops.
  generation: number;
}

// A swipe's two points, which the App and an Agent both give as fractions of the screen.
interface Swipe {
  from: DevicePoint;
  to: DevicePoint;
  durationMs?: number;
}

const ownerKey = (device: string, bundleId: string): string =>
  JSON.stringify([device, bundleId]);

const bootedFirst = (devices: SimulatorDevice[]): SimulatorDevice[] => [
  ...devices.filter(({ booted }) => booted),
  ...devices.filter(({ booted }) => !booted),
];

const toBase64 = (data: Uint8Array): string =>
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');

const refusal = (message: string): TRPCError =>
  new TRPCError({ code: 'CONFLICT', message });

const startingAt = (
  step: StartStep,
  plan?: readonly StartStep[],
): SimulatorPhase => ({
  kind: 'starting',
  steps: stepsAt(step, Date.now(), plan),
});

const failureOf = (
  error: StartFailure,
  runName: string | null,
): SimulatorPhase => ({
  kind: 'failed',
  step: error.step,
  reason: error.message,
  runName: blamedRun(error.step, runName),
});

// What opens the app on a device: how, which Run to blame when it fails, and the device it is for.
interface Opening {
  device: string;
  runName: string | null;
  generation: number;
  open: (
    began: (step: StartStep, plan?: readonly StartStep[]) => void,
  ) => Promise<DeviceConnection>;
}

/*
 * Each Checkout's Simulator on this Server Device (ADR-0070): one device shown at a time, started from an installed build or a
 * development build whose Metro is ready. Shutting a device down and stopping a Run never share a call.
 */
export class Simulators {
  private readonly events = new EventEmitter().setMaxListeners(0);
  private readonly checkouts = new Map<string, CheckoutSimulator>();
  // Which Checkout last opened an app on a device, so another never takes or overwrites it while it shows.
  private readonly owners = new Map<string, string>();

  public constructor(private readonly input: SimulatorsInput) {}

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
      candidateId: null,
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

  private async open(
    checkout: RunCheckout,
    request: PlayRequest & { play: boolean; rebuild: boolean },
  ): Promise<void> {
    const state = this.stateOf(checkout);
    const app = await this.input.apps.find(checkout);

    if (!app) throw refusal('No app in this Checkout can open in a Simulator.');
    const device = await this.deviceToOpen(state, request.udid);
    const generation = this.moveOn(checkout, state);

    Object.assign(state, { selected: device, build: app.build });

    const play = this.input.play;

    if (play && app.targets)
      return this.openDevelopmentBuild(
        { checkout, state, app: { ...app, targets: app.targets } },
        { ...request, device, generation },
      );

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

  private async openDevelopmentBuild(
    context: {
      checkout: RunCheckout;
      state: CheckoutSimulator;
      app: CheckoutApp & { targets: NonNullable<CheckoutApp['targets']> };
    },
    request: PlayRequest & {
      play: boolean;
      rebuild: boolean;
      device: string;
      generation: number;
    },
  ): Promise<void> {
    const { checkout, state, app } = context;
    const picked = this.pick(state, app.targets, request);

    if (!picked)
      return this.show(checkout, state, {
        kind: 'choose',
        candidates: app.targets.map(
          ({ target: { id, label, kind, source, detail } }) => ({
            id,
            label,
            kind,
            source,
            detail,
          }),
        ),
      });

    state.candidateId = picked.target.id;

    if (!picked.ready && !request.play)
      return this.show(checkout, state, {
        kind: 'metro-stopped',
        runName: picked.target.run.name,
      });

    await this.startPlay(context, picked.target, request);
  }

  // The app to open: the one chosen, else the only one found. A lone command not yet saved is asked about, unless Play was pressed.
  private pick(
    state: CheckoutSimulator,
    targets: NonNullable<CheckoutApp['targets']>,
    { candidateId, play }: PlayRequest & { play: boolean },
  ): { target: PlayTarget; ready: boolean } | undefined {
    const chosen = candidateId ?? state.candidateId;
    const named = targets.find(({ target }) => target.id === chosen);

    if (named) return named;

    const [only] = targets;

    return targets.length === 1 && only && (only.target.run.saved || play)
      ? only
      : undefined;
  }

  private async startPlay(
    { checkout, state }: { checkout: RunCheckout; state: CheckoutSimulator },
    target: PlayTarget,
    request: { device: string; generation: number; rebuild: boolean },
  ): Promise<void> {
    const { play } = this.input;
    const { device, generation } = request;

    if (!play) return;

    const holder = this.holder(checkout, { device, bundleId: target.bundleId });

    if (holder)
      return this.show(
        checkout,
        state,
        failureOf(
          new StartFailure(
            'boot',
            new Error(
              'Another Checkout is running this app on that device. Pick another device, so its app and Metro stay as they are.',
            ),
          ),
          null,
        ),
      );

    this.owners.set(ownerKey(device, target.bundleId), checkoutKey(checkout));

    const start: PlayStart = {
      device,
      target,
      checkout,
      rebuild: request.rebuild,
    };

    await this.start(checkout, state, {
      device,
      generation,
      runName: target.run.name,
      open: (began) =>
        playApp({ ports: play, devices: this.input }, start, began),
    });
  }

  // The other Checkout that still shows this app on this device, which nothing here may take or overwrite.
  private holder(
    checkout: RunCheckout,
    { device, bundleId }: { device: string; bundleId: string },
  ): string | undefined {
    const owner = this.owners.get(ownerKey(device, bundleId));
    const state = owner === undefined ? undefined : this.checkouts.get(owner);

    const holding =
      owner !== undefined &&
      owner !== checkoutKey(checkout) &&
      state?.selected === device &&
      state.phase !== null &&
      state.phase.kind !== 'failed';

    return holding ? owner : undefined;
  }

  // Each step shows while it runs; a failure names the step and, for a development build, the Run to read.
  private async start(
    checkout: RunCheckout,
    state: CheckoutSimulator,
    request: Opening,
  ): Promise<void> {
    const current = (): boolean => state.generation === request.generation;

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
