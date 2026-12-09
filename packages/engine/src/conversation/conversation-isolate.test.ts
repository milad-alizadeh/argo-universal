import type { ConversationUpdate } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  conversationRelayQuiet,
  conversationStandingKey,
} from './conversation-isolate';

const update = (text: string): ConversationUpdate => ({
  conversation: {
    conversationId: 'call-1',
    sessionId: 'session-1',
    status: 'connected',
    state: 'talking',
    trouble: null,
    startedAt: '2026-12-09T00:00:00.000Z',
  },
  ended: null,
  enabled: true,
  partials: [{ speaker: 'voice', id: 'voice-1', rowId: 'row-1', text }],
  volume: 80,
  microphoneGain: 100,
});

describe('conversationRelayQuiet', () => {
  it('stays off unless the list names relay', () => {
    expect(conversationRelayQuiet('')).toBe(false);
    expect(conversationRelayQuiet('relay')).toBe(true);
    expect(conversationRelayQuiet('glow,relay')).toBe(true);
  });
});

describe('conversationStandingKey', () => {
  it('ignores the words being said', () => {
    expect(conversationStandingKey(update('Not'))).toBe(
      conversationStandingKey(update('Not yet')),
    );
  });
});
