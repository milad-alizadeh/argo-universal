import type * as React from 'react';
import { View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { easingCurve } from '#kit/motion';
import { useReducedMotionNow } from '#kit/use-reduced-motion-now';
import { fadeMilliseconds } from './reveal-timing';

const { x1, y1, x2, y2 } = easingCurve.glow;

// The fade a run of arriving text plays (stacked-prose.tsx), played once on the UI thread as the marker mounts.
const fadeIn = {
  flexShrink: 0,
  animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
  animationDuration: fadeMilliseconds,
  animationTimingFunction: cubicBezier(x1, y1, x2, y2),
} as const;

interface ArrivingMarkerProps {
  // Set when the item arrived while its message streamed: the marker fades in with the item's first words.
  arriving: boolean;
  children: React.ReactNode;
}

export function ArrivingMarker({
  arriving,
  children,
}: ArrivingMarkerProps): React.JSX.Element {
  const reduced = useReducedMotionNow();

  return arriving && !reduced ? (
    <Animated.View style={fadeIn}>{children}</Animated.View>
  ) : (
    <View className="shrink-0">{children}</View>
  );
}
