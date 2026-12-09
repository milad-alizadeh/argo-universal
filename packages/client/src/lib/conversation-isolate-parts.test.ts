import type { ConversationUpdate } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  conversationPartDisabled,
  conversationStandingKey,
  conversationUpdateGate,
} from './conversation-isolate-parts';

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

describe('conversationPartDisabled', () => {
  it('leaves every part on when the list is empty', () => {
    expect(conversationPartDisabled('', 'glow')).toBe(false);
    expect(conversationPartDisabled('', 'levels')).toBe(false);
    expect(conversationPartDisabled('', 'row')).toBe(false);
    expect(conversationPartDisabled('', 'state')).toBe(false);
  });

  it('turns off one named part', () => {
    expect(conversationPartDisabled('levels', 'levels')).toBe(true);
    expect(conversationPartDisabled('levels', 'glow')).toBe(false);
  });

  it('treats drawing as the glow and the row, and leaves the call and its levels running', () => {
    expect(conversationPartDisabled('drawing', 'glow')).toBe(true);
    expect(conversationPartDisabled('drawing', 'row')).toBe(true);
    expect(conversationPartDisabled('drawing', 'levels')).toBe(false);
    expect(conversationPartDisabled('drawing', 'state')).toBe(false);
  });

  it('turns every phone part off together', () => {
    expect(conversationPartDisabled('all', 'glow')).toBe(true);
    expect(conversationPartDisabled('all', 'levels')).toBe(true);
    expect(conversationPartDisabled('all', 'row')).toBe(true);
    expect(conversationPartDisabled('all', 'state')).toBe(true);
  });
});

describe('conversationUpdateGate', () => {
  it('forwards every update when it is not quiet', () => {
    const gate = conversationUpdateGate(false);

    expect(gate(update('Not'))?.partials).toEqual(update('Not').partials);
    expect(gate(update('Not yet'))?.partials).toEqual(
      update('Not yet').partials,
    );
  });

  it('keeps the first standing and drops later word-only updates', () => {
    const gate = conversationUpdateGate(true);
    const first = gate(update('Not'));

    expect(first?.partials).toEqual([]);
    expect(gate(update('Not yet'))).toBeUndefined();
    expect(gate(update('Not', 'listening'))?.conversation?.state).toBe(
      'listening',
    );
  });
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
