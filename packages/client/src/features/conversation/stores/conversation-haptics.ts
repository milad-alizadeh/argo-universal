import { playHaptic } from '../../../lib/product/haptics/play-haptic';
import {
  type ConversationMoment,
  conversationHaptics,
} from '../utils/conversation-haptics';

// A phone plays a Conversation's haptics through `expo-haptics`; a page has none to play.
export const playConversationHaptic = (moment: ConversationMoment): void =>
  playHaptic(conversationHaptics[moment]);
