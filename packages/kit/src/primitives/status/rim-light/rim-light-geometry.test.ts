import { describe, expect, it } from 'vitest';
import {
  centreOf,
  frameOf,
  rimOutset,
  rimWidth,
  sweepTransform,
} from './rim-light-geometry';

const canvas = { width: 332, height: 132 };

const radius = 28;

describe('frameOf', () => {
  it('lays the line just inside the box the canvas overhangs', () => {
    const { rect, rx } = frameOf(canvas, radius);

    expect(rect.x).toBe(rimOutset + rimWidth / 2);
    expect(rect.width).toBe(canvas.width - 2 * rect.x);
    expect(rect.height).toBe(canvas.height - 2 * rect.y);
    expect(rx).toBe(radius - rimWidth / 2);
  });

  it('draws nothing before the canvas has a size', () => {
    const { rect } = frameOf({ width: 0, height: 0 }, radius);

    expect(rect.width).toBe(0);
    expect(rect.height).toBe(0);
  });
});

describe('sweepTransform', () => {
  it('only turns the sweep going clockwise', () => {
    expect(sweepTransform(0.3, canvas, 1)).toHaveLength(1);
  });

  it('flips the sweep going the other way, so the tail trails', () => {
    expect(sweepTransform(0.3, canvas, -1)).toContainEqual({ scaleY: -1 });
  });

  it('turns about the centre of the canvas', () => {
    expect(centreOf(canvas)).toEqual({ x: 166, y: 66 });
  });
});
