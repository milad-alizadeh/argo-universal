import type { VoiceOption } from '@repo/contracts';

// xAI's built-in voices, the five named in the speech-to-speech session examples. Ids are lowercase.
export const grokVoices = [
  { id: 'eve', label: 'Eve', description: 'Energetic, upbeat' },
  { id: 'ara', label: 'Ara', description: 'Warm, friendly' },
  { id: 'rex', label: 'Rex', description: 'Confident, clear' },
  { id: 'sal', label: 'Sal', description: 'Smooth, balanced' },
  { id: 'leo', label: 'Leo', description: 'Authoritative, strong' },
] as const satisfies readonly VoiceOption[];

export const defaultGrokVoice = 'eve';

export const knownGrokVoice = (id: string): boolean =>
  grokVoices.some((voice) => voice.id === id);

// A stored id that left the list speaks as Eve. The stored value is left as it is.
export const grokVoiceOf = (stored: string | null | undefined): string =>
  stored !== undefined && stored !== null && knownGrokVoice(stored)
    ? stored
    : defaultGrokVoice;
