import {
  AndroidHaptics,
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
  performAndroidHapticsAsync,
} from 'expo-haptics';
import { Platform } from 'react-native';
import { hapticPlayer, type HapticEngine } from './haptic-player';

const impacts: Record<
  Parameters<HapticEngine['impact']>[0],
  ImpactFeedbackStyle
> = {
  light: ImpactFeedbackStyle.Light,
  medium: ImpactFeedbackStyle.Medium,
  heavy: ImpactFeedbackStyle.Heavy,
  rigid: ImpactFeedbackStyle.Rigid,
  soft: ImpactFeedbackStyle.Soft,
};

const notifications: Record<
  Parameters<HapticEngine['notification']>[0],
  NotificationFeedbackType
> = {
  success: NotificationFeedbackType.Success,
  warning: NotificationFeedbackType.Warning,
  error: NotificationFeedbackType.Error,
};

const androidHaptics = new Map<string, AndroidHaptics>(
  Object.values(AndroidHaptics).map((haptic) => [haptic, haptic]),
);

const expoHaptics: HapticEngine = {
  impact: (style) => impactAsync(impacts[style]),
  notification: (type) => notificationAsync(notifications[type]),
  android: (type) =>
    performAndroidHapticsAsync(
      androidHaptics.get(type) ?? AndroidHaptics.No_Haptics,
    ),
};

// A phone plays its haptics through `expo-haptics`.
export const playHaptic = hapticPlayer(expoHaptics, Platform.OS);
