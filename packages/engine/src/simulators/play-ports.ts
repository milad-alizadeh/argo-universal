import type { AppCandidate, RunStartResult } from '@repo/contracts';
import type { RunCheckout } from '../runs';

// The Run that serves the app's JavaScript, as the Checkout already has it or as Play would save it.
interface MetroRun {
  name: string;
  // False for a script or a discovered command that is not yet in `.argo/run.json`; Play saves it first.
  saved: boolean;
  draft: { command: string; cwd: string; env: Record<string, string> };
}

// One way to open a development build, Expo or bare React Native, on a Simulator, with everything Play needs to do it.
export interface PlayTarget extends AppCandidate {
  // Absolute folder of the app.
  root: string;
  bundleId: string;
  // The Expo development client's URL scheme. A bare React Native app has none.
  scheme?: string;
  run: MetroRun;
  // The Run Configuration's own build command, when it has one.
  buildCommand?: string;
}

// The native build's toolchain, behind a port so a test never runs Xcode.
export interface NativeToolchain {
  // The hash of the app's native inputs, or undefined when they cannot be read: then nothing is known to fit.
  fingerprint: (root: string) => Promise<string | undefined>;
  // What else a build depends on: the Xcode build and the CPU, so a build never fits another toolchain.
  environment: () => Promise<string>;
  // Builds the app and installs it on the device: Expo runs prebuild first when the project has no native folder.
  build: (request: {
    // The toolchain that builds the app.
    kind: PlayTarget['kind'];
    root: string;
    udid: string;
    bundleId: string;
    command?: string;
    // The Run's own environment values, which the build command gets with the login shell's.
    env: Record<string, string>;
    // Ends the build and every tool it started.
    signal: AbortSignal;
  }) => Promise<void>;
}

export interface BuildOnDevice {
  udid: string;
  bundleId: string;
}

// Where a development build is kept and what each device holds, keyed by fingerprint, target and profile.
export interface BuildStore {
  cached: (key: string) => Promise<string | undefined>;
  // Keeps a copy of the app installed on the device under the key.
  keep: (key: string, installed: BuildOnDevice) => Promise<void>;
  installed: (device: BuildOnDevice) => Promise<string | undefined>;
  markInstalled: (device: BuildOnDevice, key: string) => Promise<void>;
  // The Checkout that last opened this app on the device, kept across Server restarts.
  holder: (device: BuildOnDevice) => Promise<RunCheckout | undefined>;
  // The device this Checkout's build last claimed, which a Server restart does not forget.
  claimedBy: (checkout: RunCheckout) => Promise<string | undefined>;
  claim: (device: BuildOnDevice, checkout: RunCheckout) => Promise<void>;
}

// What `simctl` does for a build beyond launching it.
export interface BuildHost {
  hasApp: (udid: string, bundleId: string) => Promise<boolean>;
  installApp: (udid: string, appPath: string) => Promise<void>;
  // Ends the app if it is running, so the next open starts it fresh; nothing happens when it is not running.
  terminateApp: (udid: string, bundleId: string) => Promise<void>;
  // Hands a URL to the device; a development client opens it and loads from that Metro.
  openUrl: (udid: string, url: string) => Promise<void>;
  // Launches a bare React Native app told to load its JavaScript from the Metro on this port of the Server Device.
  launchOnMetro: (
    udid: string,
    bundleId: string,
    port: number,
  ) => Promise<void>;
}

// Whether the app on the device is connected to a Metro, which is the proof it loaded this Metro's JavaScript.
export interface MetroLink {
  connected: (request: {
    port: number;
    bundleId: string;
    // How long to wait for the app to appear; a minute and a half by default.
    timeoutMs?: number;
    // Fail on an unavailable inspector. Defaults to true when waiting for a connection.
    reportUnavailable?: boolean;
    openPrompt?: () => Promise<string | undefined>;
    // The device the app must be on, by name, which Metro's inspector reports for each app.
    deviceName?: string;
    // Ends the wait.
    signal?: AbortSignal;
  }) => Promise<boolean>;
}

interface MetroRuns {
  existing: (
    checkout: RunCheckout,
    target: PlayTarget,
  ) => Promise<number | undefined>;
  // A changed build command needs the current Run Configuration to have been started.
  checkCurrent: (checkout: RunCheckout, name: string) => Promise<void>;
  start: (checkout: RunCheckout, name: string) => Promise<RunStartResult>;
}

// Writes a discovered command into `.argo/run.json` so it is a Run Configuration like any other.
export interface RunSaver {
  save: (
    checkout: RunCheckout,
    target: Pick<PlayTarget, 'run' | 'kind' | 'buildCommand'>,
  ) => Promise<void>;
}

// Whether another Checkout's Metro still lists the app on the device, which means that Checkout is using it.
interface HolderProbe {
  holds: (
    holder: RunCheckout,
    request: { bundleId: string; deviceName: string },
  ) => Promise<boolean>;
}

export interface PlayPorts extends HolderProbe {
  toolchain: NativeToolchain;
  store: BuildStore;
  metro: MetroLink;
  runs: MetroRuns;
  saver: RunSaver;
  host: BuildHost;
}
