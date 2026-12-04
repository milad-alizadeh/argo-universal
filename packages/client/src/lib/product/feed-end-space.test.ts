import { describe, expect, test } from 'vitest';
import { feedEndSpace } from './feed-end-space';

describe('Feed end clearance', () => {
  test('keeps the last row above the measured phone tray during a Conversation', () => {
    // The Composer and tray cover 128 points. The card fade starts 82 points
    // from the bottom, inside that cover.
    expect(
      feedEndSpace({
        cover: 128,
        gap: 24,
        gradualFadeEnd: 82,
        hasPhoneTray: true,
      }),
    ).toBe(152);
  });

  test('keeps the existing gradual clearance without a phone tray', () => {
    expect(
      feedEndSpace({
        cover: 80,
        gap: 24,
        gradualFadeEnd: 82,
        hasPhoneTray: false,
      }),
    ).toBe(82);
  });
});
