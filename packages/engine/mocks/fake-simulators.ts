import type { SimulatorDevice, SimulatorTouchPhase } from '@repo/contracts';
import type {
  CheckoutApp,
  DeviceConnection,
  DeviceFrame,
  DevicePoint,
  SimulatorsInput,
} from '../src/simulators/simulator-ports';
import { expoTarget, FakePlay } from './fake-play';

export const iphone: SimulatorDevice = {
  udid: 'iphone-17-pro',
  name: 'iPhone 17 Pro',
  family: 'iphone',
  booted: true,
};

export const secondIphone: SimulatorDevice = {
  udid: 'iphone-17',
  name: 'iPhone 17',
  family: 'iphone',
  booted: false,
};

export const ipad: SimulatorDevice = {
  udid: 'ipad-pro-13',
  name: 'iPad Pro 13-inch',
  family: 'ipad',
  booted: false,
};

interface FakeLink extends DeviceConnection {
  udid: string;
  taps: DevicePoint[];
  typed: string[];
  homePresses: number;
  swipes: { from: DevicePoint; to: DevicePoint; durationMs: number }[];
  touches: ({ phase: SimulatorTouchPhase } & DevicePoint)[];
  isClosed: () => boolean;
  // Loses the link the way a dropped companion does.
  drop: () => void;
}

type Failure = 'connect' | 'boot' | 'launch';

export interface FakeSimulators {
  input: SimulatorsInput;
  // What the fake `simctl` and companions were asked to do, in order.
  calls: string[];
  links: FakeLink[];
  app: { current: CheckoutApp | undefined };
  // The native toolchain, Metro and build cache behind Play.
  play: FakePlay;
  // Makes the next connect, boot or launch fail with this reason.
  failNext: (what: Failure, reason: string) => void;
  // Holds the next launch until the returned function is called.
  holdLaunch: () => () => void;
}

const keyframe: DeviceFrame = {
  keyframe: true,
  data: new Uint8Array([0, 0, 0, 1, 0x67]),
};

async function* framesOf(
  signal: AbortSignal,
  closing: Promise<void>,
): AsyncGenerator<DeviceFrame> {
  yield keyframe;
  await Promise.race([
    closing,
    new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve()),
    ),
  ]);
}

function createLink(udid: string): FakeLink {
  let closed = false;
  const { promise: closing, resolve: lose } = Promise.withResolvers<void>();

  const link: FakeLink = {
    udid,
    size: { width: 1206, height: 2622 },
    taps: [],
    typed: [],
    homePresses: 0,
    swipes: [],
    touches: [],
    closed: closing,
    isClosed: () => closed,
    drop: lose,
    close: () => {
      closed = true;
      lose();
    },
    tap: async (point) => {
      link.taps.push(point);
    },
    type: async (text) => {
      link.typed.push(text);
    },
    home: async () => {
      link.homePresses += 1;
    },
    swipe: async (from, to, durationMs) => {
      link.swipes.push({ from, to, durationMs });
    },
    touch: async (phase, point) => {
      link.touches.push({ phase, ...point });
    },
    frames: (signal) => framesOf(signal, closing),
  };

  return link;
}

class ScriptedDevices implements FakeSimulators {
  public readonly calls: string[] = [];
  public readonly play = new FakePlay(this.calls);
  public readonly links: FakeLink[] = [];
  public readonly app: { current: CheckoutApp | undefined };
  private readonly state: SimulatorDevice[];
  private readonly failing = new Map<Failure, string>();
  private launchHeld: Promise<void> | undefined;

  public constructor(devices: SimulatorDevice[], app: CheckoutApp | undefined) {
    this.state = devices.map((device) => ({ ...device }));
    this.app = { current: app };
  }

  public failNext(what: Failure, reason: string): void {
    this.failing.set(what, reason);
  }

  public holdLaunch(): () => void {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.launchHeld = promise;

    return resolve;
  }

  public readonly input: SimulatorsInput = {
    retryMs: 0,
    host: {
      list: async () => this.state.map((device) => ({ ...device })),
      boot: async (udid) => {
        this.calls.push(`boot ${udid}`);
        this.fail('boot');
        this.setBooted(udid, true);
      },
      shutdown: async (udid) => {
        this.calls.push(`shutdown ${udid}`);
        this.setBooted(udid, false);
      },
      launchApp: async (udid, bundleId) => {
        this.calls.push(`launch ${udid} ${bundleId}`);
        await this.launchHeld;
        this.fail('launch');
      },
    },
    companions: {
      connect: async (udid) => {
        this.calls.push(`connect ${udid}`);
        this.fail('connect');
        const link = createLink(udid);
        this.links.push(link);

        return link;
      },
    },
    apps: { find: async () => this.app.current },
    play: this.play.ports,
  };

  private fail(what: Failure): void {
    const reason = this.failing.get(what);

    if (reason === undefined) return;
    this.failing.delete(what);
    throw new Error(reason);
  }

  private setBooted(udid: string, booted: boolean): void {
    const device = this.state.find((entry) => entry.udid === udid);

    if (device) device.booted = booted;
  }
}

// A Server Device with the given devices, which runs nothing: its `simctl` and companions are scripted.
export const createFakeSimulators = (
  devices: SimulatorDevice[],
  app: CheckoutApp | undefined = {
    bundleId: 'dev.argo.fixture',
    build: 'installed',
  },
): FakeSimulators => new ScriptedDevices(devices, app);

// A development build the Checkout can open: its Run is ready or stopped, and each target is one way to run it.
export const expoApp = (
  ready: boolean,
  targets = [expoTarget],
): CheckoutApp => ({
  bundleId: expoTarget.bundleId,
  build: 'metro',
  metro: { runName: expoTarget.run.name, ready },
  targets: targets.map((target) => ({ target, ready })),
});
