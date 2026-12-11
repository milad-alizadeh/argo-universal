import { serverSettings } from '@repo/db/schema';
import { onTestFinished } from 'vitest';
import { expect, it } from 'vitest';
import { createActor } from 'xstate';
import { openTestDatabase } from '#mocks/database';
import { writerMachine } from '../storage';
import { ConversationSettingsStore } from './conversation-settings';

it('keeps a provider voice beside the Conversation settings, and a settings write leaves it', async () => {
  const { database, remove } = openTestDatabase();

  const writer = createActor(writerMachine, {
    input: { database, now: Date.now },
  }).start();

  onTestFinished(() => {
    writer.stop();
    remove();
  });
  const store = new ConversationSettingsStore(database, writer);

  await store.writeVoice('grok', { voice: 'rex', language: 'fr' });
  await store.write({
    enabled: true,
    provider: 'gpt-live',
    instructions: 'Be brief.',
    options: store.read().options,
  });

  expect(store.voiceOf('grok')).toEqual({ voice: 'rex', language: 'fr' });
  expect(store.read().provider).toBe('gpt-live');
  expect(store.read().instructions).toBe('Be brief.');

  await store.writeVoice('grok', { voice: 'leo' });

  expect(store.voiceOf('grok')).toEqual({ voice: 'leo', language: 'fr' });
  expect(store.read().instructions).toBe('Be brief.');
  expect(
    database.select().from(serverSettings).get()?.conversationProvider,
  ).toBe('gpt-live');
});
