import { describe, expect, test } from 'vitest';
import { feedEndSpace } from './feed-end-space';

const covers = [48, 80, 128];

const fadeEnds = [undefined, 30, 82, 140];

// The pill's 32 and the gap above the Composer lift its top that far over the cover.
const pillLift = 44;

describe('Feed end clearance', () => {
  test('rests the last row above the pill, or the Composer, by the gap at the Feed end', () => {
    const gap = 24;

    for (const cover of covers)
      for (const gradualFadeEnd of fadeEnds)
        for (const lift of [0, pillLift]) {
          const endSpace = feedEndSpace({ cover, gap, gradualFadeEnd }) + lift;
          const pillTop = cover + lift;

          expect(endSpace).toBeGreaterThanOrEqual(pillTop + gap);
        }
  });

  test('keeps the last row below the end of a gradual fade that reaches higher', () => {
    expect(feedEndSpace({ cover: 80, gap: 24, gradualFadeEnd: 140 })).toBe(140);
  });
});
