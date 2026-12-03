import { createElement, type ReactNode } from 'react';
import {
  ConversationEdge,
  type ConversationEdgeProps,
} from '#features/conversation';
import type { ComposerMockProps } from '../../../../../mocks/composer-mock';
import { syntheticVoiceLevel } from '../../../../../mocks/conversation/synthetic-voice-audio';
import {
  conversationComposer,
  conversationConnectingComposer,
} from './composer-conversation-fixtures';
import type {
  ComposerConversation,
  ComposerConversationMutes,
} from './composer-types';

type ComposerFixture = Pick<
  ComposerMockProps,
  'draft' | 'placeholder' | 'conversation'
>;

type ConnectedComposerFixture = ComposerFixture & {
  conversation: Extract<ComposerConversation, { kind: 'connected' }>;
};

const noop = (): void => {};

const connected = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

const edge = (
  call: ConversationEdgeProps['call'],
  elapsed = '2:43',
): ReactNode =>
  createElement(ConversationEdge, {
    call,
    elapsed,
  });

const mutes = (microphone: boolean): ComposerConversationMutes => ({
  microphone,
  speaker: false,
  onMicrophone: noop,
  onSpeaker: noop,
});

const onCall = (
  call: ConversationEdgeProps['call'],
  elapsed?: string,
): ConnectedComposerFixture => ({
  ...conversationComposer,
  conversation: {
    kind: 'connected',
    onEnd: noop,
    mutes: mutes(call.microphoneMuted),
    edge: edge(call, elapsed),
    level: syntheticVoiceLevel,
  },
});

// The timer starts once the call connects.
export const edgeConnectingComposer = {
  ...conversationConnectingComposer,
  conversation: {
    kind: 'connecting',
    onEnd: noop,
    edge: edge({ ...connected, state: 'none' }),
  },
} satisfies ComposerFixture;

export const edgeListeningComposer = onCall(connected);

export const edgeTalkingComposer = onCall(
  { ...connected, state: 'talking' },
  '2:51',
);

export const edgeMutedComposer = onCall(
  { ...connected, microphoneMuted: true },
  '3:10',
);

// A reconnect keeps the timer running.
export const edgeReconnectingComposer = onCall(
  { ...connected, state: 'none', trouble: 'reconnecting' },
  '3:14',
);

export const edgeThinkingComposer = onCall(
  { ...connected, state: 'thinking' },
  '3:02',
);

export const edgeBlockedComposer = onCall(
  { ...connected, trouble: 'microphone-blocked' },
  '3:20',
);
