import type { SimulatorFrame } from '@repo/contracts';

// A point on the device's screen as fractions of its width and height, 0 to 1.
export interface ScreenPoint {
  x: number;
  y: number;
}

// The live picture of one device: H264 frames come in, and a person's touches go out as taps and swipes.
export interface SimulatorScreenProps {
  // Starts the frames and returns how to stop them.
  listen: (receive: (frame: SimulatorFrame) => void) => () => void;
  onTap: (point: ScreenPoint) => void;
  onSwipe: (from: ScreenPoint, to: ScreenPoint, durationMs: number) => void;
}
