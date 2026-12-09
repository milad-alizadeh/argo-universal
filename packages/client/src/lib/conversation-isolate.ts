import type { ConversationIsolatePart } from './conversation-isolate-parts';

export { conversationStandingKey } from './conversation-isolate-parts';

// Web and tests have no phone measurement switch. The native file reads the local one.
export function conversationPartOff(_part: ConversationIsolatePart): boolean {
  return false;
}
