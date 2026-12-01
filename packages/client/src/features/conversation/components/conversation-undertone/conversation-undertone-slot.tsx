import type { ComposerConversation } from '#features/composer';
import {
  ConversationBand,
  type ConversationBandProps,
} from '../conversation-band/conversation-band';
import { runsHere } from '../conversation-band/conversation-band-slot';
import { ConversationUndertone } from './conversation-undertone';
import { inTrouble } from './undertone-look';

/*
 * The Composer's Conversation slot while a call here connects or runs: the light under it, or, for a call in
 * trouble, the band along its top edge, which says what is wrong until a light is designed for that (#2796).
 */
export function withLight(
  conversation: ComposerConversation | undefined,
  band: ConversationBandProps | undefined,
): ComposerConversation | undefined {
  if (!band || !runsHere(conversation)) return conversation;

  return inTrouble(band.call)
    ? { ...conversation, edge: <ConversationBand {...band} /> }
    : {
        ...conversation,
        light: (
          <ConversationUndertone call={band.call} spectrum={band.spectrum} />
        ),
      };
}
