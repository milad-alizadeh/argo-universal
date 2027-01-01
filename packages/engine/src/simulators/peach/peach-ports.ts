import type { SimulatorTouchPhase } from '@repo/contracts';
import type { DeviceFrame, DevicePoint } from '../simulator-ports';

// A screen's size in pixels.
export interface PeachSize {
  width: number;
  height: number;
}

// A chunk of the screen's H264 video, with the size the screen had.
export type PeachFrame = DeviceFrame & PeachSize;

// The page a simulator runs in, which shows its screen and takes one finger and the keyboard live.
export interface PeachPage {
  size: PeachSize;
  // Video for one viewer, from a keyframe, until the signal aborts or the page is gone.
  frames: (signal: AbortSignal) => AsyncIterable<PeachFrame>;
  // Points are fractions of the device's screen, 0 to 1.
  pointer: (phase: SimulatorTouchPhase, point: DevicePoint) => Promise<void>;
  // Types until `stopped` aborts, which rejects with its reason.
  type: (text: string, stopped?: AbortSignal) => Promise<void>;
  // Settles when the page is gone.
  closed: Promise<void>;
  // Ends the connection; the simulator keeps running.
  close: () => void;
}

// A running Peach simulator. It lives in a browser of Argo's own and ends with it.
export interface PeachSim {
  // Peach's id for it.
  sim: string;
  connect: () => Promise<PeachPage>;
  // Settles when the simulator ended, asked to or not.
  closed: Promise<void>;
  close: () => Promise<void>;
}

// What Argo asks of the person's own Peach CLI. Every call names one simulator that Argo opened.
export interface Peach {
  installed: () => boolean;
  // Opens a new simulator with no window, no saved storage and nothing streamed to Peach's cloud, unless `signal` aborts first.
  open: (signal: AbortSignal) => Promise<PeachSim>;
  // Holds Peach's own lease, so no other Peach client can drive a device whose input Argo hands out.
  claim: (sim: string) => Promise<void>;
  home: (sim: string) => Promise<void>;
  // Opens the app a Metro on this port of the Server Device serves. Given up when the simulator ends.
  openApp: (sim: string, metroPort: number) => Promise<void>;
}
