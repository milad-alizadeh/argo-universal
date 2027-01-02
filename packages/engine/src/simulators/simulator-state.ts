import { isDeepStrictEqual } from 'node:util';
import type {
  SimulatorControl,
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorDevice,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import type { RunCheckout } from '../runs';
import type { DeviceConnection, DevicePoint } from './simulator-ports';
import {
  blamedRun,
  StartFailure,
  type StartStep,
  type OpeningProgress,
  stepsAt,
} from './simulator-start';

export interface PlayRequest {
  udid?: string;
  candidateId?: string;
}

export type DeviceRequest = PlayRequest & { play: boolean; rebuild: boolean };

// What a Checkout leaves behind on the backend it moves from: who held input, which goes along, and the end of its lease.
export interface Departure {
  control: SimulatorControl;
  left: Promise<void>;
}

export const defaultSwipeMs = 300;

export async function* changedStatuses(
  status: () => Promise<SimulatorStatus>,
  changes: AsyncIterable<unknown>,
): AsyncGenerator<SimulatorStatus> {
  let previous = await status();
  yield previous;

  for await (const _ of changes) {
    const next = await status();

    if (isDeepStrictEqual(previous, next)) continue;

    previous = next;
    yield next;
  }
}

export const checkoutKey = ({ projectId, checkoutPath }: RunCheckout): string =>
  JSON.stringify([projectId, checkoutPath]);

// What one Checkout's viewer is doing: the device it shows and what it is doing on it.
export interface CheckoutSimulator {
  selected: string | null;
  build: 'installed' | 'metro' | null;
  phase: SimulatorPhase | null;
  control: SimulatorControl;
  connection: DeviceConnection | undefined;
  linkGeneration: number;
  reconnectAttempts?: number;
  // The target last opened through Play, used by retry and Rebuild Native.
  candidateId: string | null;
  // Ends a native build still running for this viewer when it moves on or the Server closes.
  cancel: AbortController;
  // Bumped whenever the viewer moves on, so a start or a reconnect that is still running stops.
  generation: number;
  // How many viewers are taking the device's video now. A link that is up with nobody watching is not use (ADR-0074).
  watching: number;
  // How often the Checkout left this backend, so an opening or a lease still under way then boots nothing.
  departures: number;
  // When an Agent or person last sent the device input, in epoch ms.
  drivenAt?: number;
}

// A swipe's two points, which the App and an Agent both give as fractions of the screen.
export interface Swipe {
  from: DevicePoint;
  to: DevicePoint;
  durationMs?: number;
}

export const bootedFirst = (devices: SimulatorDevice[]): SimulatorDevice[] => [
  ...devices.filter(({ booted }) => booted),
  ...devices.filter(({ booted }) => !booted),
];

const toBase64 = (data: Uint8Array): string =>
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');

export const refusal = (message: string): TRPCError =>
  new TRPCError({ code: 'CONFLICT', message });

export const startingAt = (
  step: StartStep,
  plan?: readonly StartStep[],
): SimulatorPhase => ({
  kind: 'starting',
  steps: stepsAt(step, Date.now(), plan),
});

export const failureOf = (
  error: StartFailure,
  runName: string | null,
): Extract<SimulatorPhase, { kind: 'failed' }> => ({
  kind: 'failed',
  step: error.step,
  reason: error.message,
  runName: blamedRun(error.step, runName),
});

export const movedAway = (): TRPCError =>
  refusal('The Checkout changed its Simulator Backend.');

// What opens the app on a device: how, which Run to blame when it fails, and the device it is for.
export interface Opening {
  device: string;
  runName: string | null;
  generation: number;
  open: (progress: OpeningProgress) => Promise<void>;
}

// A request to open an app on a device, once the device and the start it replaces are settled.
export interface OpenRequest {
  play: boolean;
  rebuild: boolean;
  device: string;
  generation: number;
}

// Whether a Checkout still shows its app on the device: it has not moved on, been shut down or failed.
export const isShowing = (
  state: CheckoutSimulator | undefined,
  device: string,
): boolean =>
  state?.selected === device &&
  state.phase !== null &&
  (state.phase.kind !== 'failed' ||
    state.connection !== undefined ||
    state.reconnectAttempts !== undefined);

// What the preview draws: a link being restored reads as reconnecting, whatever the viewer last showed.
export const shownPhase = (state: CheckoutSimulator): SimulatorPhase | null =>
  state.reconnectAttempts === undefined
    ? state.phase
    : { kind: 'reconnecting', attempts: state.reconnectAttempts };

export const isUsingDevice = (
  state: CheckoutSimulator,
  device: string,
): boolean =>
  state.selected === device &&
  (state.connection !== undefined ||
    state.reconnectAttempts !== undefined ||
    state.phase?.kind === 'starting' ||
    state.phase?.kind === 'live' ||
    state.phase?.kind === 'reconnecting');

// Shown when another Checkout's app holds the device; nothing was started, so no Run is to blame.
export const takenDevice = failureOf(
  new StartFailure(
    'boot',
    new Error(
      'Another Checkout is using that device. Pick another device, so its app and Metro stay as they are.',
    ),
  ),
  null,
);

export const newCheckoutSimulator = (): CheckoutSimulator => ({
  selected: null,
  build: null,
  phase: null,
  control: 'agent',
  connection: undefined,
  linkGeneration: 0,
  candidateId: null,
  cancel: new AbortController(),
  generation: 0,
  watching: 0,
  departures: 0,
});

// The device to open: the one named, else the last one shown or, after a Server restart, the one this Checkout's build claimed, else the first booted iPhone.
export function deviceToOpen(
  listed: SimulatorDevice[],
  { named, remembered }: { named?: string; remembered?: string | null },
): string {
  const devices = bootedFirst(listed);

  const chosen =
    devices.find(({ udid }) => udid === named) ??
    devices.find(({ udid }) => udid === remembered) ??
    devices.find(({ family }) => family === 'iphone') ??
    devices[0];

  if (!chosen) throw refusal('This Mac has no iOS Simulator devices.');

  return chosen.udid;
}

interface InputSource {
  state: CheckoutSimulator;
  actor: SimulatorControl;
  takeInput: () => void;
}

// Input to the open device. The Agent's is refused while a person holds input; a person's takes it.
export async function sendInput(
  { state, actor, takeInput }: InputSource,
  send: (link: DeviceConnection) => Promise<void>,
): Promise<SimulatorInputResult> {
  if (actor === 'agent' && state.control === 'person')
    return { accepted: false, control: 'person' };

  const link = state.connection;

  if (!link) throw refusal('The Simulator is not open.');

  if (actor === 'person') takeInput();

  await send(link);
  state.drivenAt = Date.now();

  return { accepted: true, control: state.control };
}

// Input this recent still counts as use: as long as the pool's sweeps are apart, so a sweep never misses it.
const recentInputMs = 300_000;

/*
 * Whether a Checkout's lease is in use: a viewer is taking its device's video, a start is opening it, or it was sent input
 * lately. A link left up with nobody watching, as after `simulator.lease` opened the viewer, is idle, so its lease can end
 * (ADR-0074).
 */
export const isInUse = (state: CheckoutSimulator, now: number): boolean =>
  state.selected !== null &&
  (state.watching > 0 ||
    state.phase?.kind === 'starting' ||
    (state.drivenAt !== undefined && now - state.drivenAt < recentInputMs));

// Video for one viewer: the link's frames as the App takes them, nothing while no link is open. The viewer counts as watching.
export async function* framesOf(
  state: CheckoutSimulator,
  signal: AbortSignal,
): AsyncGenerator<SimulatorFrame> {
  const link = state.connection;

  if (!link) return;

  state.watching += 1;

  try {
    for await (const { keyframe, data } of link.frames(signal))
      yield { ...link.size, keyframe, data: toBase64(data) };
  } finally {
    state.watching -= 1;
  }
}
