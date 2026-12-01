import { cssColourOf, type Rgb, rgbOf } from '@repo/kit/css-rgb';
import { IconSlot } from '@repo/kit/primitives/content/icon';
import { type JSX, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useCSSVariable, withUniwind } from 'uniwind';
import { fullPercent } from '../../utils/status';
import { type RingSegment, ringSegments } from './context-ring-ramp';

const strokeWidth = 2;

/*
 * Two drawings of one ring. A wide window's control has words, so the ring is the small mark beside them. A phone's
 * control is the ring alone, so the ring is the button's own edge: the line's outside lies on the circle's, and no
 * second circle is drawn inside it.
 */
const drawings = {
  mark: { box: 14, radius: 5.5 },
  edge: { box: 32, radius: 15 },
} as const;

type RingDrawingSize = (typeof drawings)[keyof typeof drawings];

export const contextRingId = 'context-ring';

const ThemedCircle = withUniwind(Circle, {
  stroke: {
    fromClassName: 'strokeClassName',
    styleProperty: 'backgroundColor',
  },
});

// The ramp's four colours, as the theme names them: green, yellow, orange and red. `speech` is the theme's one orange.
const rampTokens = [
  '--color-success',
  '--color-warning',
  '--color-speech',
  '--color-danger',
];

const grey = 128;

const fallback: Rgb = [grey, grey, grey];

const colourOf = (value: string | number | undefined): Rgb =>
  (typeof value === 'string' ? rgbOf(value) : undefined) ?? fallback;

// The arcs covering the context used so far, in the theme's colours, worked out again when either changes.
function useUsedArcs(percent: number): RingSegment[] {
  const values = useCSSVariable(rampTokens);

  return useMemo(
    () => ringSegments(percent / fullPercent, values.map(colourOf)),
    [percent, values],
  );
}

// Neighbouring arcs overlap by this much of the box, so no gap shows where they meet.
const seam = 0.4;

interface ArcProps {
  segment: RingSegment;
  size: RingDrawingSize;
  // The ring's two ends are rounded; the joins between arcs are not.
  capped: boolean;
}

function UsedArc({ segment, size, capped }: ArcProps): JSX.Element {
  const centre = size.box / 2;
  const around = 2 * Math.PI * size.radius;
  const length = segment.length * around + (capped ? 0 : seam);

  return (
    <Circle
      cx={centre}
      cy={centre}
      r={size.radius}
      fill="none"
      strokeWidth={strokeWidth}
      stroke={cssColourOf(segment.colour, 1)}
      strokeDasharray={`${length} ${around}`}
      strokeDashoffset={-segment.start * around}
      strokeLinecap={capped ? 'round' : 'butt'}
      transform={`rotate(-90 ${centre} ${centre})`}
    />
  );
}

/*
 * The ring's two end arcs are rounded, and a round cap sticks out at both ends of its arc. So the last arc is drawn
 * first and the first arc second: every arc between them is drawn after and covers the cap that points into the ring.
 */
function drawingOrder(arcs: RingSegment[]): Omit<ArcProps, 'size'>[] {
  const last = arcs.at(-1);

  if (!last) return [];

  const [first, ...between] = arcs.slice(0, -1);
  const ends = first ? [last, first] : [last];

  return [
    ...ends.map((segment) => ({ segment, capped: true })),
    ...between.map((segment) => ({ segment, capped: false })),
  ];
}

function RingDrawing({
  percent,
  size,
}: {
  percent: number;
  size: RingDrawingSize;
}): JSX.Element {
  const arcs = useUsedArcs(percent);
  const centre = size.box / 2;

  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${size.box} ${size.box}`}>
      <ThemedCircle
        cx={centre}
        cy={centre}
        r={size.radius}
        fill="none"
        strokeWidth={strokeWidth}
        strokeClassName="bg-border"
      />
      {drawingOrder(arcs).map(({ segment, capped }) => (
        <UsedArc
          key={segment.start}
          segment={segment}
          size={size}
          capped={capped}
        />
      ))}
    </Svg>
  );
}

export interface ContextRingProps {
  // How much of the context window is used, from 0 to 100.
  percent: number;
  // Drawn as the edge of the button it sits in, not as a mark inside it.
  edge?: boolean;
}

/*
 * How full the Session's context window is: an arc that grows clockwise from the top and runs green, yellow, orange
 * and red as it fills. An empty window draws no arc, since a zero-length dash with a round cap would still paint a dot.
 */
export function ContextRing({ percent, edge }: ContextRingProps): JSX.Element {
  return edge ? (
    <View
      testID={contextRingId}
      className="pointer-events-none absolute -inset-px"
    >
      <RingDrawing percent={percent} size={drawings.edge} />
    </View>
  ) : (
    <IconSlot>
      <View testID={contextRingId} className="h-full w-full">
        <RingDrawing percent={percent} size={drawings.mark} />
      </View>
    </IconSlot>
  );
}
