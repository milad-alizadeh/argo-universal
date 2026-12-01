import { describe, expect, it } from 'vitest';
import { rampAt, ringSegments, segmentCount } from './context-ring-ramp';

// Four colours that are easy to tell apart in a result: green, yellow, orange, red.
const green = [0, 200, 0];

const yellow = [240, 200, 0];

const orange = [240, 100, 0];

const red = [240, 0, 0];

const colours = [green, yellow, orange, red];

describe('rampAt', () => {
  it('gives each colour at its own place round the ring', () => {
    expect(rampAt(0, colours)).toEqual(green);
    expect(rampAt(0.5, colours)).toEqual(yellow);
    expect(rampAt(0.75, colours)).toEqual(orange);
    expect(rampAt(1, colours)).toEqual(red);
  });

  it('mixes two neighbours in between', () => {
    expect(rampAt(0.25, colours)).toEqual([120, 200, 0]);
  });

  it('holds the end colours outside the ring', () => {
    expect(rampAt(-1, colours)).toEqual(green);
    expect(rampAt(2, colours)).toEqual(red);
  });
});

describe('ringSegments', () => {
  it('draws nothing for an empty window', () => {
    expect(ringSegments(0, colours)).toEqual([]);
  });

  it('covers exactly the share used', () => {
    const used = 0.4;
    const segments = ringSegments(used, colours);
    const covered = segments.reduce((sum, { length }) => sum + length, 0);

    expect(covered).toBeCloseTo(used);
    expect(segments.at(-1)?.start).toBeLessThan(used);
  });

  it('covers the whole ring for a full window', () => {
    expect(ringSegments(1, colours)).toHaveLength(segmentCount);
    expect(ringSegments(3, colours)).toHaveLength(segmentCount);
  });

  it('keeps an arc its colour as the context grows', () => {
    const [early] = ringSegments(0.01, colours);
    const [later] = ringSegments(0.9, colours);

    expect(early?.colour).toEqual(later?.colour);
  });

  it('runs from green towards red', () => {
    const segments = ringSegments(1, colours);
    const [first, last] = [segments[0], segments.at(-1)];

    expect(first?.colour[1]).toBeGreaterThan(first?.colour[0] ?? 0);
    expect(last?.colour[0]).toBeGreaterThan(last?.colour[1] ?? 0);
  });
});
