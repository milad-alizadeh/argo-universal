import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { useCollapsibleHovered } from '@repo/kit/primitives/layout/collapsible';
import type { ReactNode } from 'react';
import type * as React from 'react';
import { Platform, Text } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ShimmerSweep, shimmerOpacity, useSweep } from './shimmer-sweep';
import { ShimmerText } from './shimmer-text';

interface TitleProps {
  text: string;
  badge?: ReactNode;
  chevron: ReactNode;
}

const labelClass = 'min-w-0 shrink type-body text-foreground';

function WebShimmerDisclosureTitle({
  text,
  badge,
  chevron,
}: TitleProps): React.JSX.Element {
  const hovered = useCollapsibleHovered();
  const paused = useReducedMotion();
  const progress = useSweep(paused);
  const opacity = shimmerOpacity[hovered ? 'emphasized' : 'plain'];
  const length = text.length;

  const style = useAnimatedStyle(() => {
    const bandHalfWidth = 8;

    const position =
      progress.get() * (length + 2 + bandHalfWidth * 2) - bandHalfWidth;

    const share = Math.max(
      0,
      1 - Math.abs(length + 1 - position) / bandHalfWidth,
    );

    return { opacity: opacity.resting + opacity.highlight * share };
  }, [progress, length, opacity]);

  return (
    <>
      <ShimmerText text={text} emphasized={hovered} className={labelClass} />
      {badge}
      <Animated.View style={paused ? undefined : style}>
        {chevron}
      </Animated.View>
    </>
  );
}

function NativeShimmerDisclosureTitle({
  text,
  badge,
  chevron,
}: TitleProps): React.JSX.Element {
  const hovered = useCollapsibleHovered();

  return (
    <>
      <ShimmerSweep
        emphasized={hovered}
        className="flex-row items-center gap-1"
      >
        <Text numberOfLines={1} selectable={false} className={labelClass}>
          {text}
        </Text>
        {badge ? null : chevron}
      </ShimmerSweep>
      {badge}
      {badge ? chevron : null}
    </>
  );
}

export const ShimmerDisclosureTitle =
  Platform.OS === 'web'
    ? WebShimmerDisclosureTitle
    : NativeShimmerDisclosureTitle;
