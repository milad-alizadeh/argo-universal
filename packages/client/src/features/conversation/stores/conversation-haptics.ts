import { playHaptic } from '@repo/kit/haptics';
import {
  type ConversationMoment,
  conversationHaptics,
} from '../utils/conversation-haptics';

// A phone plays a Conversation's haptics through `expo-haptics`; a page has none to play.
export const playConversationHaptic = (moment: ConversationMoment): void =>
  playHaptic(conversationHaptics[moment]);
