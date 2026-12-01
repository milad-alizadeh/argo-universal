import { createElement } from 'react';
import { fn } from 'storybook/test';
import type { ComposerConversation } from '#features/composer';
import {
  conversationPlaceholder,
  ConversationUndertone,
} from '#features/conversation';
import { syntheticVoiceAudio } from '../../../../mocks/conversation/synthetic-voice-audio';
import type { OpenSessionViewProps } from './session-detail-view';
import { idleSession } from './session-detail-view.mocks';

// Sound with no microphone and no voice, so the light moves as it would on a call.
const { spectrum } = syntheticVoiceAudio();

const light = createElement(ConversationUndertone, {
  call: { state: 'listening', trouble: null, microphoneMuted: false },
  spectrum,
});

const mutes = {
  microphone: false,
  speaker: false,
  onMicrophone: fn(),
  onSpeaker: fn(),
};

const connectedHere = {
  kind: 'connected',
  onEnd: fn(),
  mutes,
  light,
} satisfies ComposerConversation;

// A settled Session with a Conversation running in it: the Composer on the call, with the light under it.
export const conversationSession: OpenSessionViewProps = {
  ...idleSession,
  composer: {
    ...idleSession.composer,
    placeholder: conversationPlaceholder(connectedHere),
    conversation: connectedHere,
  },
};
