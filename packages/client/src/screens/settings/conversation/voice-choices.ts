import type { ConversationSettings, VoiceOption } from '@repo/contracts';

// One row of the Voice popover: a voice to choose and, where the account has a sample of it, hear.
export interface VoiceChoice {
  id: string;
  label: string;
  subtitle?: string;
  previewUrl?: string;
}

// What the Voice popover lists for a search: the account's voices under the provider's name.
export interface VoiceChoices {
  voices: VoiceChoice[];
  title: string;
}

// How it sounds, then its accent, as the account describes the voice.
const subtitleOf = (voice: VoiceOption): string | undefined =>
  [voice.description, voice.accent].filter(Boolean).join(' · ') || undefined;

const choiceOf = (voice: VoiceOption): VoiceChoice => ({
  id: voice.id,
  label: voice.label,
  subtitle: subtitleOf(voice),
  previewUrl: voice.previewUrl,
});

const matches =
  (query: string) =>
  (choice: VoiceChoice): boolean =>
    `${choice.label} ${choice.subtitle ?? ''}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase());

const providerLabel = (settings: ConversationSettings): string =>
  settings.providers.find(({ id }) => id === settings.provider)?.label ??
  'Provider';

// The voices to choose from that match the search, by name, description or accent.
export function voiceChoices(
  settings: ConversationSettings,
  query: string,
): VoiceChoices {
  return {
    voices: settings.voices.map(choiceOf).filter(matches(query)),
    title: `${providerLabel(settings)} voices`,
  };
}

// The chosen voice's name; nothing while none is chosen or it is not listed.
export const chosenVoiceLabel = (settings: ConversationSettings): string =>
  settings.voices.find(({ id }) => id === settings.voice)?.label ?? '';
