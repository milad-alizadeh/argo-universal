import type { VoiceOption } from '@repo/contracts';
import { z } from 'zod';
import { grokVoicesReason } from './grok-reasons';

// The five names in xAI's speech-to-speech examples. Used when the Server has no API key.
const exampleVoices = [
  { id: 'eve', label: 'Eve', description: 'Energetic, upbeat' },
  { id: 'ara', label: 'Ara', description: 'Warm, friendly' },
  { id: 'rex', label: 'Rex', description: 'Confident, clear' },
  { id: 'sal', label: 'Sal', description: 'Smooth, balanced' },
  { id: 'leo', label: 'Leo', description: 'Authoritative, strong' },
] as const satisfies readonly VoiceOption[];

const defaultGrokVoice = 'eve';

const voicesUrl = 'https://api.x.ai/v1/tts/voices';

// Codes from xAI's speech-to-speech language table. Comparison is case-sensitive. `auto` is omitted on purpose.
const documentedLanguages = new Set<string>([
  'en',
  'ar-EG',
  'ar-SA',
  'ar-AE',
  'bn',
  'zh',
  'fr',
  'de',
  'hi',
  'id',
  'it',
  'ja',
  'ko',
  'pt-BR',
  'pt-PT',
  'ru',
  'es-MX',
  'es-ES',
  'tr',
  'vi',
]);

const listedVoice = z.object({
  voice_id: z.string().min(1),
  name: z.string().min(1),
});

const voiceList = z.object({
  voices: z.array(listedVoice),
});

type GrokVoiceFetch = (
  url: string,
  init: { headers: { authorization: string } },
) => Promise<Response>;

export type GrokVoiceList = (key: string) => Promise<readonly VoiceOption[]>;

const sendGrokVoices: GrokVoiceFetch = (url, init) =>
  globalThis.fetch(url, init);

export const fallbackGrokVoices = (): readonly VoiceOption[] => [
  ...exampleVoices,
];

// A stored id that left the list speaks as Eve. The stored value is left as it is.
export const grokVoiceOf = (
  stored: string | null | undefined,
  catalog: readonly VoiceOption[],
): string =>
  stored !== undefined &&
  stored !== null &&
  catalog.some((voice) => voice.id === stored)
    ? stored
    : defaultGrokVoice;

// A stored language outside the documented set, including auto, leaves detection automatic.
export const grokLanguageHint = (language: string): string | undefined =>
  documentedLanguages.has(language) ? language : undefined;

const listedOption = (row: z.infer<typeof listedVoice>): VoiceOption => ({
  id: row.voice_id,
  label: row.name,
});

const voicesFrom = async (
  key: string,
  send: GrokVoiceFetch,
): Promise<readonly VoiceOption[]> => {
  const response = await send(voicesUrl, {
    headers: { authorization: `Bearer ${key}` },
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(grokVoicesReason);
  }

  const parsed = voiceList.safeParse(await response.json());

  if (!parsed.success) throw new Error(grokVoicesReason);

  return parsed.data.voices.map(listedOption);
};

// The list call needs an API key. A transport or parse failure stays a fixed sentence, with no key and no body.
export const fetchGrokVoices = async (
  key: string,
  send: GrokVoiceFetch = sendGrokVoices,
): Promise<readonly VoiceOption[]> => {
  try {
    return await voicesFrom(key, send);
  } catch (caught) {
    if (caught instanceof Error && caught.message === grokVoicesReason) {
      throw caught;
    }

    throw new Error(grokVoicesReason);
  }
};

// An empty or blank key is the five names. The reader is not called, and the sign-in is not sent here.
export const grokVoicesOf = (
  key: string | undefined,
  read: GrokVoiceList,
): Promise<readonly VoiceOption[]> => {
  const trimmed = key?.trim() ?? '';

  if (trimmed === '') return Promise.resolve(fallbackGrokVoices());

  return read(trimmed);
};
