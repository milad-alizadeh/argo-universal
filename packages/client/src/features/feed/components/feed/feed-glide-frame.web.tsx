import { cssTransition, easingCurve } from '@repo/kit/motion';
import type * as React from 'react';
import { useCallback, useMemo, useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import {
  FeedGlideContext,
  type FeedGlideFrameProps,
  glideMilliseconds,
  hasScrolled,
  maxGlide,
  useMayGlide,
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

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. The browser plays it as one transform: no render, no
 * scroll position written and no layout, and the list never hears of it. The row reads its growth before the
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

      if (may.current && hasScrolled(list) && element instanceof HTMLElement)
        element.animate(glideFrames(grown), timing);
    },
    [list, may],
  );

  // On a wide window `feed-scrollbar` keeps the web scrollbar drawn while the Feed can scroll, rather than only while it moves.
  return (
    <FeedGlideContext value={useMemo(() => ({ onGrowth }), [onGrowth])}>
      <View ref={frame} className="feed-scrollbar min-h-0 flex-1">
        {children(undefined)}
      </View>
    </FeedGlideContext>
  );
}
