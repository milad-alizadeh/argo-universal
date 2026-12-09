import {
  defaultConversationOptions,
  ConversationOptionsChange,
  VoiceLanguage,
  type ConversationOptions,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { serverSettings } from '@repo/db/schema';
import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';

// What the person chose in Settings › Conversation; `null` is not chosen yet, when the provider's own default applies.
export interface StoredConversationSettings {
  enabled: boolean;
  provider: string | null;
  // What every call is told after Argo's own instructions; empty for none.
  instructions: string;
  options: ConversationOptions;
}

// What a Server that was never set up holds: Conversations on, nothing chosen.
export const defaultConversationSettings: StoredConversationSettings = {
  enabled: true,
  provider: null,
  instructions: '',
  options: defaultConversationOptions,
};

// The voice a provider without an account keeps, under its id (ADR-0064).
export interface StoredProviderVoice {
  voice: string | null;
  language: VoiceLanguage;
}

export interface ProviderVoices {
  read(providerId: string): StoredProviderVoice | undefined;
  write(
    providerId: string,
    choice: Partial<StoredProviderVoice>,
  ): Promise<void>;
}

const voiceChoice = z.object({
  voice: z.string().nullable(),
  language: VoiceLanguage,
});

const voiceRecord = z.record(z.string(), z.json());

// A bad or older value is no stored voice. The parse error is not kept: it can echo the stored text.
export function providerVoicesOf(
  row: typeof serverSettings.$inferSelect | undefined,
): Map<string, StoredProviderVoice> {
  const voices = new Map<string, StoredProviderVoice>();
  const record = voiceRecord.safeParse(row?.conversationVoices ?? {});

  if (!record.success) return voices;

  for (const [id, raw] of Object.entries(record.data)) {
    const parsed = voiceChoice.safeParse(raw);

    if (parsed.success) voices.set(id, parsed.data);
  }

  return voices;
}

// Where the Conversation settings are kept: the Server's own settings, so every Device reads the same answer.
export class ConversationSettingsStore {
  public constructor(
    private readonly database: Database,
    private readonly writer: WriterActorRef,
  ) {}

  public read(): StoredConversationSettings {
    const row = this.database.select().from(serverSettings).get();

    return row ? storedOf(row) : defaultConversationSettings;
  }

  public write(settings: StoredConversationSettings): Promise<void> {
    return writeDatabaseJobAndWaitForCommit(
      this.writer,
      new ConversationSettingsJob(settings),
    );
  }

  // The store's own `read` is the Conversation settings. This is one provider's voice.
  public voiceOf(providerId: string): StoredProviderVoice | undefined {
    const row = this.database.select().from(serverSettings).get();

    return providerVoicesOf(row).get(providerId);
  }

  public writeVoice(
    providerId: string,
    choice: Partial<StoredProviderVoice>,
  ): Promise<void> {
    return writeDatabaseJobAndWaitForCommit(
      this.writer,
      new ProviderVoiceJob(providerId, choice),
    );
  }

  public providerVoices(): ProviderVoices {
    return {
      read: (providerId) => this.voiceOf(providerId),
      write: (providerId, choice) => this.writeVoice(providerId, choice),
    };
  }
}

const storedOf = (
  row: typeof serverSettings.$inferSelect,
): StoredConversationSettings => ({
  enabled: row.conversations,
  provider: row.conversationProvider,
  instructions: row.conversationInstructions,
  options: {
    ...defaultConversationOptions,
    ...storedOptions.parse(row.conversationOptions),
  },
});

const optionRejections = createRejectionCounter('Stored Conversation options');

/*
 * Options kept by an older Server may be fewer, or name one Argo no longer offers; the defaults fill in the rest.
 * Options it cannot read are reported and counted, and the defaults stand in for all of them.
 */
const storedOptions = z
  .object(ConversationOptionsChange.shape)
  .catch(({ error }) => {
    optionRejections.report(
      'unreadable options, using the defaults',
      error.issues,
    );

    return {};
  });

const rowOf = (
  settings: StoredConversationSettings,
): typeof serverSettings.$inferInsert => ({
  singleton: 1,
  conversations: settings.enabled,
  conversationProvider: settings.provider,
  conversationInstructions: settings.instructions,
  conversationOptions: settings.options,
});

class ProviderVoiceJob implements WriterJob {
  public constructor(
    private readonly providerId: string,
    private readonly choice: Partial<StoredProviderVoice>,
  ) {}

  public describe(): string {
    return 'change a Conversation voice';
  }

  public commit(transaction: StorageTransaction): void {
    const row = transaction.select().from(serverSettings).get();
    const current = Object.fromEntries(providerVoicesOf(row));

    const previous = current[this.providerId] ?? {
      voice: null,
      language: 'auto' as const,
    };

    const next = {
      ...current,
      [this.providerId]: { ...previous, ...this.choice },
    };

    // A new row must store options as an object. The column default is the text '{}', and drizzle would save that text as a JSON string.
    transaction
      .insert(serverSettings)
      .values({
        singleton: 1,
        conversationVoices: next,
        conversationOptions: {},
      })
      .onConflictDoUpdate({
        target: serverSettings.singleton,
        set: { conversationVoices: next },
      })
      .run();
  }
}

class ConversationSettingsJob implements WriterJob {
  public constructor(private readonly settings: StoredConversationSettings) {}

  public describe(): string {
    return 'change the Conversation settings';
  }

  public commit(transaction: StorageTransaction): void {
    const row = rowOf(this.settings);

    transaction
      .insert(serverSettings)
      .values(row)
      .onConflictDoUpdate({ target: serverSettings.singleton, set: row })
      .run();
  }
}
