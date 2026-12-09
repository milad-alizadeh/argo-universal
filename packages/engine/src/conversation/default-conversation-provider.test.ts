import { describe, expect, it } from 'vitest';
import { MemoryVoices } from '#mocks/memory-voices';
import { ScriptedAuth } from '#mocks/scripted-auth';
import { defaultConversationProviders } from './engine-input';
import { FakeConversationProvider } from './fake-provider';
import { GptLiveProvider } from './providers/gpt-live/gpt-live-provider';
import { GrokProvider } from './providers/grok/grok-provider';
import { grokSignInReason } from './providers/grok/grok-reasons';

describe('the Conversation providers a Server has by default', () => {
  it('are the fake alone when ARGO_CONVERSATION_PROVIDER asks for it', () => {
    const providers = defaultConversationProviders({
      environment: { ARGO_CONVERSATION_PROVIDER: 'fake' },
    });

    expect(providers.all).toHaveLength(1);
    expect(providers.chosen(null)).toBeInstanceOf(FakeConversationProvider);
  });

  it('are GPT-Live, then Grok voice, and building them asks Codex and the sign-in for nothing', () => {
    const auth = new ScriptedAuth([]);
    let reads = 0;

    const providers = defaultConversationProviders({
      environment: {},
      auth,
      voices: new MemoryVoices(),
      readSignIn: () => {
        reads += 1;

        return { present: false, reason: grokSignInReason };
      },
    });

    expect(providers.all.map((provider) => provider.id)).toEqual([
      'gpt-live',
      'grok',
    ]);
    expect(providers.chosen(null)).toBeInstanceOf(GptLiveProvider);
    expect(providers.chosen('grok')).toBeInstanceOf(GrokProvider);
    expect(auth.asked).toBe(0);
    expect(reads).toBe(0);
  });

  it('refuses to build Grok voice without a place to keep the choice', () => {
    expect(() =>
      defaultConversationProviders({ environment: { NODE_ENV: 'test' } }),
    ).toThrow('Grok voice keeps its choice on the Server.');
  });
});
