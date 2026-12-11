import { describe, expect, it } from 'vitest';
import { conversationRelayQuiet } from './conversation-isolate';

describe('conversationRelayQuiet', () => {
  it('stays off unless the list names relay', () => {
    expect(conversationRelayQuiet('')).toBe(false);
    expect(conversationRelayQuiet('relay')).toBe(true);
    expect(conversationRelayQuiet('glow,relay')).toBe(true);
  });
});
