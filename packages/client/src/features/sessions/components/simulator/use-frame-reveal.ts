import { cssBezier } from '@repo/kit/bezier-easing';
import { easingCurve, motionDuration } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useEffect, useState } from 'react';
import type { ViewStyle } from 'react-native';
import type { CSSStyle } from 'react-native-reanimated';

const frameFadeEase = cssBezier(easingCurve.decelerate);

type RevealStyle = CSSStyle<ViewStyle>;

export interface FrameReveal {
  frameStyle: RevealStyle;
  loadingStyle: RevealStyle;
  showLoading: boolean;
}

// Hiding is instant; only a reveal fades.
function revealStyleOf(opacity: number, fades: boolean): RevealStyle {
  return {
    opacity,
    transitionProperty: 'opacity',
    transitionDuration: fades ? motionDuration.enter : 0,
    transitionTimingFunction: frameFadeEase,
  };
}

export function useFrameReveal(ready: boolean, revealKey: string): FrameReveal {
  const reduced = useReducedMotionNow();

  const [revealedFor, setRevealedFor] = useState<string | null>(
    ready ? revealKey : null,
  );

  useEffect(() => {
    if (!ready || reduced) return;

    const timer = setTimeout(
      () => setRevealedFor(revealKey),
      motionDuration.enter,
    );

    return (): void => clearTimeout(timer);
  }, [ready, reduced, revealKey]);

  const fades = ready && !reduced;
  const shown = ready ? 1 : 0;

  return {
    frameStyle: revealStyleOf(shown, fades),
    loadingStyle: revealStyleOf(1 - shown, fades),
    showLoading: !ready || (!reduced && revealedFor !== revealKey),
  };
}
