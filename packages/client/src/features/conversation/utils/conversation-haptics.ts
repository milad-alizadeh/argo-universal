import type {
  AndroidHaptics,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
} from 'expo-haptics';

// The moments of a Conversation a phone answers with a haptic. Interruptions get none: they come often and need no confirmation.
export type ConversationMoment =
  | 'start'
  | 'connected'
  | 'mute'
  | 'unmute'
  | 'end'
  | 'failed';

type IosHaptic =
  | { impact: `${ImpactFeedbackStyle}` }
  | { notification: `${NotificationFeedbackType}` };

interface ConversationHaptic {
  ios: IosHaptic;
  // Android's haptics engine, which the Expo docs prefer over the vibrator `impactAsync` uses there.
  android: `${AndroidHaptics}`;
}

/*
 * Each moment's haptic, by its platform's documented meaning (docs/research/conversation-call-feedback.md, #3081): a press is
 * an impact, connected and a failed start are a notification's success and error, and mute and unmute feel different.
 */
const conversationHaptics: Record<ConversationMoment, ConversationHaptic> = {
  start: { ios: { impact: 'light' }, android: 'virtual-key' },
  connected: { ios: { notification: 'success' }, android: 'confirm' },
  mute: { ios: { impact: 'rigid' }, android: 'toggle-off' },
  unmute: { ios: { impact: 'soft' }, android: 'toggle-on' },
  end: { ios: { impact: 'medium' }, android: 'confirm' },
  failed: { ios: { notification: 'error' }, android: 'reject' },
};

// What plays a haptic on this phone: `expo-haptics`, or a recording in tests.
export interface ConversationHapticEngine {
  impact: (style: `${ImpactFeedbackStyle}`) => Promise<void>;
  notification: (type: `${NotificationFeedbackType}`) => Promise<void>;
  android: (type: `${AndroidHaptics}`) => Promise<void>;
}

function play(
  engine: ConversationHapticEngine,
  os: string,
  haptic: ConversationHaptic,
): Promise<void> | undefined {
  if (os === 'android') return engine.android(haptic.android);

  if (os !== 'ios') return undefined;

  return 'impact' in haptic.ios
    ? engine.impact(haptic.ios.impact)
    : engine.notification(haptic.ios.notification);
}

const ignore = (): void => {};

/*
 * The one place a Conversation's haptics play from. Only phones play them; a phone that cannot (no motor, haptics off, Low
 * Power Mode, a build without the module) skips the haptic and the Conversation carries on.
 */
export const conversationHapticPlayer =
  (engine: ConversationHapticEngine | null, os: string) =>
  (moment: ConversationMoment): void => {
    if (engine)
      void play(engine, os, conversationHaptics[moment])?.catch(ignore);
  };
