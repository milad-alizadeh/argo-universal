import { describe, expect, it } from 'vitest';
import { followEnd, iosFeedEndMotion } from './feed-end-motion';

describe('iOS Feed end motion', () => {
  it('retargets animated follow during a Conversation only', () => {
    expect(iosFeedEndMotion(false, 'conversation')).toMatchObject({
      animated: true,
      retargetOnGrowth: true,
    });
    expect(iosFeedEndMotion(false, 'turn')).toMatchObject({ animated: true });
    expect(iosFeedEndMotion(false, 'turn').retargetOnGrowth).toBeUndefined();
    expect(iosFeedEndMotion(false)).toBe(followEnd);
  });

  it('uses immediate follow when Reduce Motion is on', () => {
    expect(iosFeedEndMotion(true, 'conversation')).toBe(followEnd);
  });
});
