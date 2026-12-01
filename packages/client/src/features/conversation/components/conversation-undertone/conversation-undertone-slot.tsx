import type { ComposerConversation } from '#features/composer';
import type { ConversationBandProps } from '../conversation-band/conversation-band';
import { runsHere } from '../conversation-band/conversation-band-slot';
import { ConversationUndertone } from './conversation-undertone';

// The Composer's Conversation slot with the light under it, while a call here connects or runs.
export function withLight(
  conversation: ComposerConversation | undefined,
  band: ConversationBandProps | undefined,
): ComposerConversation | undefined {
  if (!band || !runsHere(conversation)) return conversation;

  return {
    ...conversation,
    light: <ConversationUndertone call={band.call} spectrum={band.spectrum} />,
  };
}
