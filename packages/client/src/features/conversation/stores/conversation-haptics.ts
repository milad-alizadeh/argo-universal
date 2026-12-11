import { conversationHapticPlayer } from '../utils/conversation-haptics';

// A page has no haptics to play.
export const playConversationHaptic = conversationHapticPlayer(null, 'web');
