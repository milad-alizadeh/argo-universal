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
  status: 'connected',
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
    edge: edge({ ...connected, status: 'connecting' }),
  },
} satisfies ComposerFixture;

export const edgeConnectedComposer = onCall(connected);

export const edgeMutedComposer = onCall(
  { ...connected, microphoneMuted: true },
  '3:10',
);

// A reconnect keeps the timer running.
export const edgeReconnectingComposer = onCall(
  { ...connected, trouble: 'reconnecting' },
  '3:14',
);

export const edgeBlockedComposer = onCall(
  { ...connected, trouble: 'microphone-blocked' },
  '3:20',
);
