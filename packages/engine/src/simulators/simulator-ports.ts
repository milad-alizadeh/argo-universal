import { basename } from 'node:path';
import type {
  SimulatorDevice,
  SimulatorPhase,
  SimulatorTouchPhase,
} from '@repo/contracts';
import type { RunCheckout } from '../runs';
import type { PlayPorts, PlayTarget } from './play-ports';

// The Server Device's own `simctl`: what Argo asks of devices, never of a device it was not asked about.
export interface SimulatorHost {
  list: () => Promise<SimulatorDevice[]>;
  // Boots the device, or does nothing when it is already booted.
  boot: (udid: string) => Promise<void>;
  shutdown: (udid: string) => Promise<void>;
  // Opens the installed app; rejects with the reason when the device has no such app.
  launchApp: (udid: string, bundleId: string) => Promise<void>;
}

// One chunk of H264 video from a device.
export interface DeviceFrame {
  keyframe: boolean;
  data: Uint8Array;
}

// A live link to one booted device through its companion.
export interface DeviceConnection {
  size: { width: number; height: number };
  openPrompt?: () => Promise<string | undefined>;
  // Video for one viewer: its first frame is a keyframe that carries the parameter sets.
  frames: (signal: AbortSignal) => AsyncIterable<DeviceFrame>;
  // Points are fractions of the screen, 0 to 1.
  tap: (point: DevicePoint) => Promise<void>;
  swipe: (
    from: DevicePoint,
    to: DevicePoint,
    durationMs: number,
  ) => Promise<void>;
  // One finger's live path, each phase sent as it happens.
  touch: (phase: SimulatorTouchPhase, point: DevicePoint) => Promise<void>;
  // Types on the device's keyboard, into the focused field.
  type: (text: string) => Promise<void>;
  // Presses the device's Home button, which leaves the open app for the Home Screen.
  home: () => Promise<void>;
  // Ends an Agent's gesture or typing still under way, as the person took input. A link that sends each whole has none.
  interrupt?: () => void;
  // Settles when the link is lost; the device itself keeps running.
  closed: Promise<void>;
  // Ends the link. It never shuts the device down.
  close: () => void;
}

export interface DevicePoint {
  x: number;
  y: number;
}

// Starts one idb companion for a device, on a port of its own.
export interface DeviceCompanions {
  connect: (udid: string) => Promise<DeviceConnection>;
}

// The app a Checkout can run on a device, and the Run that serves it.
export interface CheckoutApp {
  bundleId: string;
  // An installed standalone build needs no Metro; a development build loads its JavaScript from the Run.
  build: 'installed' | 'metro';
  // For a development build: the Metro Run and whether it is ready.
  metro?: { runName: string; ready: boolean };
  // The ways Play can open a development build, best source first. Present only for an Expo development build.
  targets?: { target: PlayTarget; ready: boolean; starting?: boolean }[];
}

export interface CheckoutApps {
  find: (checkout: RunCheckout) => Promise<CheckoutApp | undefined>;
}

// A lease held up at the Mac's cap: how many Simulators are in use, the cap, and when the lease is refused.
export type LeaseWait = Omit<
  Extract<SimulatorPhase, { kind: 'waiting' }>,
  'kind'
>;

// What a lease reports as it goes: each look while it waits at the cap, then the boot of the device it was lent.
export interface LeaseProgress {
  waiting: (wait: LeaseWait) => void;
  booting: () => void;
}

type CheckoutTest = (checkout: RunCheckout) => boolean;

// How the Simulators tell the pool what each Checkout does with its lease, and hear of a lease the pool ended by itself.
export interface LeaseUse {
  // Its Simulator is watched, starting or was just driven.
  busy: CheckoutTest;
  // An open Session still uses the Checkout.
  inSession: CheckoutTest;
  // The pool ended the lease, on a sweep or to lend its device at the cap, so the Checkout's viewer lets it go.
  ended: (checkout: RunCheckout, udid: string) => void;
}

// The Simulator Pool as the Simulators use it (ADR-0074).
export interface DevicePool {
  lease: (checkout: RunCheckout, progress?: LeaseProgress) => Promise<string>;
  leased: (checkout: RunCheckout) => Promise<string | undefined>;
  holder: (udid: string) => Promise<RunCheckout | undefined>;
  owns: (udid: string) => Promise<boolean>;
  release: (checkout: RunCheckout) => Promise<string | undefined>;
  // Ends idle leases, and those of Checkouts no open Session uses any more, as `observe` was told.
  sweep: () => Promise<void>;
  // Tells the pool how each Checkout uses its lease, so a sweep and a lease at the cap can take back an idle one.
  observe?: (use: LeaseUse) => void;
  // The Server is closing: the free devices the pool booted shut down.
  close?: () => Promise<void>;
}

// How a Checkout that leases a device is named in the device list.
interface HolderName {
  project: string;
  // The Checkout's latest open Session, if it has a title.
  session: string | null;
  checkout: string;
}

export interface HolderNames {
  of: (checkout: RunCheckout) => Promise<HolderName>;
}

// Without a database to ask, the Checkout's folder is the only name.
export const checkoutFolders: HolderNames = {
  of: async ({ checkoutPath }) => ({
    project: '',
    session: null,
    checkout: basename(checkoutPath),
  }),
};

// Whether an open Session still uses a Checkout; a lease of one none uses is ended (ADR-0074).
export interface CheckoutSessions {
  hasOpen: CheckoutTest;
}

export interface SimulatorsInput {
  host: SimulatorHost;
  companions: DeviceCompanions;
  apps: CheckoutApps;
  // How long to wait before a lost link tries again.
  retryMs?: number;
  // The toolchain Play builds and opens a development build with; without it a development build only opens.
  play?: PlayPorts;
  // Lends a device to a Checkout that names none; without it the first booted iPhone opens, as before the pool.
  pool?: DevicePool;
  // How often the pool is swept; the first sweep runs this long after the Simulators start. None without a pool.
  sweepMs?: number;
  // Names the Checkout that holds a pool device; without it the Checkout's folder names it.
  holders?: HolderNames;
  // Tells which Checkouts an open Session still uses; without it a lease ends only when idle, archived or its Run stops.
  sessions?: CheckoutSessions;
}
