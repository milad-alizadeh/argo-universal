import type { SimulatorFrame } from '@repo/contracts';
import type { ScreenTouch } from './touch-gesture';

// A point on the device's screen as fractions of its width and height, 0 to 1.
export interface ScreenPoint {
  x: number;
  y: number;
}

// The live picture of one device: H264 frames come in, and a person's finger goes out live, down, moves and up.
export interface SimulatorScreenProps {
  // Starts the frames and returns how to stop them.
  listen: (receive: (frame: SimulatorFrame) => void) => () => void;
  onTouch: (touch: ScreenTouch) => void;
}
