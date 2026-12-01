import { cssColourOf, mixRgb, type Rgb } from '../../../css-rgb';
import type { UndertonePlace } from './undertone-props';

/*
 * A light's share of its strength at each step out from its centre, by percent of the way to its edge. It is the
 * design's ellipse (full at the centre, 39% at 55% of the way, nothing at the edge) with the design's blur worked
 * into the numbers, so no blur runs in the App.
 */
const falloff = {
  0: 1,
  10: 0.95,
  20: 0.84,
  30: 0.69,
  40: 0.56,
  50: 0.43,
  60: 0.3,
  70: 0.19,
  80: 0.09,
  90: 0.02,
  100: 0,
};

const brightest = 255;

const white: Rgb = [brightest, brightest, brightest];

// A core's centre is lifted toward white on a dark surface, and is the plain tone by this far out.
const liftReach = 0.55;

const percent = 100;

const stopOf = (colour: Rgb, strength: number, at: number): string =>
  `${cssColourOf(colour, strength)} ${String(Math.round(at * percent))}%`;

// One light as a radial gradient that fills its box: `peak` is the strength at its centre, `lift` how far the centre leans to white.
export function gradientOf(colour: Rgb, peak: number, lift = 0): string {
  const stops = Object.entries(falloff).map(([step, share]) => {
    const at = Number(step) / percent;
    const whiteness = lift * Math.max(0, 1 - at / liftReach);

    return stopOf(mixRgb(colour, white, whiteness), peak * share, at);
  });

  return `radial-gradient(ellipse closest-side at center, ${stops.join(', ')})`;
}

// A light's box against the surface's bottom edge: how far it reaches past each side, its size, and how far its centre sits below the edge.
export interface WashBox {
  outset: number;
  height: number;
  below: number;
}

export interface CoreBox {
  width: number;
  height: number;
  below: number;
}

export interface UndertoneBoxes {
  wash: WashBox;
  core: CoreBox;
}

// The design's boxes with the room its blur took: a phone's Composer, and a wide window's with its tray beneath.
export const boxes = {
  compact: {
    wash: { outset: 64, height: 215, below: 14 },
    core: { width: 259, height: 149, below: 0 },
  },
  wide: {
    wash: { outset: 53, height: 232, below: 5 },
    core: { width: 392, height: 152, below: -18 },
  },
} satisfies Record<'compact' | 'wide', UndertoneBoxes>;

// How strong each layer is at its centre when its light is full, and how far a core leans to white.
export interface UndertoneStrengths {
  wash: number;
  core: number;
  lift: number;
}

export const strengths = {
  dark: { wash: 0.54, core: 0.63, lift: 0.42 },
  light: { wash: 0.48, core: 0.42, lift: 0 },
} satisfies Record<'dark' | 'light', UndertoneStrengths>;

// How far along the surface a core's centre sits, from its leading edge.
export const placeShares = {
  start: 0.23,
  centre: 0.5,
  end: 0.77,
} satisfies Record<UndertonePlace, number>;
