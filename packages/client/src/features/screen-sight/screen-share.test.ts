import { describe, expect, it } from 'vitest';
import {
  screenShareEnd,
  screenShareIdleMs,
  screenShareStop,
} from './screen-share';

const share = { sessionId: 'a', inConversation: false, lastAskedAt: 1_000 };

describe('screenShareStop', () => {
  it('lets a share run while frames are asked for', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs - 1)).toBe(false);
  });

  it('stops a share nobody asked a frame of for the idle period', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs)).toBe(true);
  });
});

describe('screenShareEnd', () => {
  it('names the idle period as the reason a share stops', () => {
    expect(screenShareEnd(share, 1_000 + screenShareIdleMs, false)).toEqual({
      cause: 'idle',
    });
  });

  it('names the Conversation’s end as the reason, before idleness', () => {
    expect(screenShareEnd(share, 1_000 + screenShareIdleMs, true)).toEqual({
      cause: 'conversation',
    });
  });

  it('keeps a share in use running', () => {
    expect(screenShareEnd(share, 1_001, false)).toBeNull();
  });
});
