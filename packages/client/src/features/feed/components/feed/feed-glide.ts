import type { LegendListRef } from '@legendapp/list/react-native';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';

// Well under a fifth of a second, on the VoiceGlow's curve (`easingCurve.glow`): most of the move is over in the first third.
export const glideMilliseconds = 160;

// The most the Feed glides, about a line and a half. Text that arrives taller than this moves the rest at once.
export const maxGlide = 32;

// Told how far the row being written grew, in the commit that grew it.
export type OnGrowth = (grown: number) => void;

export const FeedGrowth = createContext<OnGrowth | undefined>(undefined);

export interface FeedGlideFrameProps {
  list: RefObject<LegendListRef | null>;
  // Whether the Feed is following its end, the only place it glides.
  follows: boolean;
  children: ReactNode;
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
