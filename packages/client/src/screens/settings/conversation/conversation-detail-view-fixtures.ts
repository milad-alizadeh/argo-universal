import {
  defaultConversationOptions,
  type ConversationSettings,
} from '@repo/contracts';
import type { DeviceMetersState } from '#features/conversation';
import type { ConversationDevices } from './conversation-devices-section';

// This Device's microphones and speakers, named once the microphone was allowed; the USB microphone is chosen.
export const namedDevices: ConversationDevices = {
  microphones: [
    { id: 'mic-built-in', label: 'MacBook Pro Microphone' },
    { id: 'mic-usb', label: 'USB Microphone' },
  ],
  speakers: [
    { id: 'spk-built-in', label: 'MacBook Pro Speakers' },
    { id: 'spk-headphones', label: 'AirPods Pro' },
  ],
  named: true,
  microphone: 'mic-usb',
  speaker: null,
};

// Before the microphone was allowed once, the browser lists devices without names.
export const unnamedDevices: ConversationDevices = {
  microphones: [
    { id: 'mic-built-in', label: 'Microphone 1' },
    { id: 'mic-usb', label: 'Microphone 2' },
  ],
  speakers: [{ id: 'spk-built-in', label: 'Speaker 1' }],
  named: false,
  microphone: null,
  speaker: null,
};

export const usableVoice: ConversationSettings = {
  enabled: true,
  provider: 'gpt-live',
  voice: 'cove',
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
    { id: 'cove', label: 'Cove' },
    { id: 'marin', label: 'Marin' },
  ],
  instructions: '',
  options: defaultConversationOptions,
};

// Grok voice has no ChatGPT account, so the Server keeps the voice and the language (ADR-0064).
export const grokVoice: ConversationSettings = {
  ...usableVoice,
  provider: 'grok',
  voice: 'eve',
  providers: [
    {
      id: 'grok',
      label: 'Grok voice',
      experimental: true,
      availability: { usable: true },
    },
  ],
  voices: [
    { id: 'eve', label: 'Eve' },
    { id: 'ara', label: 'Ara' },
  ],
};

export const unusableVoice: ConversationSettings = {
  ...usableVoice,
  providers: [
    {
      id: 'gpt-live',
      label: 'GPT-Live',
      experimental: true,
      availability: {
        usable: false,
        reason: 'Codex needs to be installed and signed in.',
      },
    },
  ],
};

export const stableVoice: ConversationSettings = {
  ...usableVoice,
  providers: usableVoice.providers.map((provider) => ({
    ...provider,
    experimental: false,
  })),
};

// The account's voices, each described with its accent and a sample; sample words, not any provider's.
const describedVoices: ConversationSettings['voices'] = [
  {
    id: 'cove',
    label: 'Cove',
    description: 'Calm and even, for long answers',
    accent: 'American',
    previewUrl: 'https://cdn.example.com/voices/cove.wav',
  },
  {
    id: 'juniper',
    label: 'Juniper',
    description: 'Bright and quick',
    accent: 'British',
    previewUrl: 'https://cdn.example.com/voices/juniper.wav',
  },
  {
    id: 'maple',
    label: 'Maple',
    description: 'Warm and low',
    accent: 'Irish',
  },
  {
    id: 'sol',
    label: 'Sol',
    description: 'Clear and steady',
    accent: 'British',
    previewUrl: 'https://cdn.example.com/voices/sol.wav',
  },
];

// The account's voices for English, a British one chosen, and instructions for every call.
export const accountVoices: ConversationSettings = {
  ...usableVoice,
  voice: 'sol',
  language: 'en',
  voices: describedVoices,
  instructions: 'Call me Sam. Keep answers under two sentences.',
};

// A full account catalog exercises the picker beyond the rows that fit at first.
const moreVoices = [
  'Arbor',
  'Vale',
  'Ember',
  'Bubbie',
  'Breeze',
  'Spruce',
  'Viola',
  'Rio',
  'Aube',
  'Rivage',
  'Sonna',
  'Miko',
  'Leher',
  'Neer',
  'Himari',
  'Rindō',
  'Haetsal',
  'Hanul',
  'Tinta',
  'Arrullo',
  'Marin',
  'Selva',
];

export const longVoiceCatalog: ConversationSettings = {
  ...accountVoices,
  voices: [
    ...describedVoices,
    ...moreVoices.map((label) => ({ id: label.toLowerCase(), label })),
  ],
};

// A level that holds still, so a story draws the same glyph every time.
const heldAt = (level: number): DeviceMetersState['microphone'] => ({
  level: () => level,
  subscribe: () => () => {},
});

const metersOf = (
  microphone: number,
  speaker: number,
  testing: boolean,
): DeviceMetersState => ({
  microphone: heldAt(microphone),
  speaker: heldAt(speaker),
  testing,
  onTest: () => {},
});

// Paper "Option D": nothing said and no test sound, the person mid-speech, and the test sound playing.
export const idleMeters = metersOf(0.1, 0, false);

export const speakingMeters = metersOf(0.65, 0, false);

export const testingMeters = metersOf(0.1, 0.6, true);
