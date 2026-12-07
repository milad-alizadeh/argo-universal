import { useAnimatedStyle, useDerivedValue } from '@repo/kit/animated-hooks';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import {
  I18nManager,
  type LayoutChangeEvent,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { FeedRowVisible } from './feed-row-visibility';
import {
  type Band,
  type BandSlice as Slice,
  shimmerBand,
} from './shimmer-band';

const sweepMilliseconds = 1600;

/*
 * How much of its colour a line keeps at rest; the band carries it the rest of the way, as the browser's
 * `--shimmer-rest` does. The web chevron sums the two.
 */
export const shimmerOpacity = {
  plain: { resting: 0.45, highlight: 0.55 },
  emphasized: { resting: 0.7, highlight: 0.3 },
};

function useShimmerPaused(): boolean {
  const reduced = useReducedMotion();
  const visible = useContext(FeedRowVisible);

  return reduced || !visible;
}

// Runs on the UI thread, whose frames stop while the App is in the background.
export function useSweep(paused: boolean): SharedValue<number> {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(0);

    if (!paused) {
      progress.set(
        withRepeat(
          withTiming(1, { duration: sweepMilliseconds, easing: Easing.linear }),
          -1,
        ),
      );
    }

    return (): void => cancelAnimation(progress);
  }, [paused, progress]);

  return progress;
}

type SweepTransforms = {
  band: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
  content: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
};

function useSweepTransforms(
  width: number,
  bandWidth: number,
  progress: SharedValue<number>,
): SweepTransforms {
  const direction = I18nManager.isRTL ? -1 : 1;

  const offset = useDerivedValue(
    () => direction * (progress.get() * (width + bandWidth) - bandWidth),
  );

  const band = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));

  const content = useAnimatedStyle(() => ({
    transform: [{ translateX: -offset.get() }],
  }));

  return { band, content };
}

interface BandSliceProps {
  slice: Slice;
  sliceWidth: number;
  width: number;
  className?: string;
  content: SweepTransforms['content'];
  children: ReactNode;
}

// One slice of the band: a copy of the line, clipped to the slice and shown at its opacity.
function BandSlice({
  slice,
  sliceWidth,
  width,
  className,
  content,
  children,
}: BandSliceProps): React.JSX.Element {
  return (
    <View
      className="absolute inset-y-0 overflow-hidden"
      style={{ start: slice.start, width: sliceWidth, opacity: slice.opacity }}
    >
      <Animated.View
        className={className}
        style={[{ start: -slice.start, width }, content]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

interface ShimmerSweepProps {
  children: ReactNode;
  className?: string;
  emphasized: boolean;
}

export function ShimmerSweep({
  children,
  className,
  emphasized,
}: ShimmerSweepProps): React.JSX.Element {
  const paused = useShimmerPaused();
  const progress = useSweep(paused);
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const gradient: Band = shimmerBand(fontScale);
  const { band, content } = useSweepTransforms(width, gradient.width, progress);
  const resting = shimmerOpacity[emphasized ? 'emphasized' : 'plain'].resting;
  const sweeping = !paused && width > 0;

  const measure = (event: LayoutChangeEvent): void => {
    setWidth(event.nativeEvent.layout.width);
  };

  return (
    <View className="min-w-0 shrink overflow-hidden" onLayout={measure}>
      <View className={className} style={{ opacity: sweeping ? resting : 1 }}>
        {children}
      </View>
      {sweeping && (
        // The band moves and every slice offsets its copy the other way, so the glyphs hold still under it.
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          className="absolute inset-y-0 start-0"
          style={[{ width: gradient.width }, band]}
        >
          {gradient.slices.map((slice) => (
            <BandSlice
              key={slice.start}
              slice={slice}
              sliceWidth={gradient.sliceWidth}
              width={width}
              className={className}
              content={content}
            >
              {children}
            </BandSlice>
          ))}
        </Animated.View>
      )}
    </View>
  );
}
