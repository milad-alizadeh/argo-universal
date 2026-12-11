import { cssTransition, easingCurve } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import {
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { View, type ViewInstance } from 'react-native';
import {
  FeedGlideContext,
  type FeedGlideFrameProps,
  glideMilliseconds,
  maxGlide,
} from './feed-glide';

const timing = {
  ...cssTransition(glideMilliseconds, easingCurve.glow),
  // A growth during a glide adds to it.
  composite: 'add',
} as const;

const glideFrames = (grown: number): Keyframe[] => [
  { transform: `translateY(${Math.min(maxGlide, grown)}px)` },
  { transform: 'translateY(0)' },
];

// Whether a growth may glide now: the Feed follows its end, and motion is not reduced.
function useMayGlide(follows: boolean): RefObject<boolean> {
  const reduced = useReducedMotionNow();
  const may = useRef(false);
  useLayoutEffect(() => {
    may.current = follows && !reduced;
  }, [follows, reduced]);

  return may;
}

function glideDistance(
  list: FeedGlideFrameProps['list'],
  grown: number,
): number {
  const state = list.current?.getState();

  if (!state || state.scrollLength <= 0) return 0;

  /*
   * The row hears of its growth from a ResizeObserver the list's own observers were made before, so the list has
   * already measured it. Only the part below the viewport makes the list scroll, which matters on the first overflow.
   */
  return Math.min(grown, Math.max(0, state.contentLength - state.scrollLength));
}

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. The browser plays it as one transform: no render, no
 * scroll position written and no layout, and the list never hears of it. The row hears of its growth before the
 * screen draws, so the glide starts in the frame the list's follow lands in.
 */
export function FeedGlideFrame({
  list,
  follows,
  children,
}: FeedGlideFrameProps): React.JSX.Element {
  const frame = useRef<ViewInstance>(null);
  const may = useMayGlide(follows);

  const onGrowth = useCallback(
    (grown: number) => {
      const element = frame.current;

      if (!may.current || !(element instanceof HTMLElement)) return;

      const distance = glideDistance(list, grown);

      if (distance > 0) element.animate(glideFrames(distance), timing);
    },
    [list, may],
  );

  // On a wide window `feed-scrollbar` keeps the web scrollbar drawn while the Feed can scroll, rather than only while it moves.
  return (
    <FeedGlideContext value={useMemo(() => ({ onGrowth }), [onGrowth])}>
      <View ref={frame} className="feed-scrollbar min-h-0 flex-1">
        {children}
      </View>
    </FeedGlideContext>
  );
}
