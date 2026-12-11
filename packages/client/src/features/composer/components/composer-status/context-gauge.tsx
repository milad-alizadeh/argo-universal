import { useId, type JSX } from 'react';
import { View } from 'react-native';
import { interpolateColor } from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { fullPercent, nearlyFullPercent } from '../../utils/status';

const halfFullPercent = 50;

const highPercent = 72;

const stops = [0, halfFullPercent, highPercent, nearlyFullPercent];

const meterHeight = 4;

const tokens = [
  '--color-context-green',
  '--color-context-yellow',
  '--color-context-orange',
  '--color-context-red',
  '--color-border',
];

const fillPercent = (percent: number): number =>
  Math.max(0, Math.min(fullPercent, percent));

export function ContextMeter({ percent }: { percent: number }): JSX.Element {
  const id = useId();

  const [green, yellow, orange, red, track] =
    useCSSVariable(tokens).map(String);

  const gradient = [
    [0, green],
    [halfFullPercent, yellow],
    [highPercent, orange],
    [nearlyFullPercent, red],
  ] as const;

  const fill = fillPercent(percent);

  return (
    <View
      role="progressbar"
      accessibilityLabel="Context used"
      aria-valuemin={0}
      aria-valuemax={fullPercent}
      aria-valuenow={fill}
      className="h-1 overflow-hidden rounded-full"
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${fullPercent} ${meterHeight}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient
            id={id}
            x1="0"
            x2={fullPercent}
            y1="0"
            y2="0"
            gradientUnits="userSpaceOnUse"
          >
            {gradient.map(([position, color]) => (
              <Stop
                key={position}
                offset={position / fullPercent}
                stopColor={color}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width={fullPercent} height={meterHeight} fill={track} />
        <Rect width={fill} height={meterHeight} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const radius = 18.75;

const circumference = 2 * Math.PI * radius;

const arc = {
  cx: 20,
  cy: 20,
  r: radius,
  fill: 'none',
  strokeWidth: 2,
  transform: 'rotate(-90 20 20)',
};

const arcStep = 2;

const arcOverlap = 0.1;

export function ContextGauge({ percent }: { percent: number }): JSX.Element {
  const colors = useCSSVariable(tokens).map(String);
  const ramp = colors.slice(0, -1);
  const track = colors.at(-1);
  const fill = fillPercent(percent);

  return (
    <Svg width="100%" height="100%" viewBox="0 0 40 40" aria-hidden>
      <Circle {...arc} stroke={track} />
      {Array.from({ length: Math.ceil(fill / arcStep) }, (_, index) => {
        const start = index * arcStep;
        const end = Math.min(fill, start + arcStep);
        const length = ((end - start) / fullPercent) * circumference;

        return (
          <Circle
            key={start}
            {...arc}
            stroke={interpolateColor(end, stops, ramp)}
            strokeDasharray={`${length + arcOverlap} ${circumference}`}
            strokeDashoffset={-(start / fullPercent) * circumference}
          />
        );
      })}
    </Svg>
  );
}
