import type { LegendListRef } from '@legendapp/list/react-native';
import { motionDuration } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import {
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';

// As long as streamed text takes to fade in, on the same curve (`easingCurve.glow`), so the Feed and its text move as one.
export const glideMilliseconds = motionDuration.glow;

// The most the Feed glides, two lines of text. Text that arrives taller than this moves the rest at once.
export const maxGlide = 48;

// What the row being written gives the Feed's frame, so the frame can tell that the row grew.
export interface RowGlide {
  // The web: told how far the row grew, in the commit that grew it.
  onGrowth?: (grown: number) => void;
  // iOS and Android: the ref the row takes, so the UI thread reads its height, and a call as a row starts and stops being written.
  row?: Ref<ViewInstance>;
  onWriting?: (writing: boolean) => void;
}

export type AttachScrollView = (view: ScrollViewInstance | null) => void;

export const FeedGlideContext = createContext<RowGlide>({});

export interface FeedGlideFrameProps {
  list: RefObject<LegendListRef | null>;
  // Whether the Feed is following its end, the only place it glides.
  follows: boolean;
  // Draws the list, and hands its scroll view to the frame where the frame reads the scroll position.
  children: (attachScrollView: AttachScrollView | undefined) => ReactNode;
}

// Whether a growth may glide now: the Feed follows its end, and motion is not reduced.
export function useMayGlide(follows: boolean): RefObject<boolean> {
  const reduced = useReducedMotionNow();
  const may = useRef(false);
  useLayoutEffect(() => {
    may.current = follows && !reduced;
  }, [follows, reduced]);

  return may;
}

// A Feed shorter than its view grows downwards and moves nothing, so there is no jump to smooth.
export const hasScrolled = (list: RefObject<LegendListRef | null>): boolean =>
  (list.current?.getState().scroll ?? 0) > 0;
