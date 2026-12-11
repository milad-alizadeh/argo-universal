import type * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { markdownMarkClassNames } from '#kit/markdown-marks';
import { easingCurve } from '#kit/motion';
import { useReducedMotionNow } from '#kit/use-reduced-motion-now';
import { cn } from '#kit/utils';
import { copiedMarks, fadeMilliseconds } from './arriving-text';
import type { Arriving } from './inline-tokens';
import { ProseLine, type ProseLineProps } from './prose-line';

const { x1, y1, x2, y2 } = easingCurve.glow;

/*
 * Reanimated's CSS animation: it starts on the UI thread as the copy mounts and plays once. Under Reduce Motion no
 * copy is drawn at all. An `entering` animation did not play here on Android, where the copy showed at once.
 */
const fadeIn = {
  ...StyleSheet.absoluteFill,
  animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
  animationDuration: fadeMilliseconds,
  animationTimingFunction: cubicBezier(x1, y1, x2, y2),
} as const;

// The text under a copy already draws the box behind inline code.
const copyCodeClassName = cn(markdownMarkClassNames.code, 'bg-transparent');

interface CopyProps extends ProseLineProps {
  arriving: Arriving;
  // Where the run this copy shows begins.
  run: number;
}

/*
 * One arriving run, as a copy of the whole block laid over it. The copy has the block's words and width, so its
 * lines break where the block's do and the run sits exactly over its place. Only the run is drawn; the rest holds
 * its place unseen.
 */
function Copy({ run, arriving, ...line }: CopyProps): React.JSX.Element {
  return (
    <Animated.View
      testID="arriving-copy"
      style={fadeIn}
      pointerEvents="none"
      aria-hidden
    >
      <ProseLine
        {...line}
        arriving={{ ...arriving, onlyRun: run }}
        selectable={false}
        codeClassName={copyCodeClassName}
      />
    </Animated.View>
  );
}

// The runs to fade, newest last: none under Reduce Motion, where arriving text shows at once.
function useCopiedMarks(arriving: Arriving | undefined): readonly number[] {
  const reduced = useReducedMotionNow();

  return arriving && !reduced ? copiedMarks(arriving.marks) : [];
}

/*
 * Prose whose arriving runs fade in on iOS and Android. A run is text inside a paragraph and not a view, so nothing
 * can fade it where it is without drawing the paragraph again on every frame (docs/research/phone-performance.md).
 * Instead the block holds each arriving run's place unseen and a copy of the block, one view, fades the run in over
 * it: the fade is one opacity on the UI thread, with no render, commit or layout while it plays. A chunk draws the
 * block once, as it did, and its few copies with it.
 */
export function StackedProse({
  arriving,
  ...line
}: ProseLineProps): React.JSX.Element {
  const marks = useCopiedMarks(arriving);
  const fading = arriving && { ...arriving, marks };

  return (
    <View className="min-w-0 max-w-full">
      <ProseLine {...line} arriving={fading} />
      {fading
        ? marks.map((run) => (
            <Copy key={run} {...line} run={run} arriving={fading} />
          ))
        : null}
    </View>
  );
}
