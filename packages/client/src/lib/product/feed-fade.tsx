import { hasLiquidGlass } from '@repo/kit/native-header';
import { useWide } from '@repo/kit/use-wide/use-wide';
import { useContext } from 'react';
import { ComposerFeedBlur, useComposerFade } from './composer-cover';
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

// Glass uses its card's blur. Other Composers use a surface-coloured fade.
export function useFeedFade(atEnd: boolean): ScrollFadeOptions {
  const wide = useWide();
  const { inset, depth } = useComposerFade(atEnd);
  const systemBottomFade = useContext(ComposerFeedBlur) !== null;

  return {
    edges: {
      top: topFade(wide),
      bottom: systemBottomFade ? 'never' : 'always',
    },
    depth: { top: wide ? headerFadeDepth : undefined, bottom: depth },
    inset: { bottom: inset },
    surfaceClassName: sessionSurface,
  };
}
