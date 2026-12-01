import type {
  ConversationProviderOption,
  ConversationSettings,
  ConversationSettingsChange,
  VoiceOption,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import type { StoredConversationSettings } from './conversation-settings';
import type {
  AccountVoices,
  ConversationSetup,
  ConversationProvider,
} from './provider';

export const refuse = (message: string): TRPCError =>
  new TRPCError({ code: 'BAD_REQUEST', message });

// The refusal of a voice the account does not list.
export const noSuchVoice = (id: string): TRPCError =>
  refuse(`There is no voice ${id}`);

// The language Codex desktop asks for when none is given: the one this Server's Mac is set to.
export const serverLocale = (): string =>
  Intl.DateTimeFormat().resolvedOptions().locale;

const noVoices: AccountVoices = { voice: null, language: 'auto', voices: [] };

// The account's voices; a provider that cannot read them now offers none, and the call still speaks with the account's voice.
export async function accountVoicesOf(
  provider: ConversationProvider | null,
  locale: string,
): Promise<AccountVoices> {
  if (!provider) return noVoices;

  try {
    return await provider.voices(locale);
  } catch {
    return noVoices;
  }
}

type Offered = Pick<
  ConversationSettings,
  'provider' | 'voice' | 'language' | 'providers' | 'voices'
>;

const noChoices: Offered = {
  provider: null,
  voice: null,
  language: 'auto',
  providers: [],
  voices: [],
};

const optionOf = async (
  provider: ConversationProvider,
): Promise<ConversationProviderOption> => ({
  id: provider.id,
  label: provider.label,
  experimental: provider.experimental,
  availability: await provider.availability(),
});

async function offered(
  provider: ConversationProvider,
  locale: string,
): Promise<Offered> {
  const option = await optionOf(provider);

  const account = option.availability.usable
    ? await accountVoicesOf(provider, locale)
    : noVoices;

  return { provider: provider.id, providers: [option], ...account };
}

// The settings as the person sees them: what the Server keeps, with the account's voice and language.
export async function settingsOf(
  stored: StoredConversationSettings,
  provider: ConversationProvider | null,
  locale = serverLocale(),
): Promise<ConversationSettings> {
  const choices = provider ? await offered(provider, locale) : noChoices;
  const { enabled, instructions, options } = stored;

  return { enabled, ...choices, instructions, options };
}

const unless = (text: string): string | undefined => text || undefined;

// What the next call is told and how it hands work over; it speaks with the account's voice.
export const setupOf = (
  stored: StoredConversationSettings,
): ConversationSetup => ({
  instructions: unless(stored.instructions),
  filler: stored.options.filler,
  opening: unless(stored.options.opening),
});

const listed = (id: string, provider: ConversationProvider | null): boolean =>
  id === provider?.id;

export function requireProvider(
  id: string | undefined,
  provider: ConversationProvider | null,
): void {
  if (id !== undefined && !listed(id, provider))
    throw refuse(`There is no Conversation provider ${id}`);
}

// A voice the account lists for the language it keeps.
export function requireVoice(id: string, voices: VoiceOption[]): void {
  if (!voices.some((voice) => voice.id === id)) throw noSuchVoice(id);
}

// What the Server keeps once the change is applied; the voice and the language go to the account instead.
export const kept = (
  stored: StoredConversationSettings,
  change: ConversationSettingsChange,
  provider: ConversationProvider | null,
): StoredConversationSettings => ({
  ...stored,
  enabled: change.enabled ?? stored.enabled,
  provider: provider?.id ?? null,
});
