import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { bezierEasing } from '@repo/kit/bezier-easing';
import { easingCurve, motionDuration } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useEffect, useState } from 'react';
import type { ViewStyle } from 'react-native';
import {
  cancelAnimation,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const frameFadeEase = bezierEasing(easingCurve.decelerate);

export interface FrameReveal {
  frameStyle: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
  loadingStyle: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
  showLoading: boolean;
}

export function useFrameReveal(ready: boolean, revealKey: string): FrameReveal {
  const reduced = useReducedMotionNow();
  const opacity = useSharedValue(ready ? 1 : 0);

  const [revealedFor, setRevealedFor] = useState<string | null>(
    ready ? revealKey : null,
  );

  useEffect(() => {
    if (!ready) {
      cancelAnimation(opacity);
      opacity.set(0);

      return;
    }

    if (reduced) {
      opacity.set(1);

      return;
    }

    opacity.set(
      withTiming(1, { duration: motionDuration.enter, easing: frameFadeEase }),
    );

    const timer = setTimeout(
      () => setRevealedFor(revealKey),
      motionDuration.enter,
    );

    return (): void => clearTimeout(timer);
  }, [ready, reduced, opacity, revealKey]);

  useEffect(() => (): void => cancelAnimation(opacity), [opacity]);

  const frameStyle = useAnimatedStyle(
    () => ({ opacity: opacity.get() }),
    [opacity],
  );

  const loadingStyle = useAnimatedStyle(
    () => ({ opacity: 1 - opacity.get() }),
    [opacity],
  );

  return {
    frameStyle,
    loadingStyle,
    showLoading: !ready || (!reduced && revealedFor !== revealKey),
  };
}
