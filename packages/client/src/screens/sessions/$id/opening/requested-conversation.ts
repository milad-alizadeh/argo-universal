import type { ComposerConversation } from '#features/composer';

export interface RequestedConversationFacts {
  // New Session was opened to start a Conversation, as the App Shortcut opens it.
  requested: boolean;
  // The page is the one the person is looking at.
  focused: boolean;
  // The Server is connected and the Project and Agent have settled, so the Session can open.
  ready: boolean;
  // New Session's voice slot as the Composer draws it.
  slot: ComposerConversation | undefined;
}

export type RequestedConversationStep = 'none' | 'wait' | 'press' | 'drop';

/*
 * What New Session does with a request to start a Conversation: press its own voice button once it is offered and
 * the Session can open, as the person would. A call running elsewhere keeps its pointer and starts nothing, and
 * leaving the page forgets the request, so it never starts a call later.
 */
export function requestedConversation({
  requested,
  focused,
  ready,
  slot,
}: RequestedConversationFacts): RequestedConversationStep {
  if (!requested) return 'none';

  if (!focused || slot?.kind === 'elsewhere') return 'drop';

  return ready && slot?.kind === 'start' ? 'press' : 'wait';
}
