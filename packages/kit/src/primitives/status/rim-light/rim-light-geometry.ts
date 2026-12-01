import { angleAt, type Box, headAt } from './rim-light-motion';

// The canvas reaches this far past the box on every side, so the wash has room to fade out.
export const rimOutset = 16;

// The rim's own thickness.
export const rimWidth = 2;

const half = 0.5;

const fullTurn = 2 * Math.PI;

export interface Size {
  width: number;
  height: number;
}

// The rounded box the rim is stroked along: the middle of the line sits half its width inside the box's edge.
export interface RimFrame {
  rect: { x: number; y: number; width: number; height: number };
  rx: number;
  ry: number;
}

const inset = rimOutset + rimWidth * half;

const within = (length: number): number => {
  'worklet';

  return Math.max(0, length - 2 * inset);
};

export function frameOf(canvas: Size, radius: number): RimFrame {
  'worklet';

  const corner = Math.max(0, radius - rimWidth * half);

  return {
    rect: {
      x: inset,
      y: inset,
      width: within(canvas.width),
      height: within(canvas.height),
    },
    rx: corner,
    ry: corner,
  };
}

export interface Point {
  x: number;
  y: number;
}

export const centreOf = (canvas: Size): Point => {
  'worklet';

  return { x: canvas.width * half, y: canvas.height * half };
};

const boxOf = (canvas: Size): Box => {
  'worklet';

  return { width: within(canvas.width), height: within(canvas.height) };
};

export type SweepTransform = ({ rotate: number } | { scaleY: number })[];

/*
 * Turns the sweep so its point lies where the light has got to. Going the other way round, the sweep is flipped as
 * well, so the tail still trails behind the point.
 */
export function sweepTransform(
  turn: number,
  canvas: Size,
  way: number,
): SweepTransform {
  'worklet';

  const angle = angleAt(turn, boxOf(canvas));

  return way < 0
    ? [{ rotate: angle + headAt * fullTurn }, { scaleY: -1 }]
    : [{ rotate: angle - headAt * fullTurn }];
}
