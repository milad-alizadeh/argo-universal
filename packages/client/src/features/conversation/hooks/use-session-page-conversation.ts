import { useCallback } from 'react';
import { Platform } from 'react-native';
import { withEdge } from '../components/conversation-edge/conversation-edge-slot';
import {
  conversationLevel,
  type ConversationConnection,
} from '../types/conversation-connection';
import type { SessionConversation } from '../utils/session-conversation';
import {
  sessionPageConversation,
  type SessionPageConversation,
} from '../utils/session-conversation-page';

export function useSessionPageConversation(
  connection: ConversationConnection | null,
  view: SessionConversation,
): SessionPageConversation {
  const level = useCallback(() => conversationLevel(connection), [connection]);

  return sessionPageConversation(connection, view, {
    drawEdge: withEdge,
    ...(Platform.OS === 'web' && { level }),
  });
}
