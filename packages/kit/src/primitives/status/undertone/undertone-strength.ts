// How bright and how large a light's two layers are for a level, from 0 to 1. Both platforms draw from these.

// The share of a full wash that stays when no sound comes: the trace that says the surface is still listening.
const trace = 0.29;

// A breathing light moves between these shares of full.
const breathWash = { low: 0.3, high: 0.43 };

const breathCore = { low: 0.26, high: 0.46 };

// A core grows from this share of its size as its level rises.
const smallest = 0.82;

// Below this a level is the room's noise and counts as silence.
const gate = 0.04;

const between = (low: number, high: number, share: number): number => {
  'worklet';

  return low + (high - low) * share;
};

// A level with the room's noise taken out, held within 0 and 1.
export function heard(level: number): number {
  'worklet';

  return level < gate ? 0 : Math.min(1, level);
}

export function washStrength(level: number, breathes: boolean): number {
  'worklet';

  return breathes
    ? between(breathWash.low, breathWash.high, level)
    : between(trace, 1, level);
}

export function coreStrength(level: number, breathes: boolean): number {
  'worklet';

  return breathes ? between(breathCore.low, breathCore.high, level) : level;
}

export function coreScale(level: number): number {
  'worklet';

  return between(smallest, 1, level);
}

// A light rises quickly with a voice and falls slowly after it, in milliseconds.
export const attack = 90;

export const release = 320;

// A light fades in and out, and its core moves along the edge, over this long.
export const fade = 360;

// One breath, in and out.
export const breath = 3000;

// With Reduce Motion a light neither follows a level nor breathes: it holds this level.
export const steadyLevel = 0.5;
