import { createElement } from 'react';
import { fn } from 'storybook/test';
import type { ComposerConversation } from '#features/composer';
import {
  ConversationEdge,
  conversationPlaceholder,
} from '#features/conversation';
import { syntheticVoiceLevel } from '../../../../mocks/conversation/synthetic-voice-audio';
import type { OpenSessionViewProps } from './session-detail-view';
import { idleSession } from './session-detail-view.mocks';

// The call has run 4 minutes 12 seconds, as Paper's "Electron window" shows it.
const edge = createElement(ConversationEdge, {
  call: { status: 'connected', trouble: null, microphoneMuted: false },
  elapsed: '4:12',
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
  edge,
  level: syntheticVoiceLevel,
} satisfies ComposerConversation;

// A settled Session with a Conversation running in it: the Composer on the call, with its status at the top edge.
export const conversationSession: OpenSessionViewProps = {
  ...idleSession,
  composer: {
    ...idleSession.composer,
    placeholder: conversationPlaceholder(connectedHere),
    conversation: connectedHere,
  },
};
