import type * as React from 'react';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useResolveClassNames } from 'uniwind';
import { cn } from '#kit/utils';
import type { Tone } from '#primitives/content/text';
import { useBlinkingStyle } from './blinking-dot';

// Whole class names, as Uniwind reads them from the source; the dot's fill map is their bg- twin.
const toneText: Record<Tone, string> = {
  neutral: 'text-foreground',
  muted: 'text-muted-foreground',
  accent: 'text-accent',
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  done: 'text-done',
};

// Drawn in a 14 box: a ring, and inside it a wedge drawn as a dashed stroke as wide as its own diameter.
const box = 14;

const centre = box / 2;

const ringRadius = 6;

const ringWidth = 1.5;

const wedgeRadius = 2.5;

const wedgeCircumference = 2 * Math.PI * wedgeRadius;

interface StatusPieProps {
  tone: Tone;
  // The share done, from 0 to 1.
  progress: number;
  pulse: boolean;
  testID?: string;
  accessibilityLabel?: string;
  className?: string;
}

const share = (progress: number): number => Math.min(1, Math.max(0, progress));

/*
 * Paper "Pie · Session row": a ring in the tone, filling clockwise from twelve as the work is done. It is 14 on a wide
 * window and 16 on a phone, the size of the row's time beside it, and pulses as the dot does.
 */
export function StatusPie(props: StatusPieProps): React.JSX.Element {
  const { color } = useResolveClassNames(toneText[props.tone]);
  const style = useBlinkingStyle(props.pulse);
  const wedge = share(props.progress) * wedgeCircumference;

  return (
    <Animated.View
      testID={props.testID}
      accessible={!!props.accessibilityLabel}
      accessibilityRole={props.accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={props.accessibilityLabel}
      style={style}
      className={cn('size-4 shrink-0 wide:size-3.5', props.className)}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${box} ${box}`}>
        <Circle
          cx={centre}
          cy={centre}
          r={ringRadius}
          fill="none"
          stroke={color}
          strokeWidth={ringWidth}
        />
        {wedge > 0 && (
          <Circle
            cx={centre}
            cy={centre}
            r={wedgeRadius}
            fill="none"
            stroke={color}
            strokeWidth={wedgeRadius * 2}
            strokeDasharray={`${wedge} ${wedgeCircumference}`}
            // From twelve o'clock: one SVG transform, which iOS, Android and the web draw alike.
            transform={`rotate(-90 ${centre} ${centre})`}
          />
        )}
      </Svg>
    </Animated.View>
  );
}
