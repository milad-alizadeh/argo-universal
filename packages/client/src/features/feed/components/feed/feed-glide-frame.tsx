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
import { scheduleOnUI } from 'react-native-worklets';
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

// The height of the row being written, or none while it has no box.
function heightOf(row: AnimatedRef<ViewInstance>): number {
  'worklet';

  return measure(row)?.height ?? 0;
}

// How much taller the row being written is than when it was last read; none the first time it is read.
function growthOf(row: AnimatedRef<ViewInstance>, height: SharedValue<number>): number {
  'worklet';
  const now = heightOf(row);
  const before = height.get();

  if (now > 0) height.set(now);

  return before > 0 && now > 0 ? now - before : 0;
}

/*
 * A row that starts being written is read as it arrived, so its arrival moves the Feed at once and only its growth
 * glides. This runs when the row's word reaches the UI thread, which may be before the row has a box (the list's
 * follow of its arrival then reads it) or after that follow: either way the row is first read at its arriving height.
 */
function noteRow(
  row: AnimatedRef<ViewInstance>,
  height: SharedValue<number>,
  writing: SharedValue<boolean>,
  isWriting: boolean,
): void {
  'worklet';
  writing.set(isWriting);
  height.set(isWriting ? heightOf(row) : 0);
}

/*
 * Whether the Feed may glide, where the UI thread reads it: it follows its end, and motion is not reduced. A Feed
 * that stops following forgets the row's height, so what the row grew by while the reader was away is never glided.
 */
function useMayGlideValue(
  follows: boolean,
  height: SharedValue<number>,
): SharedValue<boolean> {
  const reduced = useReducedMotionNow();
  const may = useSharedValue(false);
  useEffect(() => {
    const now = follows && !reduced;
    may.set(now);

    if (!now) height.set(0);
  }, [follows, height, may, reduced]);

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
 * turn, so the jump and the glide's start reach the screen as one frame. That needs Reanimated to write a transform
 * to the view at once (`IOS_` and `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`, apps/universal-app/package.json). Without
 * them the transform waits for a commit, and the text jumped up, back, then glided.
 */
function useGlide(follows: boolean): Glide {
  const scrollView = useAnimatedRef<ScrollViewInstance>();
  const row = useAnimatedRef<ViewInstance>();
  const scroll = useScrollOffset(scrollView);
  const offset = useSharedValue(0);
  const height = useSharedValue(0);
  const writing = useSharedValue(false);
  const may = useMayGlideValue(follows, height);

  useAnimatedReaction(
    () => scroll.get(),
    (now, before) => {
      if (!may.get() || !writing.get()) return;

      const grown = growthOf(row, height);

      if (before !== null && now > before && grown > 0)
        glide(offset, Math.min(grown, now - before));
    },
    [height, may, offset, row, scroll, writing],
  );

  const onWriting = useCallback(
    (isWriting: boolean) =>
      scheduleOnUI(noteRow, row, height, writing, isWriting),
    [height, row, writing],
  );

  const attachScrollView = useCallback(
    (view: ScrollViewInstance | null) => void scrollView(view ?? undefined),
    [scrollView],
  );

  return {
    offset,
    attachScrollView,
    row: useMemo(() => ({ row, onWriting }), [onWriting, row]),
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
