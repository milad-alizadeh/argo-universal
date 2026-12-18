import type { SessionInfo } from '@repo/contracts';
import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { fullTurnDegrees } from '@repo/kit/motion';
import { useIconBox } from '@repo/kit/symbols/icon-size';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import { useEffect } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { AgentLogo } from '#features/agents';

const logoTurnMilliseconds = 3000;

function spinForever(): number {
  'worklet';

  return withRepeat(
    withTiming(fullTurnDegrees, {
      duration: logoTurnMilliseconds,
      easing: Easing.linear,
    }),
    -1,
  );
}

function useLogoRotation(
  status: SessionInfo['status'],
  motion?: SharedValue<boolean>,
): ReturnType<typeof useAnimatedStyle<ViewStyle>> {
  const logoRotation = useSharedValue(0);
  // A running logo holds still under Reduce Motion, as the shimmer and the retry arrow do.
  const reducedMotion = useReducedMotionNow();
  const spins = status === 'running' && !reducedMotion;
  useAnimatedReaction(
    () => spins && (motion?.get() ?? true),
    (spinning, previous) => {
      if (spinning === previous) return;

      logoRotation.set(spinning ? spinForever() : 0);
    },
    [spins, logoRotation, motion],
  );
  useEffect(() => (): void => cancelAnimation(logoRotation), [logoRotation]);

  // On web the style is recomputed in the render that stops the spin, so it must read at rest there.
  return useAnimatedStyle(
    () => ({
      transform: [{ rotate: `${spins ? logoRotation.get() : 0}deg` }],
    }),
    [spins, logoRotation],
  );
}

interface SessionLogoProps {
  logo: string;
  size: 'sm' | 'md';
  status: SessionInfo['status'];
  motion?: SharedValue<boolean>;
}

export function SessionLogo(props: SessionLogoProps): React.JSX.Element {
  const logoStyle = useLogoRotation(props.status, props.motion);

  return (
    <Animated.View style={[useIconBox(props.size), logoStyle]}>
      <AgentLogo
        logo={props.logo}
        label="Agent"
        size={props.size}
        testID="session-logo"
      />
    </Animated.View>
  );
}
