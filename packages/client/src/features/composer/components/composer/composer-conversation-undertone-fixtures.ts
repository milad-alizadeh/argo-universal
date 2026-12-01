import { createElement, type ReactNode } from 'react';
import {
  ConversationUndertone,
  type ConversationUndertoneProps,
} from '#features/conversation';
import type { ComposerMockProps } from '../../../../../mocks/composer-mock';
import { heldVoiceAudio } from '../../../../../mocks/conversation/held-voice-audio';
import { conversationComposer } from './composer-conversation-fixtures';

type ComposerFixture = Pick<
  ComposerMockProps,
  'draft' | 'placeholder' | 'conversation'
>;

const noop = (): void => {};

const connected = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

const light = (props: ConversationUndertoneProps): ReactNode =>
  createElement(ConversationUndertone, props);

const onCall = (props: ConversationUndertoneProps): ComposerFixture => ({
  ...conversationComposer,
  conversation: {
    kind: 'connected',
    onEnd: noop,
    mutes: {
      microphone: props.call.microphoneMuted,
      speaker: false,
      onMicrophone: noop,
      onSpeaker: noop,
    },
    light: light(props),
  },
});

// The person talks: speech orange, brightest under the microphone's end.
export const undertoneYouTalkComposer = onCall({
  call: connected,
  spectrum: heldVoiceAudio(0.9, 0),
});

// The Agent talks: info blue, brightest under the other end.
export const undertoneAgentTalksComposer = onCall({
  call: { ...connected, state: 'talking' },
  spectrum: heldVoiceAudio(0, 0.9),
});

// The Agent thinks: a faint blue in the middle that breathes.
export const undertoneThinkingComposer = onCall({
  call: { ...connected, state: 'thinking' },
  spectrum: heldVoiceAudio(0, 0),
});

// Nobody speaks: a trace of orange, so the call still reads as open.
export const undertoneQuietComposer = onCall({
  call: connected,
  spectrum: heldVoiceAudio(0, 0),
});

// The microphone is muted: the trace stays, and the mic button reads red.
export const undertoneMutedComposer = onCall({
  call: { ...connected, microphoneMuted: true },
  spectrum: heldVoiceAudio(0.9, 0),
});
