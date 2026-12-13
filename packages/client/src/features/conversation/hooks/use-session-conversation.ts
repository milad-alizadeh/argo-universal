import type { ConversationStatus } from '@repo/contracts';
import { useClock } from '@repo/kit/use-clock';
import { useMutation } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useTRPC } from '#features/connection';
import { sessionHref } from '#lib/product/navigation/navigation';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { useServerScope } from '#lib/product/server-scope';
import { useConversationConnection } from '../stores/conversation-connection-context';
import { playConversationHaptic } from '../stores/conversation-haptics';
import {
  placedConversation,
  placingConversationId,
  usePlacedSession,
  withPlacedConversation,
} from '../stores/placed-conversation';
import type { ConversationConnection } from '../types/conversation-connection';
import {
  sessionConversation,
  type SessionConversationActions,
  type SessionConversationInput,
} from '../utils/session-conversation';
import type { SessionPageConversation } from '../utils/session-conversation-page';
import { useSessionTitle, useStartCall } from './use-conversation-reads';
import { useServerConversationStatus } from './use-conversation-status';
import { useHeldPartials } from './use-held-partials';
import { type SessionMutes, useSessionMutes } from './use-session-mutes';
import { useSessionPageConversation } from './use-session-page-conversation';

// The Session page a call is seen from, and how it opens its live Feed again after a start.
export interface ConversationPage {
  sessionId: string;
  resumeFeed: () => void;
}

// Starts the call in the Session the page shows, then resumes the page's Feed (see `startConversation`).
function useStartHere(
  { sessionId, resumeFeed }: ConversationPage,
  connection: ConversationConnection | null,
): () => void {
  const start = useStartCall(connection, resumeFeed);

  // The press is heard at once; the microphone, the offer and the Server's start follow.
  return () => {
    connection?.cueStarting();
    void start(sessionId);
  };
}

const noAnswer = (): undefined => undefined;

const noSubscription = (): (() => void) => () => {};

function useActions(
  page: ConversationPage,
  connection: ConversationConnection | null,
  mutes: SessionMutes,
): SessionConversationActions {
  const end = useMutation(useTRPC().conversation.end.mutationOptions());
  const navigate = useNavigateFromShown();
  const { id: serverId } = useServerScope();

  return {
    start: useStartHere(page, connection),
    end: (conversationId) => {
      if (conversationId === placingConversationId) {
        if (!placedConversation.holds(serverId, page.sessionId)) return;
        placedConversation.release(serverId, page.sessionId);
        connection?.close();

        return;
      }

      if (connection?.conversationId() !== conversationId) return;
      placedConversation.release(serverId, page.sessionId);
      connection.close();
      end.mutate({ sessionId: page.sessionId, conversationId });
    },
    setMicrophoneMuted: mutes.setMicrophoneMuted,
    setSpeakerMuted: mutes.setSpeakerMuted,
    open: (target) => navigate(sessionHref(target, serverId)),
  };
}

// The Session the call runs in, when it runs in another one than the page shows.
const elsewhereOf = (
  callSession: string | undefined,
  sessionId: string,
): string | undefined => (callSession === sessionId ? undefined : callSession);

const callSessionOf = (status: ConversationStatus): string | undefined =>
  status.conversation?.sessionId;

// A Session's title when it is the one the call runs in, and the page shows another.
function useTitleOf(
  status: ConversationStatus,
  sessionId: string,
): SessionConversationInput['titleOf'] {
  const callSession = callSessionOf(status);
  const title = useSessionTitle(elsewhereOf(callSession, sessionId));

  return (id) => (id === callSession ? title : undefined);
}

function useInput(
  { sessionId, resumeFeed }: ConversationPage,
  connection: ConversationConnection | null,
  serverStatus: ConversationStatus,
): SessionConversationInput {
  const mutes = useSessionMutes(connection);

  const answeredConversationId = useSyncExternalStore(
    connection?.subscribe ?? noSubscription,
    connection?.conversationId ?? noAnswer,
    noAnswer,
  );

  const placing = usePlacedSession(useServerScope().id);
  const serverCall = serverStatus.conversation;

  const awaitingAnswer =
    serverCall &&
    serverCall.sessionId === placing &&
    serverCall.conversationId !== answeredConversationId;

  const status = withPlacedConversation(
    awaitingAnswer ? { ...serverStatus, conversation: null } : serverStatus,
    placing,
  );

  const conversationId = status.conversation?.conversationId;

  const carriedConversationId =
    conversationId === placingConversationId
      ? placingConversationId
      : answeredConversationId;

  return {
    status,
    carriedConversationId,
    sessionId,
    now: useClock(
      Platform.OS === 'web' &&
        carriedConversationId === conversationId &&
        callSessionOf(status) === sessionId,
    ),
    mutes: mutes.mutes,
    titleOf: useTitleOf(status, sessionId),
    haptic: playConversationHaptic,
    actions: useActions({ sessionId, resumeFeed }, connection, mutes),
  };
}

/*
 * A Session page's view of the Conversation: the one place that follows the Server's status and the connection, read
 * through `sessionConversation`. The Composer, with the status along its edge, and the Feed's partial words all come from here,
 * so none of them needs another to have subscribed first.
 */
export function useSessionConversation(
  page: ConversationPage,
): SessionPageConversation {
  const connection = useConversationConnection();
  const status = useServerConversationStatus();
  const view = sessionConversation(useInput(page, connection, status));
  const partials = useHeldPartials(view.partials);

  return useSessionPageConversation(connection, {
    ...view,
    partials: status.conversation && !view.edge ? view.partials : partials,
  });
}
