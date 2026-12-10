import {
  defaultConversationOptions,
  type ConversationSettings,
} from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { conversationLoadState } from './conversation-settings-state';

const loadedSettings: ConversationSettings = {
  enabled: true,
  provider: null,
  voice: null,
  language: 'auto',
  providers: [],
  voices: [],
  instructions: '',
  options: defaultConversationOptions,
};

const loadedQuery = {
  data: loadedSettings,
  isError: false,
  refetch: (): void => {},
};

describe('conversationLoadState', () => {
  it('keeps loaded settings on screen while the Connection is resuming from background', () => {
    expect(conversationLoadState('resuming', loadedQuery)).toEqual({
      status: 'loaded',
      settings: loadedSettings,
    });
  });

  it('shows disconnected when the Connection is offline or reconnecting', () => {
    expect(conversationLoadState('reconnecting', loadedQuery)).toEqual({
      status: 'disconnected',
    });
    expect(conversationLoadState('offline', loadedQuery)).toEqual({
      status: 'disconnected',
    });
  });
});
