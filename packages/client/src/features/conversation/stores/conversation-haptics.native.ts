import {
  AndroidHaptics,
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
  performAndroidHapticsAsync,
} from 'expo-haptics';
import { Platform } from 'react-native';
import {
  conversationHapticPlayer,
  type ConversationHapticEngine,
} from '../utils/conversation-haptics';

const impacts: Record<
  Parameters<ConversationHapticEngine['impact']>[0],
  ImpactFeedbackStyle
> = {
  light: ImpactFeedbackStyle.Light,
  medium: ImpactFeedbackStyle.Medium,
  heavy: ImpactFeedbackStyle.Heavy,
  rigid: ImpactFeedbackStyle.Rigid,
  soft: ImpactFeedbackStyle.Soft,
};

const notifications: Record<
  Parameters<ConversationHapticEngine['notification']>[0],
  NotificationFeedbackType
> = {
  success: NotificationFeedbackType.Success,
  warning: NotificationFeedbackType.Warning,
  error: NotificationFeedbackType.Error,
};

const androidHaptics = new Map<string, AndroidHaptics>(
  Object.values(AndroidHaptics).map((haptic) => [haptic, haptic]),
);

const expoHaptics: ConversationHapticEngine = {
  impact: (style) => impactAsync(impacts[style]),
  notification: (type) => notificationAsync(notifications[type]),
  android: (type) =>
    performAndroidHapticsAsync(
      androidHaptics.get(type) ?? AndroidHaptics.No_Haptics,
    ),
};

// A phone plays a Conversation's haptics through `expo-haptics`.
export const playConversationHaptic = conversationHapticPlayer(
  expoHaptics,
  Platform.OS,
);
