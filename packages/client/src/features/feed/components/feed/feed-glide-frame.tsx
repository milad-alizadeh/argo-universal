import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { easingCurve } from '@repo/kit/motion';
import type * as React from 'react';
import { useCallback } from 'react';
import Animated, {
  Easing,
  type SharedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import {
  FeedGrowth,
  type FeedGlideFrameProps,
  glideMilliseconds,
  hasScrolled,
  maxGlide,
  useMayGlide,
} from './feed-glide';

const { x1, y1, x2, y2 } = easingCurve.glow;

const timing = {
  duration: glideMilliseconds,
  easing: Easing.bezier(x1, y1, x2, y2),
};

// Draws the Feed lower by what it grew, on top of any glide still playing, then eases it back into place.
function glide(offset: SharedValue<number>, grown: number): void {
  'worklet';
  offset.set(Math.min(maxGlide, offset.get() + grown));
  offset.set(withTiming(0, timing));
}

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. It is one transform on the UI thread. It writes no scroll
 * position and changes no layout, and the list never hears of it.
 */
export function FeedGlideFrame({
  list,
  follows,
  children,
}: FeedGlideFrameProps): React.JSX.Element {
  const offset = useSharedValue(0);
  const may = useMayGlide(follows);

  const onGrowth = useCallback(
    (grown: number) => {
      if (may.current && hasScrolled(list)) scheduleOnUI(glide, offset, grown);
    },
    [list, may, offset],
  );

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
  }));

  // On a wide window `feed-scrollbar` keeps the web scrollbar drawn while the Feed can scroll, rather than only while it moves.
  return (
    <FeedGrowth value={onGrowth}>
      <Animated.View className="feed-scrollbar min-h-0 flex-1" style={style}>
        {children}
      </Animated.View>
    </FeedGrowth>
  );
}
