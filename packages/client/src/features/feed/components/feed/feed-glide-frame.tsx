import {
  useAnimatedReaction,
  useAnimatedStyle,
} from '@repo/kit/animated-hooks';
import { easingCurve } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import Animated, {
  type AnimatedRef,
  Easing,
  measure,
  type SharedValue,
  useAnimatedRef,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import {
  FeedGlideContext,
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

// The row being written, as the UI thread reads it: its view, its height when last read, and whether one is written.
interface WrittenRow {
  view: AnimatedRef<ViewInstance>;
  height: SharedValue<number>;
  writing: SharedValue<boolean>;
}

// The height of the row being written, or none while it has no box.
function heightOf({ view }: WrittenRow): number {
  'worklet';

  return measure(view)?.height ?? 0;
}

// How much taller the row being written is than when it was last read; none the first time it is read.
function growthOf(row: WrittenRow): number {
  'worklet';
  const now = heightOf(row);
  const before = row.height.get();

  if (now > 0) row.height.set(now);

  return before > 0 && now > 0 ? now - before : 0;
}

/*
 * A row that starts being written is read as it arrived, so its arrival moves the Feed at once and only its growth
 * glides. This runs when the row's word reaches the UI thread, which may be before the row has a box (the list's
 * follow of its arrival then reads it) or after that follow: either way the row is first read at its arriving height.
 */
function startReading(row: WrittenRow, writing: boolean): void {
  'worklet';
  row.writing.set(writing);
  row.height.set(writing ? heightOf(row) : 0);
}

// Whether the Feed can glide, where the UI thread reads it.
function useMayGlideValue(follows: boolean): SharedValue<boolean> {
  const reduced = useReducedMotionNow();
  const may = useSharedValue(false);
  useEffect(() => may.set(follows && !reduced), [follows, may, reduced]);

  return may;
}

interface Glide {
  offset: SharedValue<number>;
  row: RowGlide;
}

/*
 * The list's follow reaches the screen as a jump of its scroll position. The UI thread sees that jump as it
 * happens, through the offset the Feed's edge fade already follows, reads how much the row being written grew, and
 * draws the frame lower by the lesser of the two in the same turn, so the jump and the glide's start reach the
 * screen as one frame. That needs Reanimated to write a transform to the view at once (`IOS_` and
 * `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`, apps/universal-app/package.json). Without them the transform waits for a
 * commit, and the text jumped up, back, then glided.
 */
function useGlide({
  follows,
  scroll,
}: Pick<FeedGlideFrameProps, 'follows' | 'scroll'>): Glide {
  const view = useAnimatedRef<ViewInstance>();
  const height = useSharedValue(0);
  const writing = useSharedValue(false);
  const offset = useSharedValue(0);
  const may = useMayGlideValue(follows);

  useAnimatedReaction(
    () => (may.get() ? (scroll?.get() ?? 0) : null),
    (now, before) => {
      if (now === null) {
        height.set(0);

        return;
      }

      if (!writing.get()) return;

      // Read the height as soon as the reader returns. The next scroll can then glide the growth that caused it.
      const grown = growthOf({ view, height, writing });

      if (before !== null && now > before && grown > 0)
        glide(offset, Math.min(grown, now - before));
    },
    [height, may, offset, view, scroll, writing],
  );

  // The answer and a transcript can both be written. The first to stop must not clear the other.
  const writers = useRef(0);

  const onWriting = useCallback(
    (isWriting: boolean) => {
      writers.current = Math.max(0, writers.current + (isWriting ? 1 : -1));
      scheduleOnUI(
        startReading,
        { view, height, writing },
        writers.current > 0,
      );
    },
    [height, view, writing],
  );

  return {
    offset,
    row: useMemo(() => ({ row: view, onWriting }), [onWriting, view]),
  };
}

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. It is one transform on the UI thread. It writes no scroll
 * position and changes no layout, and the list never hears of it.
 */
export function FeedGlideFrame({
  children,
  ...props
}: FeedGlideFrameProps): React.JSX.Element {
  const { offset, row } = useGlide(props);

  const style = useAnimatedStyle(
    () => ({ transform: [{ translateY: offset.get() }] }),
    [offset],
  );

  return (
    <FeedGlideContext value={row}>
      <Animated.View className="min-h-0 flex-1" style={style}>
        {children}
      </Animated.View>
    </FeedGlideContext>
  );
}
