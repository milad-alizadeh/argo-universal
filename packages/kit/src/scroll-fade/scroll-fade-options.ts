import type { ScrollViewInstance } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

// Start and end of the scroll axis. On a sideways scroller top maps to left and bottom to right.
export type ScrollFadeEdgeName = 'top' | 'bottom';

// The edge content has scrolled past once it leaves its start; the frame reads it on the UI thread.
export function isStartEdge(edge: ScrollFadeEdgeName): boolean {
  'worklet';

  return edge === 'top';
}

// How an edge fades: as content scrolls past it, whatever the scroll position, or not at all.
export type ScrollFadeEdge = 'scrolled' | 'always' | 'never';

export type PerEdge<T> = Partial<Record<ScrollFadeEdgeName, T>>;

export interface ScrollFadeOptions {
  // Sideways scrollers opt in so code and horizontal lists keep their unmasked edges.
  horizontalFade?: boolean;
  // Each edge fades as content scrolls past it unless said otherwise.
  edges?: PerEdge<ScrollFadeEdge>;
  // How deep each edge fades, where the default would not suit.
  depth?: PerEdge<number>;
  // Fade steadily instead of hiding most of the content in the first half.
  gradual?: PerEdge<boolean>;
  // How far something laid over the scroll view covers each edge: the fade ends where it begins, and the content under it is hidden.
  inset?: PerEdge<number>;
  // The surface colour a native overlay fades into; the web fades the content itself and needs none.
  surfaceClassName?: string;
}

// How deep content fades at each edge unless a caller says otherwise.
const scrollFadeDepth = {
  top: 28,
  bottom: 36,
} as const;

const edgeDepth = (
  edge: ScrollFadeEdgeName,
  depth: PerEdge<number> | undefined,
): number => depth?.[edge] ?? scrollFadeDepth[edge];

// Each edge's depth: the caller's, or the default.
export const fadeDepth = (
  depth?: PerEdge<number>,
): Required<PerEdge<number>> => ({
  top: edgeDepth('top', depth),
  bottom: edgeDepth('bottom', depth),
});

// The gap a scroll view leaves below its last row unless it sets its own bottom padding.
export const scrollFadeEndGap = '--spacing-4';

// How far content scrolls past an edge before its fade is whole; react-native-web.css keeps the same length for the web.
export const scrollFadeRamp = 24;

// The layer a native edge fade draws on; anything meant to stay clear of the fade, such as Jump to latest, stacks above it.
export const scrollFadeLayer = 10;

// The scroll view's measures along its axis, which native reads on the UI thread; the web's CSS reads its own.
export interface ScrollFadeMetrics {
  offset: SharedValue<number>;
  content: SharedValue<number>;
  viewport: SharedValue<number>;
}

// What a scroll view and its ScrollFadeFrame share. The web needs none of it.
export interface ScrollFadeTracking {
  // For the scroll view's ref, or a Legend List's `refScrollView`.
  attachScrollView?: (scrollView: ScrollViewInstance | null) => void;
  onContentSizeChange?: SizeChange;
  metrics?: ScrollFadeMetrics;
}

export type SizeChange = (width: number, height: number) => void;

export const edgeMode = (
  edge: ScrollFadeEdgeName,
  edges: PerEdge<ScrollFadeEdge> | undefined,
): ScrollFadeEdge => edges?.[edge] ?? 'scrolled';

export const edgeInset = (
  edge: ScrollFadeEdgeName,
  inset: PerEdge<number> | undefined,
): number => inset?.[edge] ?? 0;
