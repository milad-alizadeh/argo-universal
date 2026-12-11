import { useLayoutEffect, type JSX, type ReactNode } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

interface ComposerAndroidCallSlotProps {
  // A call is open here with nothing written: End and the microphone stand beside the field.
  open: boolean;
  width: number;
  duration: number;
  children: ReactNode;
}

// The call's controls open out of the field as the call starts and close back into it as typing or End takes them away.
export function ComposerAndroidCallSlot({
  open,
  width,
  duration,
  children,
}: ComposerAndroidCallSlotProps): JSX.Element {
  const space = useSharedValue(open ? width : 0);

  useLayoutEffect(() => {
    space.set(withTiming(open ? width : 0, { duration }));
  }, [space, open, width, duration]);

  const style = useAnimatedStyle(() => ({ width: space.get() }));

  return (
    <Animated.View
      pointerEvents={open ? 'box-none' : 'none'}
      className="shrink-0 items-end overflow-hidden"
      style={style}
    >
      {open && children}
    </Animated.View>
  );
}
