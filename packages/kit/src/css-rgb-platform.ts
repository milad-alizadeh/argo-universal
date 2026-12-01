import type { Rgb } from './css-rgb';

// A phone reports its colours as hex or `rgb()`, which `css-rgb.ts` reads itself.
export const canvasRgbOf = (_css: string): Rgb | undefined => undefined;
