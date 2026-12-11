import { Platform } from 'react-native';
import {
  type ComposerConversation,
  conversationIsOpenHere,
} from '#features/composer';
import { ConversationAnnouncer } from './conversation-announcer';
import {
  ConversationEdge,
  type ConversationEdgeProps,
} from './conversation-edge';

export function withEdge(
  conversation: ComposerConversation | undefined,
  status: ConversationEdgeProps | undefined,
  level: (() => number) | undefined,
): ComposerConversation | undefined {
  if (!status || !conversationIsOpenHere(conversation)) return conversation;

  return {
    ...conversation,
    ...(Platform.OS === 'web' && { edge: <ConversationEdge {...status} /> }),
    announcement: <ConversationAnnouncer {...status.call} />,
    ...(level && { level }),
  };
}
