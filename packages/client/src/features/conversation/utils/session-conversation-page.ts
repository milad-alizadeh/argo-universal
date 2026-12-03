import type { ComposerConversation } from '#features/composer';
import type { ConversationEdgeProps } from '../components/conversation-edge/conversation-edge';
import type { ConversationConnection } from '../types/conversation-connection';
import type { SessionConversation } from './session-conversation';

// What a Session page takes of the Conversation, under the names its Composer props read.
export type SessionPageConversation = Pick<SessionConversation, 'partials'> & {
  // Absent where this App carries no audio, so the Composer offers no Conversation button.
  conversation: ComposerConversation | undefined;
};

// Puts the status along the Conversation slot's top edge while a call here connects or runs.
export type DrawEdge = (
  slot: ComposerConversation | undefined,
  status: ConversationEdgeProps | undefined,
  level: (() => number) | undefined,
) => ComposerConversation | undefined;

// An App with no audio connection offers no slot at all; one with it gets the slot, with the status on a call here.
export const sessionPageConversation = (
  connection: ConversationConnection | null,
  view: SessionConversation,
  { drawEdge, readsLevels }: { drawEdge: DrawEdge; readsLevels: boolean },
): SessionPageConversation => {
  if (!connection) return { partials: view.partials, conversation: undefined };

  const level = (): number => {
    const { input, output } = connection.levels();

    return Math.max(input, output);
  };

  return {
    partials: view.partials,
    conversation: drawEdge(
      view.composer,
      view.edge,
      readsLevels ? level : undefined,
    ),
  };
};
