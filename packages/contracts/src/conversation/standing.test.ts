import { describe, expect, it } from 'vitest';
import type { ConversationUpdate } from './index';
import { conversationStandingKey } from './standing';

const update = (
  text: string,
  state: 'talking' | 'listening' = 'talking',
): ConversationUpdate => ({
  conversation: {
    conversationId: 'call-1',
    sessionId: 'session-1',
    status: 'connected',
    state,
    trouble: null,
    startedAt: '2026-12-09T00:00:00.000Z',
  },
  ended: null,
  enabled: true,
  partials: [{ speaker: 'voice', id: 'voice-1', rowId: 'row-1', text }],
  volume: 80,
  microphoneGain: 100,
});

describe('conversationStandingKey', () => {
  it('ignores the words being said', () => {
    expect(conversationStandingKey(update('Not'))).toBe(
      conversationStandingKey(update('Not yet')),
    );
  });

  it('changes when the call starts speaking', () => {
    expect(conversationStandingKey(update('Not', 'listening'))).not.toBe(
      conversationStandingKey(update('Not', 'talking')),
    );
  });
});
