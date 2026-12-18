import type * as React from 'react';
import type { ViewStyle } from 'react-native';
import Animated, {
  type CSSStyle,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';
import { cn } from '#kit/utils';

const dimmedOpacity = 0.45;

const blinkMilliseconds = 650;

type BlinkingStyle = CSSStyle<ViewStyle>;

// Dims and brightens again, forever, on the ease-in-out quad a timing animation takes by default.
const blink: BlinkingStyle = {
  animationName: { from: { opacity: 1 }, to: { opacity: dimmedOpacity } },
  animationDuration: blinkMilliseconds,
  animationTimingFunction: cubicBezier(0.45, 0, 0.55, 1),
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
};

export interface BlinkingDotProps {
  // A background class such as `bg-warning`.
  colorClassName: string;
  blinking?: boolean;
  className?: string;
  testID?: string;
  accessibilityLabel?: string;
}

// A status dot that blinks while something is live or waits on you; Paper draws it flat, with no glow.
export function BlinkingDot({
  colorClassName,
  blinking = true,
  className,
  testID,
  accessibilityLabel,
}: BlinkingDotProps): React.JSX.Element {
  const style = useBlinkingStyle(blinking);

  return (
    <AnimatedDotView
      props={{ colorClassName, testID, accessibilityLabel, style, className }}
    />
  );
}

function AnimatedDotView({
  props,
}: {
  props: BlinkingDotProps & {
    style: BlinkingStyle;
  };
}): React.JSX.Element {
  return <Animated.View {...animatedDotProps(props)} />;
}

function animatedDotProps(
  props: BlinkingDotProps & { style: BlinkingStyle },
): React.ComponentProps<typeof Animated.View> {
  return {
    testID: props.testID,
    accessible: !!props.accessibilityLabel,
    accessibilityRole: props.accessibilityLabel ? 'image' : undefined,
    accessibilityLabel: props.accessibilityLabel,
    style: props.style,
    className: cn('rounded-full', props.colorClassName, props.className),
  };
}

// A blink that holds still under reduced motion, where it would end where it began.
export function useBlinkingStyle(blinking: boolean): BlinkingStyle {
  const reducedMotion = useReducedMotion();

  return blinking && !reducedMotion ? blink : {};
}
