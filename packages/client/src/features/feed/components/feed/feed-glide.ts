import type { LegendListRef } from '@legendapp/list/react-native';
import { type ReactNode, type Ref, type RefObject, createContext } from 'react';
import type { ViewInstance } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

// As long as streamed text takes to fade in (kit `fadeMilliseconds`), on the same curve (`easingCurve.glow`), so the Feed and its text move as one.
export const glideMilliseconds = 325;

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

export const FeedGlideContext = createContext<RowGlide>({});

export interface FeedGlideFrameProps {
  list: RefObject<LegendListRef | null>;
  // Whether the Feed is following its end, the only place it glides.
  follows: boolean;
  // The list's scroll position where the UI thread reads it, on iOS and Android.
  scroll: SharedValue<number> | undefined;
  children: ReactNode;
}
