import type { HapticEngine } from '../src/haptic-player';

// Records each haptic as `kind:value`, or fails each one as a phone that cannot play it does.
export function recordingHapticEngine(
  play: () => Promise<void> = () => Promise.resolve(),
): HapticEngine & { played: string[] } {
  const played: string[] = [];

  return {
    played,
    impact: (style) => {
      played.push(`impact:${style}`);

      return play();
    },
    notification: (type) => {
      played.push(`notification:${type}`);

      return play();
    },
    android: (type) => {
      played.push(`android:${type}`);

      return play();
    },
  };
}
