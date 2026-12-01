import { useCSSVariable, useUniwind } from 'uniwind';
import { rgbOf } from '../../../css-rgb';
import { isRightToLeft } from '../../controls/fader/fader-direction';
import {
  boxes,
  gradientOf,
  placeShares,
  strengths,
  type UndertoneBoxes,
} from './undertone-picture';
import type {
  UndertoneLevel,
  UndertoneLight,
  UndertonePlace,
  UndertoneTone,
} from './undertone-props';

const tokens = {
  speech: '--color-speech',
  info: '--color-info',
} satisfies Record<UndertoneTone, string>;

// One tone's two layers as gradients, and the boxes they fill.
export interface LampPicture {
  wash: string;
  core: string;
  boxes: UndertoneBoxes;
}

// A tone's light in the theme's own colour; nothing until the theme reports it.
export function useLampPicture(
  tone: UndertoneTone,
  wide: boolean,
): LampPicture | undefined {
  const token = useCSSVariable(tokens[tone]);
  const { theme } = useUniwind();
  const colour = typeof token === 'string' ? rgbOf(token) : undefined;

  if (!colour) return undefined;

  const strength = strengths[theme === 'dark' ? 'dark' : 'light'];

  return {
    wash: gradientOf(colour, strength.wash),
    core: gradientOf(colour, strength.core, strength.lift),
    boxes: boxes[wide ? 'wide' : 'compact'],
  };
}

// How far along the surface a core sits, counted from the left: the leading edge is on the right where lines start there.
export function placeShare(place: UndertonePlace): number {
  const share = placeShares[place];

  return isRightToLeft() ? 1 - share : share;
}

// One tone's lamp: lit while the light is this tone's, and out otherwise.
export interface LampProps {
  tone: UndertoneTone;
  light?: UndertoneLight;
  level?: UndertoneLevel;
  wide: boolean;
}

// The lamp's own light, or none while the other tone's is showing.
export const lightOf = ({
  tone,
  light,
}: Pick<LampProps, 'tone' | 'light'>): UndertoneLight | undefined =>
  light?.tone === tone ? light : undefined;

// How often a level that is a function is read, in milliseconds: as often as a call's levels change.
export const sample = 100;
