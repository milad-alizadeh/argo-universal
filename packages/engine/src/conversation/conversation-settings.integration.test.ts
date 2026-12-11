import { describe, expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import {
  callOf,
  offer,
  openConversationSession,
  startConversationEngine,
} from '#mocks/conversation-engine';
import { finishSubscription } from '#mocks/list-observation';
import { FakeConversationProvider } from './fake-provider';

const twoVoices = [
  { id: 'first', label: 'First' },
  { id: 'second', label: 'Second' },
];

const signInReason = 'Codex needs to be installed and signed in';

const withTwoVoices = (): ReturnType<typeof startConversationEngine> =>
  startConversationEngine(
    new FakeConversationProvider({ connect: 'manual', voices: twoVoices }),
  );

describe('Conversation settings', () => {
  it("start on, with the provider and the account's voices for the App's language", async () => {
    const { host, provider } = await withTwoVoices();

    expect(
      await host.caller.conversation.getSettings({ locale: 'en-GB' }),
    ).toEqual({
      enabled: true,
      provider: 'fake',
      voice: 'first',
      language: 'auto',
      providers: [
        {
          id: 'fake',
          label: 'Fake Conversation provider',
          experimental: true,
          availability: { usable: true },
        },
      ],
      voices: twoVoices,
      instructions: '',
      options: expect.any(Object),
    });
    expect(provider.account.locales).toContain('en-GB');
    expect((await host.caller.conversation.status()).enabled).toBe(true);
  });

  it('keeps the voice and the language on the account, not on the Server', async () => {
    const { host, provider } = await withTwoVoices();

    await host.caller.conversation.setSettings({
      voice: 'second',
      language: 'en',
    });

    expect(provider.account).toMatchObject({ voice: 'second', language: 'en' });
    expect(await host.caller.conversation.getSettings()).toMatchObject({
      voice: 'second',
      language: 'en',
    });
  });

  it('offers no voices, and still opens, while the account cannot be read', async () => {
    const { host, provider } = await withTwoVoices();
    provider.configure({ failVoices: true });

    expect(await host.caller.conversation.getSettings()).toMatchObject({
      provider: 'fake',
      voice: null,
      voices: [],
    });
  });

  it('keeps what the person chose', async () => {
    const { host } = await withTwoVoices();

    await host.caller.conversation.setSettings({ enabled: false });

    expect(await host.caller.conversation.getSettings()).toMatchObject({
      enabled: false,
    });
    expect((await host.caller.conversation.status()).enabled).toBe(false);
  });

  it('survives an Engine restart', async () => {
    const { host } = await withTwoVoices();
    await host.caller.conversation.setSettings({ enabled: false });
    await host.stop();

    const restarted = await startAcpEngine({
      steps: [],
      restartOver: host.home,
      conversationProvider: new FakeConversationProvider({ voices: twoVoices }),
    });

    expect(await restarted.caller.conversation.getSettings()).toMatchObject({
      enabled: false,
    });
  });

  it('tells every Device watching the call when Conversations go off', async () => {
    const { host } = await withTwoVoices();
    const stream = await host.caller.conversation.watch();
    const watching = stream[Symbol.asyncIterator]();
    const first = await watching.next();
    expect(first.value).toMatchObject({ enabled: true });

    await host.caller.conversation.setSettings({ enabled: false });

    expect((await watching.next()).value).toMatchObject({ enabled: false });
    await finishSubscription(watching);
  });

  it('refuses a voice the account does not list, or a provider the Server does not', async () => {
    const { host } = await withTwoVoices();

    await expect(
      host.caller.conversation.setSettings({ voice: 'nobody' }),
    ).rejects.toThrow('nobody');
    await expect(
      host.caller.conversation.setSettings({ provider: 'nobody' }),
    ).rejects.toThrow('nobody');
  });

  it('starts no call while Conversations are off', async () => {
    const voice = await withTwoVoices();
    const { host } = voice;
    const { sessionId } = await openConversationSession(voice);

    await host.caller.conversation.setSettings({ enabled: false });

    await expect(
      host.caller.conversation.start({ sessionId, offer }),
    ).rejects.toThrow('Conversations are off');
    expect(await callOf(host)).toBeNull();
  });

  it('says why an unusable provider cannot be used', async () => {
    const { host } = await startConversationEngine(
      new FakeConversationProvider({ usable: false, reason: signInReason }),
    );

    expect(
      (await host.caller.conversation.getSettings()).providers,
    ).toMatchObject([
      { availability: { usable: false, reason: signInReason } },
    ]);
  });

  it('lists nothing when the Server has no provider', async () => {
    const host = await startAcpEngine({ steps: [] });

    expect(await host.caller.conversation.getSettings()).toEqual({
      enabled: true,
      provider: null,
      voice: null,
      language: 'auto',
      providers: [],
      voices: [],
      instructions: '',
      options: expect.any(Object),
    });
  });
});
