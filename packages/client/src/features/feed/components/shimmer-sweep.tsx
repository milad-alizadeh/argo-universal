import { useAnimatedStyle, useDerivedValue } from '@repo/kit/animated-hooks';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import {
  I18nManager,
  type LayoutChangeEvent,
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

const sweepMilliseconds = 1600;

const bandWidth = 36;

export const shimmerOpacity = {
  plain: { resting: 0.45, highlight: 0.55 },
  emphasized: { resting: 0.7, highlight: 0.3 },
};

function useShimmerPaused(): boolean {
  const reduced = useReducedMotion();
  const visible = useContext(FeedRowVisible);

  return reduced || !visible;
}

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
  const { band, content } = useSweepTransforms(width, progress);
  const opacity = shimmerOpacity[emphasized ? 'emphasized' : 'plain'];
  const sweeping = !paused && width > 0;

  const measure = (event: LayoutChangeEvent): void => {
    setWidth(event.nativeEvent.layout.width);
  };

  return (
    <View className="min-w-0 shrink overflow-hidden" onLayout={measure}>
      <View
        className={className}
        style={{ opacity: sweeping ? opacity.resting : 1 }}
      >
        {children}
      </View>
      {sweeping && (
        // Move the clip and offset its contents in the opposite direction to keep the glyphs fixed.
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          className="absolute inset-y-0 start-0 overflow-hidden"
          style={[{ width: bandWidth, opacity: opacity.highlight }, band]}
        >
          <Animated.View className={className} style={[{ width }, content]}>
            {children}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}
