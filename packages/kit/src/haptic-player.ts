import type {
  AndroidHaptics,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
} from 'expo-haptics';

type IosHaptic =
  | { impact: `${ImpactFeedbackStyle}` }
  | { notification: `${NotificationFeedbackType}` };

// One haptic, by its platform's documented meaning on each phone.
export interface Haptic {
  ios: IosHaptic;
  // Android's haptics engine, which the Expo docs prefer over the vibrator `impactAsync` uses there.
  android: `${AndroidHaptics}`;
}

// What plays a haptic on this phone: `expo-haptics`, or a recording in tests.
export interface HapticEngine {
  impact: (style: `${ImpactFeedbackStyle}`) => Promise<void>;
  notification: (type: `${NotificationFeedbackType}`) => Promise<void>;
  android: (type: `${AndroidHaptics}`) => Promise<void>;
}

function play(
  engine: HapticEngine,
  os: string,
  haptic: Haptic,
): Promise<void> | undefined {
  if (os === 'android') return engine.android(haptic.android);

  if (os !== 'ios') return undefined;

  return 'impact' in haptic.ios
    ? engine.impact(haptic.ios.impact)
    : engine.notification(haptic.ios.notification);
}

const ignore = (): void => {};

/*
 * The one place the App's haptics play from. Only phones play them; a phone that cannot (no motor, haptics off, Low
 * Power Mode, a build without the module) skips the haptic and the App carries on.
 */
export const hapticPlayer =
  (engine: HapticEngine | null, os: string) =>
  (haptic: Haptic): void => {
    if (engine) void play(engine, os, haptic)?.catch(ignore);
  };
