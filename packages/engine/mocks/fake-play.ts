import type { RunStartResult } from '@repo/contracts';
import type { RunCheckout } from '../src/runs';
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
      env: {},
    },
  },
};

// A bare React Native app: it opens on a Metro by being launched with its address, not from a URL.
export const bareTarget: PlayTarget = {
  id: 'bare',
  label: 'mobile · React Native',
  kind: 'react-native',
  source: 'run-configuration',
  detail: 'apps/mobile · Run Configuration',
  root: '/checkout/apps/mobile',
  bundleId: 'dev.argo.bare',
  run: {
    name: 'metro',
    saved: true,
    draft: {
      command: 'npx --no-install react-native start --port $PORT',
      cwd: 'apps/mobile',
      env: {},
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
  public existingPort?: number;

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
  // The toolchain each build was for, in order.
  public readonly builtKinds: string[] = [];
  public readonly savedKinds: string[] = [];
  // What each device holds: `udid|bundleId` to the key of its build.
  public readonly devices = new Map<string, string>();
  // Who opened each app on each device, kept the way the store keeps it across a Server restart.
  public readonly holders = new Map<string, RunCheckout>();
  // Whether another Checkout's Metro still lists the app on the device.
  public holderActive = false;
  public installFails: string | undefined;
  // Whether the Run that lives was started from an older Run Configuration.
  public runStale = false;
  public storeFails: string | undefined;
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
      environment: async () => 'xcode-1|arm64',
      build: async ({ root, udid, command, signal, kind }) => {
        this.builtKinds.push(kind);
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
      installed: async (device) => {
        if (this.storeFails) throw new Error(this.storeFails);

        return this.devices.get(deviceKey(device));
      },
      holder: async (device) => this.holders.get(deviceKey(device)),
      claimedBy: async (checkout) =>
        [...this.holders]
          .flatMap(([key, holder]) =>
            holder.checkoutPath === checkout.checkoutPath
              ? [key.split('|')[0] ?? '']
              : [],
          )
          .at(-1),
      claim: async (device, checkout) => {
        this.calls.push(`claim ${device.udid} ${checkout.checkoutPath}`);
        this.holders.set(deviceKey(device), checkout);
      },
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
      existing: async () => this.existingPort,
      checkCurrent: async (_checkout, name) => {
        if (this.runStale) throw new Error(`Restart ${name} from Runs`);
      },
      start: async (_checkout, name) => {
        this.calls.push(`run.start ${name}`);

        return this.metroResult;
      },
    },
    saver: {
      save: async (_checkout, { run, kind }) => {
        this.savedKinds.push(kind);
        this.calls.push(`save ${run.name}`);
        this.saved.push(run.name);
      },
    },
    holds: async (holder, { bundleId, deviceName }) => {
      this.calls.push(`holds ${holder.checkoutPath} ${bundleId} ${deviceName}`);

      return this.holderActive;
    },
    host: {
      hasApp: async (udid, bundleId) =>
        this.devices.has(deviceKey({ udid, bundleId })),
      installApp: async (udid, appPath) => {
        this.calls.push(`install ${udid} ${appPath}`);

        if (this.installFails) throw new Error(this.installFails);
      },
      terminateApp: async (udid, bundleId) => {
        this.calls.push(`terminate ${udid} ${bundleId}`);
        this.appConnected = false;
      },
      launchOnMetro: async (udid, bundleId, port) => {
        this.calls.push(`launch-on ${udid} ${bundleId} ${port}`);
        this.appConnected = this.connects;
      },
      openUrl: async (udid, url) => {
        this.calls.push(`open ${udid} ${url}`);
        this.appConnected = this.connects;
      },
    },
  };
}
