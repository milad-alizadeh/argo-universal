import { useLayoutEffect, type JSX, type ReactNode } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

interface ComposerAndroidCallSlotProps {
  composing: boolean;
  width: number;
  duration: number;
  children: ReactNode;
}

export function ComposerAndroidCallSlot({
  composing,
  width,
  duration,
  children,
}: ComposerAndroidCallSlotProps): JSX.Element {
  const space = useSharedValue(composing ? 0 : width);

  useLayoutEffect(() => {
    space.set(composing ? withTiming(0, { duration }) : width);
  }, [space, composing, width, duration]);

  const style = useAnimatedStyle(() => ({ width: space.get() }));

  return (
    <Animated.View
      pointerEvents={composing ? 'none' : 'box-none'}
      className="shrink-0 items-end overflow-hidden"
      style={style}
    >
      {!composing && children}
    </Animated.View>
  );
}
