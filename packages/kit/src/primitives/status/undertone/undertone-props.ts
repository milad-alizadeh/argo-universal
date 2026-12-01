import type { SharedValue } from 'react-native-reanimated';

// The colour of a light: the person's speech, or the Agent's.
export type UndertoneTone = 'speech' | 'info';

// Where along the surface's bottom edge a light is brightest.
export type UndertonePlace = 'start' | 'centre' | 'end';

export interface UndertoneLight {
  tone: UndertoneTone;
  place: UndertonePlace;
  // Breathes slowly on its own, and follows no level.
  breathes?: boolean;
}

// How loud the sound a light follows is, from 0 to 1: a shared value written on the UI thread, or a function a page reads.
export type UndertoneLevel = SharedValue<number> | (() => number);

// A soft light under a surface's bottom edge. It draws nothing over the surface's content and takes no touches.
export interface UndertoneProps {
  // The light to draw. With none the surface rests.
  light?: UndertoneLight;
  // What the light swells and dips with. With none it stays a trace.
  level?: UndertoneLevel;
  // A wide window's surface is broader than a phone's, and so is its light.
  wide?: boolean;
  // What the light means, in words, for a screen reader. With none the light is hidden from it.
  accessibilityLabel?: string;
}
