import { ConversationSettings } from '../conversation';
import {
  VoiceChoice,
  VoiceLanguageChoice,
  VoiceList,
  VoiceListInput,
} from '../voice';
import type { OperationDefinition } from './index';

// The Operations of one voice (ADR-0064): the account's voices, and choosing the voice and the language spoken.
export const voiceOperations = {
  'voice.listVoices': {
    id: 'voice.listVoices',
    icon: 'voice',
    label: 'List voices',
    description:
      "List the voices the person's ChatGPT account offers for the language they speak, with each one's accent.",
    params: VoiceListInput,
    result: VoiceList,
    tier: 'read',
    policy: 'allow',
    keywords: ['voice', 'voices', 'accent', 'list', 'speak'],
  },
  'voice.setVoice': {
    id: 'voice.setVoice',
    icon: 'voice',
    label: 'Choose voice',
    description:
      "Choose the voice the next Conversation speaks with, from voice.listVoices. It is kept on the person's ChatGPT account, so ChatGPT and Codex use it too. A running Conversation keeps its voice.",
    params: VoiceChoice,
    result: ConversationSettings,
    tier: 'confirm',
    policy: 'ask',
    keywords: ['voice', 'choose', 'pick', 'speak', 'sound', 'accent'],
  },
  'voice.setLanguage': {
    id: 'voice.setLanguage',
    icon: 'voice',
    label: 'Choose spoken language',
    description:
      "Choose the language the person speaks, or auto to let it be detected. It is kept on the person's ChatGPT account and decides which voices are listed.",
    params: VoiceLanguageChoice,
    result: ConversationSettings,
    tier: 'confirm',
    policy: 'ask',
    keywords: ['voice', 'language', 'speak', 'accent', 'locale'],
  },
} as const satisfies Record<string, OperationDefinition>;
