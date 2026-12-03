import type { ReactNode } from 'react';
import type { ComposerConversation, ComposerProps } from './composer-types';

export const conversationIsOpenHere = (
  conversation: ComposerConversation | undefined,
): conversation is Extract<
  ComposerConversation,
  { kind: 'connecting' | 'connected' }
> => conversation?.kind === 'connecting' || conversation?.kind === 'connected';

// What a call here draws along the card's top edge, if anything.
export const edgeOf = ({
  conversation,
}: Pick<ComposerProps, 'conversation'>): ReactNode =>
  conversation && 'edge' in conversation ? conversation.edge : null;
