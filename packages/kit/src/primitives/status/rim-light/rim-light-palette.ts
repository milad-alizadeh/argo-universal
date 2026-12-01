import { useMemo } from 'react';
import { useCSSVariable } from 'uniwind';
import { cssColourOf, mixRgb, type Rgb, rgbOf } from '../../../css-rgb';
import type { RimLightTone } from './rim-light-props';

// The colours a rim is drawn with, as Skia reads them.
export interface RimPalette {
  // The hairline the rim rests as.
  rest: string;
  // The whole edge, faintly, while a light is on.
  base: string;
  // The whole edge at full strength, for a light that holds still.
  steady: string;
  // The travelling point and its tail, one colour per stop of `sweepStops`.
  sweep: string[];
}

const tones = ['speech', 'info', 'warning', 'danger'] as const;

const tokens = [
  ...tones.map((tone) => `--color-${tone}`),
  '--color-done',
  '--color-foreground',
];

const grey = 128;

const fallback: Rgb = [grey, grey, grey];

const full = 255;

const white: Rgb = [full, full, full];

const colourOf = (value: string | number | undefined): Rgb =>
  (typeof value === 'string' ? rgbOf(value) : undefined) ?? fallback;

// How much of each neighbour a stop takes: the point is nearly white, the far tail leans to the `done` violet.
const pointWhite = 0.8;

const tailViolet = 0.6;

const restStrength = 0.12;

const baseStrength = 0.22;

const tailStrength = 0.55;

function sweepOf(tone: Rgb, violet: Rgb): string[] {
  const clear = cssColourOf(tone, 0);

  return [
    clear,
    clear,
    cssColourOf(mixRgb(tone, violet, tailViolet), tailStrength),
    cssColourOf(tone, 1),
    cssColourOf(mixRgb(tone, white, pointWhite), 1),
    clear,
    clear,
  ];
}

// The theme's colours for a light of this tone, read again when the theme changes.
export function useRimPalette(tone: RimLightTone): RimPalette {
  const values = useCSSVariable(tokens);

  return useMemo(() => {
    const colour = colourOf(values[tones.indexOf(tone)]);
    const [violet, foreground] = values.slice(tones.length).map(colourOf);

    return {
      rest: cssColourOf(foreground ?? fallback, restStrength),
      base: cssColourOf(colour, baseStrength),
      steady: cssColourOf(colour, 1),
      sweep: sweepOf(colour, violet ?? fallback),
    };
  }, [tone, values]);
}

const radii = { sheet: '--radius-sheet', container: '--radius-2xl' } as const;

// The tokens' values, for a theme that has not resolved them yet.
const fallbackRadii = { sheet: 28, container: 18 } as const;

// The box's corner radius in points, from the same token its surface rounds with.
export function useRimRadius(corners: keyof typeof radii): number {
  const value = Number.parseFloat(String(useCSSVariable(radii[corners])));

  return Number.isFinite(value) ? value : fallbackRadii[corners];
}
