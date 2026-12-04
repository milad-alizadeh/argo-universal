import { type ReactElement, type ReactNode, useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useAnimatedStyle } from '../../../animated-hooks';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';

// One breath in or out, as SF Symbols' breathe effect paces it.
const breathMilliseconds = 900;

const faintest = 0.45;

const smallest = 0.9;

const breath = {
  duration: breathMilliseconds,
  easing: Easing.inOut(Easing.sin),
  reduceMotion: ReduceMotion.Never,
};

/*
 * A control breathes while what it acts on is still starting, as SF Symbols' breathe effect does on iOS, so a
 * press is never answered by a ring or a turning line. Under reduced motion it only fades.
 */
export function PendingBreath({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}): ReactElement {
  const reducedMotion = useReducedMotionNow();
  const phase = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(phase);
      phase.set(withTiming(0, breath));

      return;
    }

    phase.set(withRepeat(withTiming(1, breath), -1, true));

    return (): void => cancelAnimation(phase);
  }, [active, phase]);

  const style = useAnimatedStyle(() => {
    const value = phase.get();

    return {
      opacity: 1 - (1 - faintest) * value,
      transform: [{ scale: reducedMotion ? 1 : 1 - (1 - smallest) * value }],
    };
  }, [phase, reducedMotion]);

  return <Animated.View style={style}>{children}</Animated.View>;
}
