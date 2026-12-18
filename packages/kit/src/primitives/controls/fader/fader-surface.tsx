import { useState, type ReactElement } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, {
  type CSSStyle,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';
import { easingCurve } from '#kit/motion';
import { cn } from '#kit/utils';
import { useSkeletonLoading } from '#primitives/status/skeleton';
import { Adjustable } from './fader-adjustable';
import { isRightToLeft } from './fader-direction';
import { Gradient } from './fader-gradient';
import { fractionOf } from './fader-math';
import type { FaderProps } from './fader-props';
import type { FaderValue } from './fader-value';

type Orientation = NonNullable<FaderProps['orientation']>;

// The unfilled part is the fill's first colour at this opacity.
const unfilledOpacity = 0.18;

const tint = (fill: readonly string[]): ViewStyle => ({
  backgroundColor: fill[0],
  opacity: unfilledOpacity,
});

const fillMilliseconds = 220;

const { x1, y1, x2, y2 } = easingCurve.easeOutCubic;

const fillEasing = cubicBezier(x1, y1, x2, y2);

type FillScale = Pick<ViewStyle, 'transform' | 'transformOrigin'>;

function fillScaleOf(orientation: Orientation, share: number): FillScale {
  if (orientation === 'vertical')
    return { transform: [{ scaleY: share }], transformOrigin: 'bottom' };

  return {
    transform: [{ scaleX: share }],
    transformOrigin: isRightToLeft() ? 'right' : 'left',
  };
}

/*
 * The fill covers the whole track and is scaled down to its share, so a change never lays the Fader out. The gradient
 * is stretched over the fill's box either way, so scaling it draws what sizing it did.
 */
function fillStyleOf(
  orientation: Orientation,
  share: number,
  animates: boolean,
): CSSStyle<ViewStyle> {
  return {
    ...fillScaleOf(orientation, share),
    transitionProperty: 'transform',
    transitionDuration: animates ? fillMilliseconds : 0,
    transitionTimingFunction: fillEasing,
  };
}

// Without colours the unfilled part is the muted surface.
function Unfilled(props: Pick<FaderProps, 'fill'>): ReactElement {
  return (
    <View
      className={cn('absolute inset-0', !props.fill && 'bg-muted')}
      style={props.fill && tint(props.fill)}
    />
  );
}

interface FillProps extends Pick<FaderProps, 'fill'> {
  orientation: Orientation;
  share: number;
  hasPendingValue: boolean;
}

// Without colours the fill is the accent tone.
function Fill({
  fill,
  orientation,
  share,
  hasPendingValue,
}: FillProps): ReactElement {
  const reducedMotion = useReducedMotion();
  const [previousFill, setPreviousFill] = useState(fill);

  // Retain the gradient while it drains when a light switches off.
  if (share > 0 && previousFill !== fill) setPreviousFill(fill);

  const colours = share === 0 ? previousFill : fill;
  const animates = !hasPendingValue && !reducedMotion;

  return (
    <Animated.View
      testID="fader-fill"
      pointerEvents="none"
      className={cn('absolute inset-0', !colours && 'bg-accent')}
      style={fillStyleOf(orientation, share, animates)}
    >
      {colours ? <Gradient fill={colours} orientation={orientation} /> : null}
    </Animated.View>
  );
}

export type SurfaceProps = FaderProps & {
  orientation: Orientation;
  control: FaderValue;
};

// The unfilled part, the fill and the adjustable element, behind the content.
export function Surface(props: SurfaceProps): ReactElement {
  const loading = useSkeletonLoading();

  if (loading) return <Unfilled />;

  const share = fractionOf(props.control.value, props);

  return (
    <View className="absolute inset-0">
      <Unfilled fill={props.fill} />
      <Fill
        fill={props.fill}
        orientation={props.orientation}
        share={share}
        hasPendingValue={props.control.hasPendingValue}
      />
      <Adjustable {...props} />
    </View>
  );
}
