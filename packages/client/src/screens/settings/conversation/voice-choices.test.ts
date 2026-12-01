import {
  defaultConversationOptions,
  type ConversationSettings,
} from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { chosenVoiceLabel, voiceChoices } from './voice-choices';

const settings: ConversationSettings = {
  enabled: true,
  provider: 'gpt-live',
  voice: 'sol',
  language: 'auto',
  providers: [
    {
      id: 'gpt-live',
      label: 'GPT-Live',
      experimental: true,
      availability: { usable: true },
    },
  ],
  voices: [
    {
      id: 'cove',
      label: 'Cove',
      description: 'Calm and even',
      accent: 'American',
      previewUrl: 'https://cdn.example.com/cove.wav',
    },
    { id: 'sol', label: 'Sol', description: 'Bright and quick' },
    { id: 'maple', label: 'Maple', accent: 'British' },
    { id: 'vale', label: 'Vale' },
  ],
  instructions: '',
  options: defaultConversationOptions,
};

const titles = (query: string): string[] =>
  voiceChoices(settings, query).voices.map(({ label }) => label);

describe('The voices Settings › Conversation offers', () => {
  it("lists the account's voices under the provider's name", () => {
    expect(titles('')).toEqual(['Cove', 'Sol', 'Maple', 'Vale']);
    expect(voiceChoices(settings, '').title).toBe('GPT-Live voices');
  });

  it('describes a voice by how it sounds, then its accent, with what the account gives', () => {
    expect(
      voiceChoices(settings, '').voices.map(({ subtitle }) => subtitle),
    ).toEqual([
      'Calm and even · American',
      'Bright and quick',
      'British',
      undefined,
    ]);
  });

  it('offers a sample only where the account has one', () => {
    expect(
      voiceChoices(settings, '').voices.map(({ previewUrl }) => previewUrl),
    ).toEqual([
      'https://cdn.example.com/cove.wav',
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('matches names, descriptions and accents, whatever the case', () => {
    expect(titles('BRIGHT')).toEqual(['Sol']);
    expect(titles('british')).toEqual(['Maple']);
    expect(titles('  cove ')).toEqual(['Cove']);
    expect(titles('nobody')).toEqual([]);
  });
});

describe('The chosen voice, as the Voice row shows it', () => {
  it('names the chosen voice', () => {
    expect(chosenVoiceLabel(settings)).toBe('Sol');
  });

  it('shows nothing while no voice is chosen, or the chosen one is not listed', () => {
    expect(chosenVoiceLabel({ ...settings, voice: null })).toBe('');
    expect(chosenVoiceLabel({ ...settings, voice: 'gone' })).toBe('');
  });
});
