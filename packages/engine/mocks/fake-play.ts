import type { RunStartResult } from '@repo/contracts';
import type {
  BuildOnDevice,
  PlayPorts,
  PlayTarget,
} from '../src/simulators/play-ports';

export const metroPort = 9101;

export const expoTarget: PlayTarget = {
  id: 'expo',
  label: 'mobile · Expo',
  kind: 'expo',
  source: 'run-configuration',
  detail: 'apps/mobile · Run Configuration',
  root: '/checkout/apps/mobile',
  bundleId: 'dev.argo.fixture',
  scheme: 'exp+fixture',
  run: {
    name: 'expo',
    saved: true,
    draft: {
      command: 'expo start --dev-client --port $PORT',
      cwd: 'apps/mobile',
    },
  },
};

const deviceKey = ({ udid, bundleId }: BuildOnDevice): string =>
  `${udid}|${bundleId}`;

/*
 * A toolchain that builds nothing: it records what it was asked, in the same list as the fake `simctl`, and answers from the
 * state a test sets.
 */
export class FakePlay {
  // The native inputs' hash now; undefined when they cannot be read.
  public fingerprint: string | undefined = 'hash-1';
  public connects = true;
  // Whether the app is running and connected to Metro now; opening the URL connects it and ending the app drops it.
  public appConnected = false;
  public failBuild: string | undefined;
  // The signal of the latest build, and a promise that settles once a held build has begun.
  public buildSignal: AbortSignal | undefined;
  public readonly buildSignals: AbortSignal[] = [];
  public buildStarted: Promise<void> = Promise.resolve();
  private buildHeld: Promise<void> | undefined;
  private onBuildStart: () => void = () => void 0;

  // Holds the next build until the returned function is called.
  public holdBuild(): () => void {
    const held = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();

    this.buildHeld = held.promise;
    this.buildStarted = started.promise;
    this.onBuildStart = started.resolve;

    return held.resolve;
  }
  public readonly saved: string[] = [];
  // What each device holds: `udid|bundleId` to the key of its build.
  public readonly devices = new Map<string, string>();
  // The Metro Run's start result: ready on `metroPort`, unless a test makes it fail.
  public metroResult: RunStartResult = {
    ready: true,
    name: 'expo',
    url: `http://localhost:${metroPort}`,
    port: metroPort,
  };

  private readonly cache = new Map<string, string>();

  public constructor(private readonly calls: string[]) {}

  public readonly ports: PlayPorts = {
    toolchain: {
      fingerprint: async () => this.fingerprint,
      build: async ({ root, udid, command, signal }) => {
        this.buildSignal = signal;
        this.buildSignals.push(signal);
        this.onBuildStart();
        await this.buildHeld;
        const via = command ? ` via ${command}` : '';

        this.calls.push(`build ${udid} ${root}${via}`);

        if (this.failBuild) throw new Error(this.failBuild);
      },
    },
    store: {
      cached: async (key) => this.cache.get(key),
      keep: async (key, installed) => {
        this.calls.push(`keep ${key}`);
        this.cache.set(key, `/cache/${installed.bundleId}.app`);
      },
      installed: async (device) => this.devices.get(deviceKey(device)),
      markInstalled: async (device, key) => {
        this.devices.set(deviceKey(device), key);
      },
    },
    metro: {
      connected: async ({ port, bundleId }) => {
        this.calls.push(`connected ${port} ${bundleId}`);

        return this.appConnected;
      },
    },
    runs: {
      start: async (_checkout, name) => {
        this.calls.push(`run.start ${name}`);

        return this.metroResult;
      },
    },
    saver: {
      save: async (_checkout, run) => {
        this.calls.push(`save ${run.name}`);
        this.saved.push(run.name);
      },
    },
    host: {
      hasApp: async (udid, bundleId) =>
        this.devices.has(deviceKey({ udid, bundleId })),
      installApp: async (udid, appPath) => {
        this.calls.push(`install ${udid} ${appPath}`);
      },
      terminateApp: async (udid, bundleId) => {
        this.calls.push(`terminate ${udid} ${bundleId}`);
        this.appConnected = false;
      },
      openUrl: async (udid, url) => {
        this.calls.push(`open ${udid} ${url}`);
        this.appConnected = this.connects;
      },
    },
  };
}
