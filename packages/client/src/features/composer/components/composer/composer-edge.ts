import type { ReactNode } from 'react';
import type { ComposerConversation, ComposerProps } from './composer-types';

export const conversationIsOpenHere = (
  conversation: ComposerConversation | undefined,
): conversation is Extract<
  ComposerConversation,
  { kind: 'connecting' | 'connected' }
> => conversation?.kind === 'connecting' || conversation?.kind === 'connected';

export const edgeOf = ({
  conversation,
}: Pick<ComposerProps, 'conversation'>): ReactNode =>
  conversation && 'edge' in conversation ? conversation.edge : null;
