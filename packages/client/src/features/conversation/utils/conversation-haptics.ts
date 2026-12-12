import {
  type Haptic,
  type HapticEngine,
  hapticPlayer,
} from '../../../lib/product/haptics/haptic-player';

// The moments of a Conversation a phone answers with a haptic. Interruptions get none: they come often and need no confirmation.
export type ConversationMoment =
  | 'start'
  | 'connected'
  | 'mute'
  | 'unmute'
  | 'end'
  | 'failed';

/*
 * Each moment's haptic, by its platform's documented meaning (docs/research/conversation-call-feedback.md, #3081): a press is
 * an impact, connected and a failed start are a notification's success and error, and mute and unmute feel different.
 */
export const conversationHaptics: Record<ConversationMoment, Haptic> = {
  start: { ios: { impact: 'light' }, android: 'virtual-key' },
  connected: { ios: { notification: 'success' }, android: 'confirm' },
  mute: { ios: { impact: 'rigid' }, android: 'toggle-off' },
  unmute: { ios: { impact: 'soft' }, android: 'toggle-on' },
  end: { ios: { impact: 'medium' }, android: 'confirm' },
  failed: { ios: { notification: 'error' }, android: 'reject' },
};

export type ConversationHapticEngine = HapticEngine;

// Plays a Conversation moment's haptic through the App's haptic player.
export const conversationHapticPlayer = (
  engine: HapticEngine | null,
  os: string,
): ((moment: ConversationMoment) => void) => {
  const play = hapticPlayer(engine, os);

  return (moment) => play(conversationHaptics[moment]);
};
