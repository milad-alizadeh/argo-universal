import { z } from 'zod';

/*
 * A voice the person's account lists for a Conversation provider (ADR-0064): its name, and what the provider publishes
 * about it, such as its accent and a sample to hear it by.
 */
export const VoiceOption = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1).optional(),
  accent: z.string().min(1).optional(),
  previewUrl: z.url().optional(),
});

export type VoiceOption = z.infer<typeof VoiceOption>;

// The languages a Conversation can be told the person speaks, as Codex desktop offers them; `auto` lets the provider detect it.
export const voiceLanguages = [
  'auto',
  'en',
  'es',
  'pt',
  'fr',
  'de',
  'ja',
  'id',
  'ru',
  'it',
  'tr',
  'ar',
  'hi',
  'ko',
  'nl',
  'pl',
  'vi',
  'uk',
  'sv',
  'da',
  'nb',
  'no',
  'th',
  'ro',
  'ms',
  'bn',
  'mr',
  'ta',
  'te',
  'gu',
  'ur',
  'ml',
  'kn',
  'sw',
  'zh',
  'af',
  'hy',
  'az',
  'be',
  'bs',
  'bg',
  'ca',
  'hr',
  'cs',
  'et',
  'fi',
  'gl',
  'ka',
  'el',
  'he',
  'hu',
  'is',
  'kk',
  'lv',
  'lt',
  'mk',
  'mi',
  'ne',
  'fa',
  'sr',
  'sk',
  'sl',
  'tl',
  'cy',
  'amh',
  'mya',
  'yue',
  'fil',
  'gle',
  'mon',
  'som',
  'zh-cn',
  'zh-tw',
  'zh-hk',
] as const;

export const VoiceLanguage = z.enum(voiceLanguages);

export type VoiceLanguage = z.infer<typeof VoiceLanguage>;

// RFC 5646 recommends tags of at most 35 characters.
const localeMaxLength = 35;

// The language the App is shown in, so a list for Auto-detect is the one Codex desktop shows in that language.
export const VoiceLocale = z
  .string()
  .trim()
  .min(2)
  .max(localeMaxLength)
  .regex(/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/)
  .describe(
    "The App's language, such as en-GB; used while the language is auto.",
  );

// Input of `voice.listVoices` and `conversation.getSettings`.
export const VoiceListInput = z
  .strictObject({ locale: VoiceLocale.optional() })
  .default({});

export type VoiceListInput = z.infer<typeof VoiceListInput>;

// Output of `voice.listVoices`: the voices the account lists for the language the person speaks.
export const VoiceList = z.strictObject({ voices: z.array(VoiceOption) });

export type VoiceList = z.infer<typeof VoiceList>;

// Input of `voice.setVoice`.
export const VoiceChoice = z.strictObject({
  voice: z.string().min(1).describe('The id of a voice from voice.listVoices.'),
  locale: VoiceLocale.optional(),
});

export type VoiceChoice = z.infer<typeof VoiceChoice>;

// Input of `voice.setLanguage`.
export const VoiceLanguageChoice = z.strictObject({
  language: VoiceLanguage.describe(
    'The language the person speaks, or auto to let the provider detect it.',
  ),
});

export type VoiceLanguageChoice = z.infer<typeof VoiceLanguageChoice>;

// Longest custom instructions kept; they are sent with every call.
const instructionsLimit = 4000;

// Input of `conversation.setInstructions`: an empty text removes them.
export const VoiceInstructions = z.strictObject({
  instructions: z
    .string()
    .trim()
    .max(instructionsLimit)
    .describe(
      "What every Conversation is told after Argo's own instructions; empty for none.",
    ),
});

export type VoiceInstructions = z.infer<typeof VoiceInstructions>;
