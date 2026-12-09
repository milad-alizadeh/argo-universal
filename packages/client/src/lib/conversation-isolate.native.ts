import { requireOptionalNativeModule } from 'expo';
import {
  conversationPartDisabled,
  type ConversationIsolatePart,
} from './conversation-isolate-parts';

export { conversationStandingKey } from './conversation-isolate-parts';

// The levels module reports the local measurement list. A build without that function isolates nothing.
const isolateArgument =
  requireOptionalNativeModule<{
    isolation?: () => string;
  }>('ArgoConversationLevels')?.isolation?.() ?? '';

// True when this local build was asked to turn the part off. A normal launch leaves it false.
export function conversationPartOff(part: ConversationIsolatePart): boolean {
  return conversationPartDisabled(isolateArgument, part);
}
