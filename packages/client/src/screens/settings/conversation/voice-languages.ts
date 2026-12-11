import { voiceLanguages, type VoiceLanguage } from '@repo/contracts';

export interface LanguageChoice {
  value: VoiceLanguage;
  label: string;
}

// The names Codex desktop gives where the language's own name would not tell the person enough.
const namedLanguages: Partial<Record<VoiceLanguage, string>> = {
  auto: 'Auto-detect',
  yue: 'Cantonese (Traditional Chinese)',
  zh: 'Mandarin Chinese',
  'zh-cn': 'Simplified Chinese',
  'zh-hk': 'Traditional Chinese (Hong Kong)',
  'zh-tw': 'Traditional Chinese (Taiwan)',
};

const displayNames = (locale: string): Intl.DisplayNames | undefined => {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' });
  } catch {
    return undefined;
  }
};

const nameOf = (
  language: VoiceLanguage,
  names: Intl.DisplayNames | undefined,
): string => {
  try {
    return namedLanguages[language] ?? names?.of(language) ?? language;
  } catch {
    return language;
  }
};

// A language's name in the App's own language.
export const languageLabel = (
  language: VoiceLanguage,
  locale: string,
): string => nameOf(language, displayNames(locale));

/*
 * The languages as Codex desktop lists them: Auto-detect first, then by name in the App's language. Two codes with
 * the same name, such as `nb` and `no`, are listed once, by the first.
 */
export function languageChoices(locale: string): LanguageChoice[] {
  const names = displayNames(locale);
  const seen = new Set<string>();
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });

  return voiceLanguages
    .flatMap((value) => {
      const label = nameOf(value, names);

      if (seen.has(label)) return [];
      seen.add(label);

      return [{ value, label }];
    })
    .sort(
      (a, b) =>
        Number(a.value !== 'auto') - Number(b.value !== 'auto') ||
        collator.compare(a.label, b.label),
    );
}

// The language the App is shown in, which a voice list asks for while the account's language is Auto-detect.
export const appLocale = (): string =>
  Intl.DateTimeFormat().resolvedOptions().locale;
