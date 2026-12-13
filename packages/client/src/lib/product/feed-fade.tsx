import { hasLiquidGlass } from '@repo/kit/native-header';
import { useWide } from '@repo/kit/use-wide/use-wide';
import { useContext } from 'react';
import { Platform } from 'react-native';
import { ComposerFeedFade, useComposerFade } from './composer-cover';
import {
  type ScrollFadeEdge,
  type ScrollFadeOptions,
} from './scroll-fade/scroll-fade-options';
import { sessionSurface } from './session-column';

// How far the Feed fades out under the header: Paper's mask over the Feed column.
const headerFadeDepth = 56;

// iOS 26's glass header shades the Feed scrolled under it; every other header is solid, so the Feed fades out below it.
const topFade = (wide: boolean): ScrollFadeEdge =>
  wide || !hasLiquidGlass ? 'scrolled' : 'never';

// On the web the Feed slides behind the glass Composer and hides there; only a Conversation's Session fades it out.
const bottomFade = (sessionFade: boolean): ScrollFadeEdge =>
  Platform.OS === 'web' && !sessionFade ? 'never' : 'always';

// The Feed's first row starts this far below the header on a phone (feed-scroll.tsx's FeedStart, `pt-4`).
const firstRowGap = 16;

// How far below the header a Prompt rests: clear of the header's fade where there is one, else at the first row's gap.
export function useFeedTopGap(): number {
  return useWide() ? headerFadeDepth : firstRowGap;
}

// Glass uses its card's blur. Other Composers use a surface-coloured fade.
export function useFeedFade(atEnd: boolean): ScrollFadeOptions {
  const wide = useWide();
  const { inset, depth, gradual } = useComposerFade(atEnd);
  const sessionFade = useContext(ComposerFeedFade);

  return {
    edges: {
      top: topFade(wide),
      bottom: bottomFade(sessionFade !== undefined),
    },
    depth: { top: wide ? headerFadeDepth : undefined, bottom: depth },
    inset: { bottom: inset },
    gradual: gradual ? { bottom: true } : undefined,
    surfaceClassName: sessionSurface,
  };
}
