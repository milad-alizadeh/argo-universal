import type { ComposerConversation } from '#features/composer';

// How long New Session waits to start a requested Conversation before it forgets the request.
export const requestedConversationWaitMs = 20_000;

export interface RequestedConversationFacts {
  // New Session was opened to start a Conversation, as the App Shortcut opens it, and has not handled that yet.
  requested: boolean;
  // The page is the one the person is looking at.
  focused: boolean;
  // The request has waited longer than `requestedConversationWaitMs`.
  expired: boolean;
  // The Empty Session's choices have settled on a connected Server, so the Session can open.
  ready: boolean;
  // New Session's voice slot as the Composer draws it.
  slot: ComposerConversation | undefined;
}

export type RequestedConversationStep = 'none' | 'wait' | 'press' | 'drop';

const dropped = ({ focused, expired }: RequestedConversationFacts): boolean =>
  !focused || expired;

/*
 * What New Session does with a request to start a Conversation: press its own voice button once it is offered and
 * the Session can open, as the person would. A Conversation shown running in another Session keeps its pointer and
 * the request waits, since an App back from the background shows its last status until the Server answers. Leaving
 * the page or waiting too long forgets the request, so it never starts a Conversation by surprise.
 */
export function requestedConversation(
  facts: RequestedConversationFacts,
): RequestedConversationStep {
  if (!facts.requested) return 'none';

  if (dropped(facts)) return 'drop';

  return facts.ready && facts.slot?.kind === 'start' ? 'press' : 'wait';
}
