import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { describe, expect, it, vi } from 'vitest';
import { followEnd } from './feed-end-motion';
import { useFeedEndMotion } from './use-feed-end-motion.ios';

vi.mock('@repo/kit/use-reduced-motion-now', () => ({
  useReducedMotionNow: vi.fn(),
}));

const list = { current: null };

describe('iOS Feed end motion', () => {
  it('retargets animated follow during a Conversation only', () => {
    vi.mocked(useReducedMotionNow).mockReturnValue(false);

    expect(useFeedEndMotion(list, true, 'conversation')).toMatchObject({
      animated: true,
      retargetOnGrowth: true,
    });
    expect(useFeedEndMotion(list, true, 'turn')).toMatchObject({
      animated: true,
    });
    expect(
      useFeedEndMotion(list, true, 'turn').retargetOnGrowth,
    ).toBeUndefined();
    expect(useFeedEndMotion(list, false, undefined)).toBe(followEnd);
  });

  it('uses immediate follow when Reduce Motion is on', () => {
    vi.mocked(useReducedMotionNow).mockReturnValue(true);

    expect(useFeedEndMotion(list, true, 'conversation')).toBe(followEnd);
  });
});
