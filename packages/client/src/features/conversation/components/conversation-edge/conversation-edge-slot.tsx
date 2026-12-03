import {
  type ComposerConversation,
  conversationIsOpenHere,
} from '#features/composer';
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
    edge: <ConversationEdge {...status} />,
    ...(level && { level }),
  };
}
