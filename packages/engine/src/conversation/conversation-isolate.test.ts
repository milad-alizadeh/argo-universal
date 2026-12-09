import type { ConversationUpdate } from '@repo/contracts';
import { afterEach, describe, expect, it } from 'vitest';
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
  afterEach(() => {
    delete process.env.ARGO_CONVERSATION_ISOLATE;
  });

  it('stays off unless the Server process was started with the relay part', () => {
    expect(conversationRelayQuiet()).toBe(false);
    process.env.ARGO_CONVERSATION_ISOLATE = 'relay';
    expect(conversationRelayQuiet()).toBe(true);
    process.env.ARGO_CONVERSATION_ISOLATE = 'glow,relay';
    expect(conversationRelayQuiet()).toBe(true);
  });
});

describe('conversationStandingKey', () => {
  it('ignores the words being said', () => {
    expect(conversationStandingKey(update('Not'))).toBe(
      conversationStandingKey(update('Not yet')),
    );
  });
});
