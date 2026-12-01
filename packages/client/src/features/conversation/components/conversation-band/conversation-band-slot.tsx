import type { ComposerConversation } from '#features/composer';

const callHere: ReadonlySet<ComposerConversation['kind']> = new Set([
  'connecting',
  'connected',
]);

type CallSlot = Extract<
  ComposerConversation,
  { kind: 'connecting' | 'connected' }
>;

export const runsHere = (
  conversation: ComposerConversation | undefined,
): conversation is CallSlot =>
  conversation !== undefined && callHere.has(conversation.kind);
