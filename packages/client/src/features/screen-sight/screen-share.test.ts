import { describe, expect, it } from 'vitest';
import { screenShareIdleMs, screenShareStop } from './screen-share';

const share = { sessionId: 'a', inConversation: false, lastAskedAt: 1_000 };

describe('screenShareStop', () => {
  it('lets a share run while frames are asked for', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs - 1)).toBe(false);
  });

  it('stops a share nobody asked a frame of for the idle period', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs)).toBe(true);
  });
});
