import { describe, expect, it } from 'vitest';
import { languageChoices, languageLabel } from './voice-languages';

describe('The languages Settings › Conversation offers, as Codex desktop lists them', () => {
  it('puts Auto-detect first, then the languages by name', () => {
    const labels = languageChoices('en-GB').map(({ label }) => label);

    expect(labels[0]).toBe('Auto-detect');
    const sorted = labels.slice(1).sort((a, b) => a.localeCompare(b, 'en-GB'));

    expect(labels.slice(1)).toEqual(sorted);
  });

  it("names a language in the App's own language, and Chinese as Codex desktop does", () => {
    expect(languageLabel('en', 'en-GB')).toBe('English');
    expect(languageLabel('de', 'de-DE')).toBe('Deutsch');
    expect(languageLabel('zh', 'en-GB')).toBe('Mandarin Chinese');
  });

  it('lists two codes with one name once', () => {
    const values = languageChoices('en-GB').map(({ value }) => value);
    const names = languageChoices('en-GB').map(({ label }) => label);

    expect(new Set(names).size).toBe(names.length);
    expect(values).toContain('en');
  });
});
