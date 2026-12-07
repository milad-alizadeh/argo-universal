import { describe, expect, it } from 'vitest';
import { screenShareIdleMs, screenShareStop } from './screen-share';

const share = { sessionId: 'a', inConversation: false, lastAskedAt: 1_000 };

describe('screenShareStop', () => {
  it('lets a share run while frames are asked for', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs - 1, null)).toBe(
      null,
    );
  });

  it('stops a share nobody asked a frame of for the idle period', () => {
    expect(screenShareStop(share, 1_000 + screenShareIdleMs, null)).toBe(
      'idle',
    );
  });

  it('stops a share started in a Conversation once that Conversation ends', () => {
    const talking = { ...share, inConversation: true };

    expect(screenShareStop(talking, 1_000, 'a')).toBe(null);
    expect(screenShareStop(talking, 1_000, null)).toBe('conversation-ended');
    expect(screenShareStop(talking, 1_000, 'b')).toBe('conversation-ended');
  });

  it('keeps a share started without a Conversation when none runs', () => {
    expect(screenShareStop(share, 1_000, null)).toBe(null);
  });
});
