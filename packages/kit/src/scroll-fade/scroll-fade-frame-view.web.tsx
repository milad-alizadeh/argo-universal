import type * as React from 'react';
import { View } from 'react-native';
import { OfferColumn } from '#kit/content-column/content-column';
import { cn } from '#kit/utils';
import type { ScrollFadeFrameProps } from './scroll-fade-frame-view';
import {
  type ScrollFadeEdge,
  type ScrollFadeEdgeName,
  edgeInset,
  edgeMode,
} from './scroll-fade-options';
import { useTrackScrollFade } from './track-scroll-fade.web';

type FadeLengths = React.CSSProperties &
  Partial<
    Record<
      `--scroll-fade-${ScrollFadeEdgeName}-${'depth' | 'rest' | 'inset'}`,
      string
    >
  >;

const px = (length: number): string => `${length}px`;

const shownDepth = (mode: ScrollFadeEdge, depth: number): number =>
  mode === 'never' ? 0 : depth;

const restingDepth = (mode: ScrollFadeEdge, depth: number): number =>
  mode === 'always' ? depth : 0;

// One edge's lengths: its depth while content lies past it, its depth with none, and its inset.
interface EdgeLengths {
  depth: string;
  rest: string;
  inset: string;
}

type FadeOptions = Omit<ScrollFadeFrameProps, 'tracking' | 'children'>;

function edgeLengths(
  edge: ScrollFadeEdgeName,
  { edges, depth, inset }: FadeOptions,
): EdgeLengths {
  const mode = edgeMode(edge, edges);
  const fadeDepth = shownDepth(mode, depth[edge]);

  return {
    depth: px(fadeDepth),
    rest: px(restingDepth(mode, fadeDepth)),
    inset: px(edgeInset(edge, inset)),
  };
}

// One edge's lengths under the names the CSS reads.
function edgeVariables(
  edge: ScrollFadeEdgeName,
  options: FadeOptions,
): FadeLengths {
  const lengths = edgeLengths(edge, options);

  return {
    [`--scroll-fade-${edge}-depth`]: lengths.depth,
    [`--scroll-fade-${edge}-rest`]: lengths.rest,
    [`--scroll-fade-${edge}-inset`]: lengths.inset,
  };
}

// The lengths the `scroll-fade` class in react-native-web.css reads, for its top and bottom edges.
function fadeLengths(options: FadeOptions): FadeLengths {
  return {
    ...edgeVariables('top', options),
    ...edgeVariables('bottom', options),
  };
}

function FadeLayer({
  children,
  ...options
}: FadeOptions & { children: React.ReactNode }): React.JSX.Element {
  const attach = useTrackScrollFade(options);

  const className = cn(
    'scroll-fade',
    options.horizontal && 'scroll-fade-horizontal',
    options.gradual?.bottom && 'scroll-fade-gradual',
  );

  return (
    <div ref={attach} className={className} style={fadeLengths(options)}>
      <OfferColumn>{children}</OfferColumn>
    </div>
  );
}

// Around a scroll view: CSS fades its content itself at each edge as it scrolls, over whatever lies behind, with pixel distances that stay stable as content grows.
export function ScrollFadeFrame({
  className,
  style,
  children,
  ...options
}: ScrollFadeFrameProps): React.JSX.Element {
  if (options.horizontal && !options.horizontalFade)
    return (
      <View className={cn('relative', className)} style={style}>
        <OfferColumn>{children}</OfferColumn>
      </View>
    );

  return (
    <View className={cn('relative', className)} style={style}>
      <FadeLayer {...options}>{children}</FadeLayer>
    </View>
  );
}
