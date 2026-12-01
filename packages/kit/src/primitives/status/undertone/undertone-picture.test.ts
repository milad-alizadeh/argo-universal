import { describe, expect, it } from 'vitest';
import { cssColourOf } from '../../../css-rgb';
import { gradientOf } from './undertone-picture';

const orange = [255, 105, 0];

// The same orange with its centre 40% of the way to white.
const lifted = [255, 165, 102];

const stopsOf = (gradient: string): string[] =>
  [...gradient.matchAll(/rgba\([^)]*\) \d+%/gu)].map(([stop]) => stop);

describe('gradientOf', () => {
  it('is an ellipse that fills its box', () => {
    expect(gradientOf(orange, 0.5)).toMatch(
      /^radial-gradient\(ellipse closest-side at center, /u,
    );
  });

  it('is full strength at the centre and nothing at the edge', () => {
    const stops = stopsOf(gradientOf(orange, 0.5));

    expect(stops[0]).toBe(`${cssColourOf(orange, 0.5)} 0%`);
    expect(stops.at(-1)).toBe(`${cssColourOf(orange, 0)} 100%`);
  });

  it('only ever fades outwards', () => {
    const alphas = stopsOf(gradientOf(orange, 0.5)).map((stop) =>
      Number(/, ([\d.]+)\)/u.exec(stop)?.[1]),
    );

    expect(alphas).toEqual([...alphas].sort((a, b) => b - a));
  });

  it('lifts only the centre toward white', () => {
    const stops = stopsOf(gradientOf(orange, 0.5, 0.4));

    expect(stops[0]).toBe(`${cssColourOf(lifted, 0.5)} 0%`);
    expect(stops.at(-1)).toBe(`${cssColourOf(orange, 0)} 100%`);
  });
});
