// Where the point is, as a share of the way round the edge, and how strong the light has grown.
export interface RimMotion {
  turn: number;
  glow: number;
}

export const restingMotion: RimMotion = { turn: 0, glow: 0 };

export interface RimStep {
  // Seconds since the last frame.
  dt: number;
  // The level read this frame, from 0 to 1.
  level: number;
  // 1 goes clockwise and -1 the other way.
  way: number;
}

// The point goes once round in this long.
const lapSeconds = 4;

// The light jumps to a louder level and lets go of it slowly, as a voice does.
const riseSeconds = 0.05;

const fallSeconds = 0.35;

// A frame that took longer than this was a pause, not a step to move through.
const longestFrame = 0.1;

const clamp01 = (value: number): number => {
  'worklet';

  return Math.min(1, Math.max(0, value));
};

// The share of the gap closed in a frame, for a level that settles in `seconds`.
const closed = (dt: number, seconds: number): number => {
  'worklet';

  return 1 - Math.exp(-dt / seconds);
};

function nextGlow(glow: number, level: number, dt: number): number {
  'worklet';

  const target = clamp01(level);
  const seconds = target > glow ? riseSeconds : fallSeconds;

  return glow + (target - glow) * closed(dt, seconds);
}

const wrapped = (turn: number): number => {
  'worklet';

  return turn - Math.floor(turn);
};

// One frame: the point moves on along the edge and the light follows the level.
export function stepRim(motion: RimMotion, step: RimStep): RimMotion {
  'worklet';

  const dt = Math.min(longestFrame, Math.max(0, step.dt));

  return {
    turn: wrapped(motion.turn + (step.way * dt) / lapSeconds),
    glow: nextGlow(motion.glow, step.level, dt),
  };
}

export interface Box {
  width: number;
  height: number;
}

const half = 0.5;

/*
 * A place on a box's edge, from its centre, `distance` along from the middle of the top edge going clockwise. The
 * corners are taken as square: the light is soft enough that their rounding does not show in its angle.
 */
function edgePoint({ width, height }: Box, distance: number): [number, number] {
  'worklet';

  const right = width * half;
  const bottom = height * half;
  const corners = [right, right + height, right + height + width];
  const [first = 0, second = 0, third = 0] = corners;

  if (distance < first) return [distance, -bottom];

  if (distance < second) return [right, distance - first - bottom];

  if (distance < third) return [right - (distance - second), bottom];

  if (distance < third + height) return [-right, bottom - (distance - third)];

  return [distance - third - height - right, -bottom];
}

/*
 * The angle from the box's centre to the point `turn` of the way round its edge. A sweep turned by the angle alone
 * would race along the long sides, so the point is placed by distance and its angle read back.
 */
export function angleAt(turn: number, box: Box): number {
  'worklet';

  const around = 2 * (box.width + box.height);
  const [x, y] = edgePoint(box, wrapped(turn) * around);

  return Math.atan2(y, x);
}

// The tail's length as a share of a full turn: short at rest and longer as the light grows.
const restingTail = 0.16;

const loudestTail = 0.42;

export const tailOf = (glow: number): number => {
  'worklet';

  return restingTail + (loudestTail - restingTail) * clamp01(glow);
};

// Where the point sits in the sweep, clear of the seam where the sweep starts over.
export const headAt = 0.9;

// How far past the point the light is gone again.
const headEdge = 0.012;

// Where along the tail its colours change, from the point backwards.
const nearTail = 0.12;

const midTail = 0.5;

/*
 * The sweep's stops for a point going clockwise: nothing, then the tail growing brighter up to the point, then nothing
 * again at once. Seven stops, matching `sweepColours`.
 */
export function sweepStops(tail: number): number[] {
  'worklet';

  return [
    0,
    headAt - tail,
    headAt - tail * midTail,
    headAt - tail * nearTail,
    headAt,
    headAt + headEdge,
    1,
  ];
}

// The rim's own strength: readable at rest, full when loud.
const restingRim = 0.6;

export const rimStrength = (glow: number): number => {
  'worklet';

  return restingRim + (1 - restingRim) * clamp01(glow);
};

// The wash under the rim: barely there at rest.
const restingWash = 0.25;

export const washStrength = (glow: number): number => {
  'worklet';

  return restingWash + (1 - restingWash) * clamp01(glow);
};
