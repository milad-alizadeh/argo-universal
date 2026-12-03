import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { motionDuration } from '@repo/kit/motion';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { type ReactNode, useLayoutEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  cancelAnimation,
  ReduceMotion,
  runOnJS,
  useSharedValue,
  type WithTimingConfig,
  withTiming,
} from 'react-native-reanimated';
import { type AnimatedStyle, decelerate } from './composer-conversation-motion';

// The field has six points of padding of its own. Restore the other six as the status edge leaves.
const additionalInset = 6;

type ComposerEdgeMotion = {
  edge: ReactNode;
  edgeStyle: AnimatedStyle;
  insetStyle: AnimatedStyle;
  measure: (event: LayoutChangeEvent) => void;
};

function revealTiming(open: boolean, reducedMotion: boolean): WithTimingConfig {
  const duration = open ? motionDuration.enter : motionDuration.exit;

  return {
    duration: reducedMotion ? 0 : duration,
    easing: decelerate,
    reduceMotion: ReduceMotion.Never,
  };
}

export function useComposerEdgeMotion(
  edge: ReactNode,
  enabled: boolean,
): ComposerEdgeMotion {
  const open = Boolean(edge);
  const [keptEdge, setKeptEdge] = useState(edge);

  if (enabled && open && edge !== keptEdge) setKeptEdge(edge);

  const [height, setHeight] = useState(0);
  const progress = useSharedValue(open ? 1 : 0);
  const reducedMotion = useReducedMotionNow();

  useLayoutEffect(() => {
    if (!enabled || (open && height === 0)) return;

    // Cancellation can happen after the worklet has already posted its completion.
    let current = true;

    const clearEdge = (): void => {
      if (current) setKeptEdge(null);
    };

    progress.set(
      withTiming(
        Number(open),
        revealTiming(open, reducedMotion),
        (finished) => {
          'worklet';

          if (finished && !open) runOnJS(clearEdge)();
        },
      ),
    );

    return (): void => {
      current = false;
      cancelAnimation(progress);
    };
  }, [enabled, height, open, progress, reducedMotion]);

  const edgeStyle = useAnimatedStyle(
    () => ({ height: height * progress.get(), opacity: progress.get() }),
    [height, progress],
  );

  const insetStyle = useAnimatedStyle(
    () => ({ height: additionalInset * (1 - progress.get()) }),
    [progress],
  );

  return {
    edge: edge || keptEdge,
    edgeStyle,
    insetStyle,
    measure: ({ nativeEvent }): void => setHeight(nativeEvent.layout.height),
  };
}
