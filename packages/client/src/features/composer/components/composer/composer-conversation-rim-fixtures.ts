import { createElement } from 'react';
import { makeMutable } from 'react-native-reanimated';
import {
  ConversationClock,
  ConversationRim,
  type ConversationRimProps,
  type VoiceBands,
} from '#features/conversation';
import type { ComposerMockProps } from '../../../../../mocks/composer-mock';
import { conversationComposer } from './composer-conversation-fixtures';

type ComposerFixture = Pick<
  ComposerMockProps,
  'draft' | 'placeholder' | 'conversation'
>;

const noop = (): void => {};

// Both voices at one steady level, as a phone's native reading leaves them, so a still picture shows a lit rim.
const levels = makeMutable<VoiceBands>({ user: [0.7], agent: [0.7] });

const connected = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

// A phone's call: the light round the card's edge and the timer beside the microphone, with no band.
const onCall = (
  call: ConversationRimProps['call'],
  elapsed: string,
): ComposerFixture => ({
  ...conversationComposer,
  conversation: {
    kind: 'connected',
    onEnd: noop,
    mutes: {
      microphone: call.microphoneMuted,
      speaker: false,
      onMicrophone: noop,
      onSpeaker: noop,
    },
    rim: createElement(ConversationRim, { call, levels }),
    clock: createElement(ConversationClock, { call, elapsed }),
  },
});

// Listening: a warm point of light goes clockwise round the card.
export const rimListeningComposer = onCall(connected, '1:20');

// Talking: a cool point goes the other way.
export const rimTalkingComposer = onCall(
  { ...connected, state: 'talking' },
  '1:24',
);

// Nobody speaks: the rim rests as a hairline and the timer keeps counting.
export const rimQuietComposer = onCall(
  { ...connected, state: 'thinking' },
  '1:31',
);

// Reconnecting: the whole rim holds the warning colour, and the state is written beside the timer.
export const rimReconnectingComposer = onCall(
  { ...connected, state: 'none', trouble: 'reconnecting' },
  '1:40',
);
