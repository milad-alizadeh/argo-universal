import { createElement } from 'react';
import {
  ConversationUndertone,
  type ConversationUndertoneProps,
} from '#features/conversation';
import { heldVoiceAudio } from '../../../../mocks/conversation/held-voice-audio';
import { idleSession } from './session-detail-view.mocks';

const noop = (): void => {};

const connected = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

// An idle Session with a call running in it: the Feed as it was, and the light under the Composer.
const onCall = (light: ConversationUndertoneProps): typeof idleSession => ({
  ...idleSession,
  composer: {
    ...idleSession.composer,
    placeholder: 'Type, or keep talking',
    conversation: {
      kind: 'connected',
      onEnd: noop,
      mutes: {
        microphone: false,
        speaker: false,
        onMicrophone: noop,
        onSpeaker: noop,
      },
      light: createElement(ConversationUndertone, light),
    },
  },
});

// Not on a call: the Composer as it rests, with the voice button.
export const restingCallSession: typeof idleSession = {
  ...idleSession,
  composer: {
    ...idleSession.composer,
    conversation: { kind: 'start', onStart: noop },
  },
};

export const youTalkSession = onCall({
  call: connected,
  spectrum: heldVoiceAudio(0.9, 0),
});

export const agentTalksSession = onCall({
  call: { ...connected, state: 'talking' },
  spectrum: heldVoiceAudio(0, 0.9),
});

export const thinkingSession = onCall({
  call: { ...connected, state: 'thinking' },
  spectrum: heldVoiceAudio(0, 0),
});

export const quietSession = onCall({
  call: connected,
  spectrum: heldVoiceAudio(0, 0),
});
