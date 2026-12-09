import { describe, expect, it } from 'vitest';
import {
  offer,
  openConversationSession,
  startConversationEngine,
} from '#mocks/conversation-engine';
import { FakeConversationProvider } from './fake-provider';

// A second fake under its own id, standing in for a provider a Server used to have.
class OtherConversationProvider extends FakeConversationProvider {
  public override readonly id = 'other';
}

// How a Server with one Conversation provider picks it; GPT-Live is that one provider on every Server today.
describe('The Conversation provider a Server picks', () => {
  it('is its one provider, listed alone, and kept when the person chooses it', async () => {
    const { host } = await startConversationEngine();

    await host.caller.conversation.setSettings({ provider: 'fake' });

    const settings = await host.caller.conversation.getSettings();
    expect(settings.provider).toBe('fake');
    expect(settings.providers.map(({ id }) => id)).toEqual(['fake']);
  });

  it('starts the call on the provider Settings show', async () => {
    const voice = await startConversationEngine();
    const { sessionId } = await openConversationSession(voice);

    await voice.host.caller.conversation.start({ sessionId, offer });

    expect(voice.provider.calls).toHaveLength(1);
    expect(voice.provider.call.request.offer).toBe(offer);
  });

  it('is still its provider when the stored choice names one it no longer has', async () => {
    const first = await startConversationEngine();
    await first.host.caller.conversation.setSettings({ provider: 'fake' });
    await first.host.stop();

    const voice = await startConversationEngine(
      new OtherConversationProvider({ connect: 'manual' }),
      first.host.home,
    );

    const { sessionId } = await openConversationSession(voice);

    expect((await voice.host.caller.conversation.getSettings()).provider).toBe(
      'other',
    );
    await voice.host.caller.conversation.start({ sessionId, offer });
    expect(voice.provider.calls).toHaveLength(1);
  });
});
