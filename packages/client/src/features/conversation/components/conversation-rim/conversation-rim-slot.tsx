import type { ComposerConversation } from '#features/composer';
import type { ConversationBandProps } from '../conversation-band/conversation-band';
import { runsHere } from '../conversation-band/conversation-band-slot';
import { ConversationClock } from './conversation-clock';
import { ConversationRim } from './conversation-rim';

// A phone's Conversation slot: the light round the Composer's edge and the timer beside the microphone, while a call here connects or runs.
export function withRim(
  conversation: ComposerConversation | undefined,
  band: ConversationBandProps | undefined,
): ComposerConversation | undefined {
  if (!band || !runsHere(conversation)) return conversation;

  const { call, elapsed, spectrum } = band;

  return {
    ...conversation,
    rim: <ConversationRim call={call} levels={spectrum} />,
    clock: <ConversationClock call={call} elapsed={elapsed} />,
  };
}
