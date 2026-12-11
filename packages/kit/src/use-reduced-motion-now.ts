import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

// Reanimated reads Reduce Motion at startup. Follow changes while the App is open as well.
export function useReducedMotionNow(): boolean {
  const [reducedMotion, setReducedMotion] = useState(useReducedMotion());
  useEffect(() => {
    let needsSnapshot = true;

    const change = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        needsSnapshot = false;
        setReducedMotion(enabled);
      },
    );

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (needsSnapshot) setReducedMotion(enabled);
    });

    return (): void => {
      needsSnapshot = false;
      change.remove();
    };
  }, []);

  return reducedMotion;
}
