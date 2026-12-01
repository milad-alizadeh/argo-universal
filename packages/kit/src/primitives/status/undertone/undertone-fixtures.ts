import type { UndertoneProps } from './undertone-props';

// A level that holds, so a story shows one moment of a voice.
const loud = (): number => 0.9;

const silent = (): number => 0;

// The surface rests: no light.
export const restingUndertone = {} satisfies UndertoneProps;

// The person speaks: orange, brightest under the trailing end.
export const speechUndertone = {
  light: { tone: 'speech', place: 'end' },
  level: loud,
} satisfies UndertoneProps;

// The other voice speaks: blue, brightest under the leading end.
export const infoUndertone = {
  light: { tone: 'info', place: 'start' },
  level: loud,
} satisfies UndertoneProps;

// Nobody speaks yet something is working: a faint blue in the middle that breathes.
export const breathingUndertone = {
  light: { tone: 'info', place: 'centre', breathes: true },
} satisfies UndertoneProps;

// Nobody speaks: a trace of orange, and no core.
export const quietUndertone = {
  light: { tone: 'speech', place: 'end' },
  level: silent,
} satisfies UndertoneProps;
