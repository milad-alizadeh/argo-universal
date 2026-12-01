import { makeMutable } from 'react-native-reanimated';
import type { RimLightProps } from './rim-light-props';

// A steady, fairly loud level, so a still picture shows the light with a long tail.
const loud = makeMutable(0.7);

// No light: the rim rests as a hairline.
export const restingRim = {} satisfies RimLightProps;

// The `speech` tone, going clockwise.
export const warmRim = {
  tone: 'speech',
  direction: 'clockwise',
  level: loud,
} satisfies RimLightProps;

// The `info` tone, going the other way.
export const coolRim = {
  tone: 'info',
  direction: 'counterclockwise',
  level: loud,
} satisfies RimLightProps;

// A light that holds still: the whole edge in one colour.
export const steadyRim = {
  tone: 'warning',
  travels: false,
} satisfies RimLightProps;
