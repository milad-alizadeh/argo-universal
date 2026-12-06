import { describe, expect, test } from 'vitest';
import { feedEndSpace } from './feed-end-space';

const covers = [48, 80, 128];

const fadeEnds = [undefined, 30, 82, 140];

// No pill, or the pill's 32 and the gap above the Composer.
const pillLifts = [0, 44];

describe('Feed end clearance', () => {
  test('rests the last row above the pill, or the Composer, by the gap at the Feed end', () => {
    const gap = 24;

    for (const cover of covers)
      for (const gradualFadeEnd of fadeEnds)
        for (const lift of pillLifts) {
          const endSpace = feedEndSpace({ cover, gap, gradualFadeEnd }) + lift;

          // The pill's top is its lift above the Composer's cover.
          expect(endSpace).toBeGreaterThanOrEqual(cover + lift + gap);
        }
  });

  test('keeps the last row below the end of a gradual fade that reaches higher', () => {
    expect(feedEndSpace({ cover: 80, gap: 24, gradualFadeEnd: 140 })).toBe(140);
  });
});
