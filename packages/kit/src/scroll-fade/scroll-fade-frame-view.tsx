import type * as React from 'react';
import { useCallback, type ReactNode } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { OfferColumn } from '#kit/content-column/content-column';
import { useSheetHeaderClaim } from '#kit/sheet-header-claim';
import { cn } from '#kit/utils';
import {
  ScrollFadeGradient,
  type ScrollFadeGradientProps,
} from './scroll-fade-gradient';
import {
  type PerEdge,
  type ScrollFadeEdge,
  type ScrollFadeEdgeName,
  type ScrollFadeMetrics,
  type ScrollFadeOptions,
  type ScrollFadeTracking,
  edgeInset,
  edgeMode,
  isStartEdge,
  scrollFadeRamp,
} from './scroll-fade-options';

export interface ScrollFadeFrameProps extends Omit<ScrollFadeOptions, 'depth'> {
  depth: Required<PerEdge<number>>;
  // Its scroll view scrolls sideways, so nothing fades: only a vertical one does.
  horizontal?: boolean;
  // From useScrollFadeTracking, also wired to the scroll view.
  tracking: ScrollFadeTracking;
  // The virtualized list reports its scrollable extent through its content container's size.
  virtualized?: true;
  className?: string;
  style?: StyleProp<ViewStyle>;
  // The one scroll view whose content fades.
  children: ReactNode;
}

type FadeOptions = Omit<ScrollFadeFrameProps, 'tracking' | 'children'>;

// How much content lies past an edge, from the scroll view's measures.
function hiddenPast(
  edge: ScrollFadeEdgeName,
  { offset, content, viewport }: ScrollFadeMetrics,
): number {
  'worklet';

  if (isStartEdge(edge)) return offset.get();

  return viewport.get() > 0 ? content.get() - offset.get() - viewport.get() : 0;
}

// Whole once content lies a ramp's length past the edge, unless the edge always fades.
function edgeOpacity(
  edge: ScrollFadeEdgeName,
  mode: ScrollFadeEdge,
  metrics: ScrollFadeMetrics | undefined,
): number {
  'worklet';

  if (mode !== 'scrolled' || !metrics) return 1;
  const hidden = hiddenPast(edge, metrics);

  return interpolate(hidden, [0, scrollFadeRamp], [0, 1], Extrapolation.CLAMP);
}

interface EdgeFadeProps {
  edge: ScrollFadeEdgeName;
  metrics?: ScrollFadeMetrics;
  options: FadeOptions;
}

const gradientProps = (
  edge: ScrollFadeEdgeName,
  options: FadeOptions,
): ScrollFadeGradientProps => ({
  edge,
  className: options.surfaceClassName,
  height: options.depth[edge],
  inset: edgeInset(edge, options.inset),
  gradual: options.gradual?.[edge],
});

// One edge's gradient, its opacity set on the UI thread as the view scrolls.
function EdgeFade({
  edge,
  metrics,
  options,
}: EdgeFadeProps): React.JSX.Element | null {
  const mode = edgeMode(edge, options.edges);

  const style = useAnimatedStyle(() => ({
    opacity: edgeOpacity(edge, mode, metrics),
  }));

  if (mode === 'never') return null;

  return <ScrollFadeGradient {...gradientProps(edge, options)} style={style} />;
}

// The frame's length along the scroll's axis.
const measureViewport =
  (metrics: ScrollFadeMetrics | undefined) =>
  ({ nativeEvent: { layout } }: LayoutChangeEvent): void =>
    metrics?.viewport.set(layout.height);

// A vertical frame also tells a sheet page whether it starts at the page's top, so the page can scroll it under the header.
function useFrameLayout(
  metrics: ScrollFadeMetrics | undefined,
): (event: LayoutChangeEvent) => void {
  const claimHeader = useSheetHeaderClaim();

  return useCallback(
    (event) => {
      measureViewport(metrics)(event);
      claimHeader?.(event);
    },
    [metrics, claimHeader],
  );
}

const fadedEdges = ['top', 'bottom'] as const;

function EdgeFades({
  metrics,
  options,
}: Omit<EdgeFadeProps, 'edge'>): React.JSX.Element[] {
  return fadedEdges.map((edge) => (
    <EdgeFade key={edge} edge={edge} metrics={metrics} options={options} />
  ));
}

// Around a scroll view: native draws a gradient in the surface colour over each edge that fades. A horizontal one fades nothing.
export function ScrollFadeFrame(
  props: ScrollFadeFrameProps,
): React.JSX.Element {
  const { tracking, className, style, children, ...options } = props;
  const onLayout = useFrameLayout(tracking.metrics);
  const frameClassName = cn('relative', className);

  if (options.horizontal)
    return (
      <View className={frameClassName} style={style}>
        <OfferColumn>{children}</OfferColumn>
      </View>
    );

  return (
    <View className={frameClassName} style={style} onLayout={onLayout}>
      <OfferColumn>{children}</OfferColumn>
      <EdgeFades metrics={tracking.metrics} options={options} />
    </View>
  );
}
