import { describe, expect, it } from 'vitest';
import { ScriptedAuth } from '#mocks/scripted-auth';
import { defaultConversationProviders } from './engine-input';
import { FakeConversationProvider } from './fake-provider';
import { GptLiveProvider } from './providers/gpt-live/gpt-live-provider';

describe('the Conversation providers a Server has by default', () => {
  it('are the fake alone when ARGO_CONVERSATION_PROVIDER asks for it', () => {
    const providers = defaultConversationProviders({
      ARGO_CONVERSATION_PROVIDER: 'fake',
    });

    expect(providers.all).toHaveLength(1);
    expect(providers.chosen(null)).toBeInstanceOf(FakeConversationProvider);
  });

  it('are GPT-Live alone otherwise, the default, and building it asks Codex for nothing', () => {
    const auth = new ScriptedAuth([]);

    const providers = defaultConversationProviders({}, auth);

    expect(providers.all).toHaveLength(1);
    expect(providers.chosen(null)).toBeInstanceOf(GptLiveProvider);
    expect(auth.asked).toBe(0);
  });
});
