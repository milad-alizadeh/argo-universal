import { mixRgb, type Rgb } from '@repo/kit/css-rgb';

/*
 * Where round the ring each of the four colours sits, as a share of a full window: green when empty, yellow at half,
 * orange at three quarters and red when full. The ring passes through them as the context fills.
 */
const half = 0.5;

const threeQuarters = 0.75;

const stops = [0, half, threeQuarters, 1] as const;

// The ring is drawn as this many arcs, each in one colour: enough that the steps do not show at a button's size.
export const segmentCount = 16;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

// The colour `share` of the way round, mixed from the two stops it lies between.
export function rampAt(share: number, colours: readonly Rgb[]): Rgb {
  const at = clamp01(share);

  const upper = Math.max(
    1,
    stops.findIndex((stop) => at <= stop),
  );

  const [from = 0, to = 1] = [stops[upper - 1], stops[upper]];
  const [first = [], second = first] = [colours[upper - 1], colours[upper]];

  return mixRgb(first, second, (at - from) / (to - from));
}

// One arc of the ring: where it starts and how long it is, as shares of the whole, and its colour.
export interface RingSegment {
  start: number;
  length: number;
  colour: Rgb;
}

/*
 * The arcs that cover `used` of the ring, from the top going clockwise. Each takes the colour at its own middle,
 * whether or not the context has filled it yet, so an arc never changes colour as the context grows.
 */
export function ringSegments(
  used: number,
  colours: readonly Rgb[],
): RingSegment[] {
  const filled = clamp01(used);
  const segments: RingSegment[] = [];

  for (let index = 0; index < segmentCount; index++) {
    const start = index / segmentCount;

    if (start >= filled) break;

    const end = Math.min(filled, (index + 1) / segmentCount);
    const middle = (index + 1 / 2) / segmentCount;

    segments.push({
      start,
      length: end - start,
      colour: rampAt(middle, colours),
    });
  }

  return segments;
}
