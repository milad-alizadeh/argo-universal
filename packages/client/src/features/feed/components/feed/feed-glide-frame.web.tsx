import { cssTransition, easingCurve } from '@repo/kit/motion';
import type * as React from 'react';
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { View, type ViewInstance } from 'react-native';
import {
  FeedGlideContext,
  type FeedGlideFrameProps,
  glideMilliseconds,
  maxGlide,
  useMayGlide,
} from './feed-glide';

const timing = {
  ...cssTransition(glideMilliseconds, easingCurve.glow),
  // A growth during a glide adds to it.
  composite: 'add',
} as const;

const glideFrames = (moved: number): Keyframe[] => [
  { transform: `translateY(${Math.min(maxGlide, moved)}px)` },
  { transform: 'translateY(0)' },
];

// The list follows a growth within a frame or two. A growth older than this was not followed, as in a Feed too short to scroll.
const followMilliseconds = 150;

interface Growth {
  grown: number;
  at: number;
}

const noGrowth: Growth = { grown: 0, at: 0 };

// How far the row being written grew since the list last followed it, kept until the list's scroll shows the follow.
function useGrowth(): [RefObject<Growth>, (grown: number) => void] {
  const growth = useRef(noGrowth);

  const onGrowth = useCallback((grown: number) => {
    const at = performance.now();
    const { current } = growth;
    const waiting = at - current.at < followMilliseconds ? current.grown : 0;
    growth.current = { grown: waiting + grown, at };
  }, []);

  return [growth, onGrowth];
}

// The growth the list has just followed, taken once.
function takeGrowth(growth: RefObject<Growth>): number {
  const { grown, at } = growth.current;
  growth.current = noGrowth;

  return performance.now() - at < followMilliseconds ? grown : 0;
}

/*
 * Starts a glide from the list's own scroll event. The browser sends that event in the frame that first draws the
 * new scroll position, before it draws, so the jump and the glide's start are one frame. Started from the row's
 * growth instead, the glide could draw a frame before the list followed, and the text moved down, then up.
 */
function useGlideOnFollow(
  { list, follows }: Pick<FeedGlideFrameProps, 'list' | 'follows'>,
  frame: RefObject<ViewInstance | null>,
  growth: RefObject<Growth>,
): void {
  const may = useMayGlide(follows);
  useEffect(() => {
    const scroller: unknown = list.current?.getScrollableNode();

    if (!(scroller instanceof HTMLElement)) return;

    let last = scroller.scrollTop;

    const onScroll = (): void => {
      const moved = scroller.scrollTop - last;
      last = scroller.scrollTop;
      const element = frame.current;

      if (moved <= 0 || !may.current || !(element instanceof HTMLElement))
        return;

      const glided = Math.min(takeGrowth(growth), moved);

      if (glided > 0) element.animate(glideFrames(glided), timing);
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });

    return (): void => scroller.removeEventListener('scroll', onScroll);
  }, [frame, growth, list, may]);
}

/*
 * The frame around the Feed's list, which glides while the Feed follows text being written (ADR-0069). The list
 * follows its end at once, as ever: when the row being written grows, the frame is drawn lower by the growth and
 * eases back, so the text above moves up a line smoothly. The browser plays it as one transform: no render, no
 * scroll position written and no layout, and the list never hears of it.
 */
export function FeedGlideFrame({
  list,
  follows,
  children,
}: FeedGlideFrameProps): React.JSX.Element {
  const frame = useRef<ViewInstance>(null);
  const [growth, onGrowth] = useGrowth();
  useGlideOnFollow({ list, follows }, frame, growth);

  // On a wide window `feed-scrollbar` keeps the web scrollbar drawn while the Feed can scroll, rather than only while it moves.
  return (
    <FeedGlideContext value={useMemo(() => ({ onGrowth }), [onGrowth])}>
      <View ref={frame} className="feed-scrollbar min-h-0 flex-1">
        {children(undefined)}
      </View>
    </FeedGlideContext>
  );
}
