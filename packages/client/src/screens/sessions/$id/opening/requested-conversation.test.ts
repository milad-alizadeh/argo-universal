import { describe, expect, it, vi } from 'vitest';
import {
  type RequestedConversationFacts,
  requestedConversation,
} from './requested-conversation';

const start = { kind: 'start', onStart: vi.fn<() => void>() } as const;

const elsewhere = {
  kind: 'elsewhere',
  title: 'Fix the build',
  onOpen: vi.fn<() => void>(),
} as const;

const ready: RequestedConversationFacts = {
  requested: true,
  focused: true,
  expired: false,
  ready: true,
  slot: start,
};

describe('a Conversation New Session was opened to start', () => {
  it('presses the voice button once the Session can open and the button is offered', () => {
    expect(requestedConversation(ready)).toBe('press');
  });

  it('does nothing when the page was not opened for a Conversation', () => {
    expect(requestedConversation({ ...ready, requested: false })).toBe('none');
  });

  it('waits while the Server, Project or Agent is still settling', () => {
    expect(requestedConversation({ ...ready, ready: false })).toBe('wait');
  });

  it('waits while the voice button is not offered yet', () => {
    expect(requestedConversation({ ...ready, slot: undefined })).toBe('wait');
  });

  it('drops the request once it has waited too long, so no Conversation starts by surprise later', () => {
    expect(
      requestedConversation({ ...ready, ready: false, expired: true }),
    ).toBe('drop');
  });

  it('drops the request when a Conversation already runs in another Session', () => {
    expect(requestedConversation({ ...ready, slot: elsewhere })).toBe('drop');
  });

  it('drops the request once the person has left the page', () => {
    expect(requestedConversation({ ...ready, focused: false })).toBe('drop');
  });
});
