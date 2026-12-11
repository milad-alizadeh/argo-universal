import type {
  ConversationOptions,
  ConversationOptionsChange,
  ConversationSettings,
  ConversationSettingsChange,
  VoiceList,
} from '@repo/contracts';
import type {
  StoredConversationSettings,
  ConversationSettingsStore,
} from './conversation-settings';
import type { ConversationSetup, ConversationProvider } from './provider';
import type { ConversationProviders } from './providers/conversation-providers';
import { unavailable, noProviderReason } from './unavailable';
import {
  accountVoicesOf,
  changedProvider,
  kept,
  requireProvider,
  requireVoice,
  serverLocale,
  settingsOf,
  setupOf,
} from './voice-choice-rules';

export { settingsOf } from './voice-choice-rules';

// What Operations read and change about the next call: the account's voice and language, and what the Server keeps.
export interface VoiceChoicesPort {
  settings: (locale?: string) => Promise<ConversationSettings>;
  change: (change: ConversationSettingsChange) => Promise<ConversationSettings>;
  voices: (locale?: string) => Promise<VoiceList>;
  setInstructions: (instructions: string) => Promise<ConversationSettings>;
  setConversationOptions: (
    change: ConversationOptionsChange,
  ) => Promise<ConversationSettings>;
}

// The person's Conversation settings against the Server's providers: read, changed, and heard when they change.
export class VoiceChoices implements VoiceChoicesPort {
  private readonly listeners = new Set<() => void>();

  public constructor(
    private readonly store: Pick<ConversationSettingsStore, 'read' | 'write'>,
    private readonly providers: () => ConversationProviders,
  ) {}

  // The provider the next call speaks through: the one the person chose, or the Server's default.
  public provider(): ConversationProvider | null {
    return this.providers().chosen(this.store.read().provider);
  }

  // The id the person chose, for the next call to start on; left out while nothing is chosen.
  public chosenProvider(): string | undefined {
    return this.store.read().provider ?? undefined;
  }

  public listen(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  public enabled(): boolean {
    return this.store.read().enabled;
  }

  public settings(locale?: string): Promise<ConversationSettings> {
    return settingsOf(this.store.read(), this.providers(), locale);
  }

  // The voice and the language go to the account, as Codex desktop keeps them; the rest is the Server's.
  public async change(
    change: ConversationSettingsChange,
  ): Promise<ConversationSettings> {
    const providers = this.providers();
    requireProvider(change.provider, providers);
    const stored = this.store.read();
    const provider = changedProvider(stored, change, providers);

    if (change.language !== undefined)
      await requiredProvider(provider).chooseLanguage(change.language);

    if (change.voice !== undefined)
      await chooseVoice(
        requiredProvider(provider),
        change.voice,
        change.locale,
      );
    await this.keep(kept(stored, change, providers));

    return this.settings(change.locale);
  }

  public async voices(locale = serverLocale()): Promise<VoiceList> {
    const { voices } = await accountVoicesOf(this.provider(), locale);

    return { voices };
  }

  public async setInstructions(
    instructions: string,
  ): Promise<ConversationSettings> {
    await this.keep({ ...this.store.read(), instructions });

    return this.settings();
  }

  public async setConversationOptions(
    change: ConversationOptionsChange,
  ): Promise<ConversationSettings> {
    const stored = this.store.read();
    await this.keep({ ...stored, options: { ...stored.options, ...change } });

    return this.settings();
  }

  public options(): ConversationOptions {
    return this.store.read().options;
  }

  // What the next call is told; it speaks with the account's voice.
  public setup(): ConversationSetup {
    return setupOf(this.store.read());
  }

  private async keep(stored: StoredConversationSettings): Promise<void> {
    await this.store.write(stored);

    for (const listener of this.listeners) listener();
  }
}

function requiredProvider(
  provider: ConversationProvider | null,
): ConversationProvider {
  if (!provider) throw unavailable(noProviderReason);

  return provider;
}

async function chooseVoice(
  provider: ConversationProvider,
  voice: string,
  locale = serverLocale(),
): Promise<void> {
  const { voices } = await provider.voices(locale);
  requireVoice(voice, voices);
  await provider.chooseVoice(voice);
}
