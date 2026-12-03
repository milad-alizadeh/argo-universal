import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { bezierEasing } from '@repo/kit/bezier-easing';
import { easingCurve, motionDuration } from '@repo/kit/motion';
import {
  Extrapolation,
  interpolate,
  ReduceMotion,
  type SharedValue,
  withTiming,
} from 'react-native-reanimated';

export type AnimatedStyle = ReturnType<typeof useAnimatedStyle>;

// The Composer's call motion runs whatever the system asks; reduced motion is answered with fades instead.
export const always = ReduceMotion.Never;

export const decelerate = bezierEasing(easingCurve.decelerate);

export const standard = bezierEasing(easingCurve.standard);

export const controlIn = (): number =>
  withTiming(1, { duration: motionDuration.enter, reduceMotion: always });

// How far in a control is, as its opacity, clamped where the spring passes 1.
export const shownOpacity = (value: number): number => {
  'worklet';

  return interpolate(value, [0, 1], [0, 1], Extrapolation.CLAMP);
};

export function useControlStyle(shown: SharedValue<number>): AnimatedStyle {
  return useAnimatedStyle(
    () => ({
      opacity: shownOpacity(shown.get()),
    }),
    [shown],
  );
}
