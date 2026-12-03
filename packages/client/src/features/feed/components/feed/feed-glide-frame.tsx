import {
  useAnimatedReaction,
  useAnimatedStyle,
} from '@repo/kit/animated-hooks';
import { easingCurve } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import { useCallback, useEffect, useMemo } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import Animated, {
  type AnimatedRef,
  Easing,
  measure,
  type SharedValue,
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  FeedGlideContext,
  type AttachScrollView,
  type FeedGlideFrameProps,
  glideMilliseconds,
  maxGlide,
  type RowGlide,
} from './feed-glide';

const { x1, y1, x2, y2 } = easingCurve.glow;

const timing = {
  duration: glideMilliseconds,
  easing: Easing.bezier(x1, y1, x2, y2),
};

// Draws the Feed lower by what it moved, on top of any glide still playing, then eases it back into place.
function glide(offset: SharedValue<number>, moved: number): void {
  'worklet';
  offset.set(Math.min(maxGlide, offset.get() + moved));
  offset.set(withTiming(0, timing));
}

// How much taller the row being written is than when it was last read; none the first time a row is read.
function growthOf(row: AnimatedRef<ViewInstance>, height: SharedValue<number>): number {
  'worklet';
  const box = measure(row);

  if (!box) return 0;

  const before = height.get();
  height.set(box.height);

  return before > 0 ? box.height - before : 0;
}

// Whether the Feed may glide, where the UI thread reads it: it follows its end, and motion is not reduced.
function useMayGlideValue(follows: boolean): SharedValue<boolean> {
  const reduced = useReducedMotionNow();
  const may = useSharedValue(false);
  useEffect(() => may.set(follows && !reduced), [follows, may, reduced]);

  return may;
}

interface Glide {
  offset: SharedValue<number>;
  attachScrollView: AttachScrollView;
  row: RowGlide;
}

/*
 * The list's follow reaches the screen as a jump of its scroll position. The UI thread sees that jump as it
 * happens, reads how much the row being written grew, and draws the frame lower by the lesser of the two in the same
 * frame. Started from JavaScript instead, the glide could land a frame after the jump, and the text flickered.
 */
function useGlide(follows: boolean): Glide {
  const scrollView = useAnimatedRef<ScrollViewInstance>();
  const row = useAnimatedRef<ViewInstance>();
  const scroll = useScrollOffset(scrollView);
  const offset = useSharedValue(0);
  const height = useSharedValue(0);
  const may = useMayGlideValue(follows);

  useAnimatedReaction(
    () => scroll.get(),
    (now, before) => {
      if (before === null || now <= before || !may.get()) return;

      const grown = growthOf(row, height);

      if (grown > 0) glide(offset, Math.min(grown, now - before));
    },
    [height, may, offset, row, scroll],
  );

  const onRowChange = useCallback(() => height.set(0), [height]);

  const attachScrollView = useCallback(
    (view: ScrollViewInstance | null) => void scrollView(view ?? undefined),
    [scrollView],
  );

  return {
    offset,
    attachScrollView,
    row: useMemo(() => ({ row, onRowChange }), [onRowChange, row]),
  };
}

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. It is one transform on the UI thread. It writes no scroll
 * position and changes no layout, and the list never hears of it.
 */
export function FeedGlideFrame({
  follows,
  children,
}: FeedGlideFrameProps): React.JSX.Element {
  const { offset, attachScrollView, row } = useGlide(follows);

  const style = useAnimatedStyle(
    () => ({ transform: [{ translateY: offset.get() }] }),
    [offset],
  );

  return (
    <FeedGlideContext value={row}>
      <Animated.View className="min-h-0 flex-1" style={style}>
        {children(attachScrollView)}
      </Animated.View>
    </FeedGlideContext>
  );
}
