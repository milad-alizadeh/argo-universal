import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';
import { start } from '#mocks/conversation-events';
import { modelMachine, voiceModelInput } from '#mocks/conversation-model';
import {
  defaultConversationSettings,
  type ConversationSettingsStore,
  type StoredConversationSettings,
} from '../conversation-settings';
import { callProvider } from '../conversation-types';
import { FakeConversationProvider } from '../fake-provider';
import { VoiceChoices } from '../voice-choices';
import {
  conversationProvidersOf,
  type ConversationProviders,
} from './conversation-providers';

class SecondProvider extends FakeConversationProvider {
  public override readonly id = 'second';
}

type TwoProviders = {
  first: FakeConversationProvider;
  second: SecondProvider;
  providers: ConversationProviders;
};

const twoProviders = (): TwoProviders => {
  const first = new FakeConversationProvider();

  const second = new SecondProvider({
    voices: [{ id: 'deep', label: 'Deep' }],
  });

  return { first, second, providers: conversationProvidersOf([first, second]) };
};

// Settings kept in memory, as the Server's database would keep them.
const memoryStore = (
  stored = defaultConversationSettings,
): Pick<ConversationSettingsStore, 'read' | 'write'> => {
  let kept: StoredConversationSettings = stored;

  return {
    read: (): StoredConversationSettings => kept,
    write: (next: StoredConversationSettings): Promise<void> => {
      kept = next;

      return Promise.resolve();
    },
  };
};

describe('A Server with two Conversation providers', () => {
  it('uses the first as the default, and the chosen one while it has it', () => {
    const { first, second, providers } = twoProviders();

    expect(providers.chosen(null)).toBe(first);
    expect(providers.chosen('second')).toBe(second);
    expect(providers.chosen('gone')).toBe(first);
    expect(providers.has('second')).toBe(true);
    expect(providers.has('gone')).toBe(false);
  });

  it('has none to choose when it is given none', () => {
    expect(conversationProvidersOf([]).chosen(null)).toBeNull();
  });

  it('starts a call on the provider its start names, and on the default otherwise', () => {
    const { first, second, providers } = twoProviders();

    const named = createActor(modelMachine, {
      input: { ...voiceModelInput(), providers },
    }).start();

    const unnamed = createActor(modelMachine, {
      input: { ...voiceModelInput(), providers },
    }).start();

    named.send({ ...start, provider: 'second' });
    unnamed.send(start);

    expect(callProvider(named.getSnapshot().context)).toBe(second);
    expect(callProvider(unnamed.getSnapshot().context)).toBe(first);
  });

  it('lists both in Settings, and a choice moves the voices to the chosen one', async () => {
    const { providers } = twoProviders();
    const choices = new VoiceChoices(memoryStore(), () => providers);

    const before = await choices.settings('en-GB');
    const after = await choices.change({ provider: 'second' });

    expect(before.providers.map(({ id }) => id)).toEqual(['fake', 'second']);
    expect(before).toMatchObject({ provider: 'fake', voice: 'fake' });
    expect(after).toMatchObject({ provider: 'second', voice: 'deep' });
    expect(choices.chosenProvider()).toBe('second');
  });

  it("keeps a voice chosen with a provider on that provider's account", async () => {
    const { first, second, providers } = twoProviders();
    const choices = new VoiceChoices(memoryStore(), () => providers);

    await choices.change({ provider: 'second', voice: 'deep' });

    expect(second.account.voice).toBe('deep');
    expect(first.account.voice).not.toBe('deep');
  });

  it('refuses a provider the Server does not have, and keeps the choice it had', async () => {
    const { providers } = twoProviders();
    const choices = new VoiceChoices(memoryStore(), () => providers);
    await choices.change({ provider: 'second' });

    await expect(choices.change({ provider: 'gone' })).rejects.toThrow(
      'There is no Conversation provider gone',
    );
    expect((await choices.settings()).provider).toBe('second');
  });
});
