import { describe, expect, it } from 'vitest';
import {
  angleAt,
  headAt,
  restingMotion,
  rimStrength,
  stepRim,
  sweepStops,
  tailOf,
  washStrength,
} from './rim-light-motion';

const frame = 1 / 60;

const clockwise = { dt: frame, level: 0, way: 1 };

const box = { width: 300, height: 100 };

describe('stepRim', () => {
  it('moves the point on, clockwise or the other way', () => {
    const start = { turn: 0.5, glow: 0 };

    expect(stepRim(start, clockwise).turn).toBeGreaterThan(start.turn);
    expect(stepRim(start, { ...clockwise, way: -1 }).turn).toBeLessThan(
      start.turn,
    );
  });

  it('wraps round the edge in both directions', () => {
    const forward = stepRim({ turn: 0.9999, glow: 0 }, clockwise).turn;
    const back = stepRim(restingMotion, { ...clockwise, way: -1 }).turn;

    expect(forward).toBeGreaterThanOrEqual(0);
    expect(forward).toBeLessThan(0.01);
    expect(back).toBeGreaterThan(0.99);
    expect(back).toBeLessThan(1);
  });

  it('rises to a loud level faster than it lets go of one', () => {
    const risen = stepRim(restingMotion, { ...clockwise, level: 1 }).glow;
    const fallen = 1 - stepRim({ turn: 0, glow: 1 }, clockwise).glow;

    expect(risen).toBeGreaterThan(fallen);
    expect(risen).toBeLessThan(1);
  });

  it('keeps the light within 0 and 1 whatever level it reads', () => {
    let motion = restingMotion;

    for (let step = 0; step < 600; step++)
      motion = stepRim(motion, { ...clockwise, level: 5 });

    expect(motion.glow).toBeLessThanOrEqual(1);
    expect(motion.glow).toBeGreaterThan(0.99);
  });

  it('treats a long frame as a pause, not a jump', () => {
    const paused = stepRim(restingMotion, { ...clockwise, dt: 10 }).turn;

    expect(paused).toBeLessThan(0.05);
  });
});

describe('angleAt', () => {
  it('starts at the middle of the top edge and goes clockwise', () => {
    expect(angleAt(0, box)).toBeCloseTo(-Math.PI / 2);
    expect(angleAt(0.25, box)).toBeCloseTo(0);
    expect(angleAt(0.5, box)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(angleAt(0.75, box))).toBeCloseTo(Math.PI);
  });

  it('spends as long on a long side as its length asks', () => {
    // An eighth of the way round a 300 by 100 box is 100 along from the top's middle: still on the top edge.
    expect(angleAt(0.125, box)).toBeCloseTo(Math.atan2(-50, 100));
  });
});

describe('the sweep', () => {
  it('grows its tail with the light', () => {
    expect(tailOf(1)).toBeGreaterThan(tailOf(0));
    expect(tailOf(0)).toBeGreaterThan(0);
  });

  it('keeps its stops in order and inside one turn', () => {
    for (const glow of [0, 0.5, 1]) {
      const stops = sweepStops(tailOf(glow));

      expect(stops).toEqual([...stops].sort((a, b) => a - b));
      expect(stops[0]).toBe(0);
      expect(stops.at(-1)).toBe(1);
      expect(stops).toContain(headAt);
    }
  });

  it('is brighter when louder, and readable at rest', () => {
    expect(rimStrength(1)).toBe(1);
    expect(rimStrength(0)).toBeGreaterThan(0);
    expect(washStrength(1)).toBeGreaterThan(washStrength(0));
  });
});
