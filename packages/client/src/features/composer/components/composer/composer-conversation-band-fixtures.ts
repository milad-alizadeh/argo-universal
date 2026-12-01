import { createElement, type ReactNode } from 'react';
import {
  ConversationBand,
  type ConversationBandProps,
} from '#features/conversation';
import type { ComposerMockProps } from '../../../../../mocks/composer-mock';
import { syntheticVoiceAudio } from '../../../../../mocks/conversation/synthetic-voice-audio';
import { conversationComposer } from './composer-conversation-fixtures';
import type { ComposerConversationMutes } from './composer-types';

type ComposerFixture = Pick<
  ComposerMockProps,
  'draft' | 'placeholder' | 'conversation'
>;

const noop = (): void => {};

// Sound with no microphone and no voice, so the band moves as it would on a call. Only a call in trouble draws the band on the Composer.
const { spectrum } = syntheticVoiceAudio();

const connected = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

const band = (
  call: ConversationBandProps['call'],
  elapsed = '2:43',
): ReactNode => createElement(ConversationBand, { call, elapsed, spectrum });

const mutes = (microphone: boolean): ComposerConversationMutes => ({
  microphone,
  speaker: false,
  onMicrophone: noop,
  onSpeaker: noop,
});

const onCall = (
  call: ConversationBandProps['call'],
  elapsed?: string,
): ComposerFixture => ({
  ...conversationComposer,
  conversation: {
    kind: 'connected',
    onEnd: noop,
    mutes: mutes(call.microphoneMuted),
    edge: band(call, elapsed),
  },
});

// Reconnecting: warning-coloured dots with a pulse crossing, and the timer keeps counting.
export const bandReconnectingComposer = onCall(
  { ...connected, state: 'none', trouble: 'reconnecting' },
  '3:14',
);

// The microphone is blocked: the bars go dim and red, and the band says so.
export const bandBlockedComposer = onCall(
  { ...connected, trouble: 'microphone-blocked' },
  '3:20',
);
