import {
  Canvas,
  Group,
  RoundedRect,
  SweepGradient,
} from '@shopify/react-native-skia';
import type * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  type FrameInfo,
  ReduceMotion,
  type SharedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useDerivedValue } from '../../../animated-hooks';
import { motionDuration } from '../../../motion';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import {
  centreOf,
  frameOf,
  rimOutset,
  rimWidth,
  type RimFrame,
  type Size,
  sweepTransform,
} from './rim-light-geometry';
import {
  restingMotion,
  rimStrength,
  type RimMotion,
  stepRim,
  sweepStops,
  tailOf,
  washStrength,
} from './rim-light-motion';
import {
  type RimPalette,
  useRimPalette,
  useRimRadius,
} from './rim-light-palette';
import type { RimLightProps, RimLightTone } from './rim-light-props';

const millisecondsPerSecond = 1000;

const hairline = 1;

// The wash is the same sweep drawn wider and fainter, twice: no blur is drawn.
const washes = [
  { width: 18, share: 0.1 },
  { width: 8, share: 0.22 },
] as const;

const noSize: Size = { width: 0, height: 0 };

const overlay = {
  position: 'absolute',
  top: -rimOutset,
  right: -rimOutset,
  bottom: -rimOutset,
  left: -rimOutset,
} as const;

const fill = { flex: 1 } as const;

// The last light shown, so it keeps its colour while it fades out.
function useKeptTone(tone: RimLightTone | undefined): RimLightTone {
  const [kept, setKept] = useState<RimLightTone>(tone ?? 'info');

  if (tone && tone !== kept) setKept(tone);

  return tone ?? kept;
}

// A light fades in and out; it never jumps, and never moves to do it.
function usePresence(lit: boolean): SharedValue<number> {
  const presence = useSharedValue(lit ? 1 : 0);

  useEffect(() => {
    const duration = lit ? motionDuration.enter : motionDuration.exit;

    presence.set(
      withTiming(Number(lit), { duration, reduceMotion: ReduceMotion.Never }),
    );
  }, [lit, presence]);

  return presence;
}

interface Travel {
  level: RimLightProps['level'];
  way: number;
  moving: boolean;
}

/*
 * Steps the point and the light's strength on the UI thread while the light travels: a frame costs no React render
 * and nothing on the JS thread. Stopped, nothing runs per frame.
 */
function useRimMotion({ level, way, moving }: Travel): SharedValue<RimMotion> {
  const motion = useSharedValue(restingMotion);

  const tick = useCallback(
    ({ timeSincePreviousFrame }: FrameInfo) => {
      'worklet';

      const dt = (timeSincePreviousFrame ?? 0) / millisecondsPerSecond;

      motion.set(stepRim(motion.get(), { dt, level: level?.get() ?? 0, way }));
    },
    [level, motion, way],
  );

  const ticker = useFrameCallback(tick, false);

  useEffect(() => ticker.setActive(moving), [moving, ticker]);

  return motion;
}

interface Scene {
  size: SharedValue<Size>;
  frame: SharedValue<RimFrame>;
  motion: SharedValue<RimMotion>;
  way: number;
  palette: RimPalette;
}

const stroke = { style: 'stroke' } as const;

function Sweep({ size, motion, way, palette }: Scene): React.JSX.Element {
  const centre = useDerivedValue(() => centreOf(size.get()), [size]);

  const stops = useDerivedValue(
    () => sweepStops(tailOf(motion.get().glow)),
    [motion],
  );

  const transform = useDerivedValue(
    () => sweepTransform(motion.get().turn, size.get(), way),
    [motion, size, way],
  );

  return (
    <SweepGradient
      c={centre}
      origin={centre}
      colors={palette.sweep}
      positions={stops}
      transform={transform}
    />
  );
}

type WashProps = Scene & { wash: (typeof washes)[number] };

function Wash({ wash, ...scene }: WashProps): React.JSX.Element {
  const { motion } = scene;

  const strength = useDerivedValue(
    () => washStrength(motion.get().glow) * wash.share,
    [motion, wash],
  );

  return (
    <RoundedRect
      {...stroke}
      rect={scene.frame}
      strokeWidth={wash.width}
      opacity={strength}
    >
      <Sweep {...scene} />
    </RoundedRect>
  );
}

// The point of light, its tail and the wash under them.
function TravellingLight(scene: Scene): React.JSX.Element {
  const { motion } = scene;

  const strength = useDerivedValue(
    () => rimStrength(motion.get().glow),
    [motion],
  );

  return (
    <>
      {washes.map((wash) => (
        <Wash key={wash.width} {...scene} wash={wash} />
      ))}
      <RoundedRect
        {...stroke}
        rect={scene.frame}
        strokeWidth={rimWidth}
        opacity={strength}
      >
        <Sweep {...scene} />
      </RoundedRect>
    </>
  );
}

type RimLine = Pick<Scene, 'frame'> & { color: string; strokeWidth?: number };

function Line({
  frame,
  color,
  strokeWidth = rimWidth,
}: RimLine): React.JSX.Element {
  return (
    <RoundedRect
      {...stroke}
      rect={frame}
      color={color}
      strokeWidth={strokeWidth}
    />
  );
}

const wayOf = (direction: RimLightProps['direction']): number =>
  direction === 'counterclockwise' ? -1 : 1;

/*
 * The scene's moving parts. Reduce Motion holds any light steady, so the frame step never starts for it.
 */
function useScene(props: RimLightProps): Scene & { steady: boolean } {
  const steady = useReducedMotionNow() || props.travels === false;
  const way = wayOf(props.direction);
  const size = useSharedValue(noSize);
  const radius = useRimRadius(props.corners ?? 'sheet');
  const palette = useRimPalette(useKeptTone(props.tone));
  const moving = Boolean(props.tone) && !steady;
  const motion = useRimMotion({ level: props.level, way, moving });

  const frame = useDerivedValue(
    () => frameOf(size.get(), radius),
    [size, radius],
  );

  return { size, frame, motion, way, palette, steady };
}

export default function RimLightRenderer(
  props: RimLightProps,
): React.JSX.Element {
  const { steady, ...scene } = useScene(props);
  const presence = usePresence(Boolean(props.tone));
  const { frame, palette } = scene;

  return (
    <View style={overlay} pointerEvents="none">
      <Canvas style={fill} onSize={scene.size}>
        <Line frame={frame} color={palette.rest} strokeWidth={hairline} />
        <Group opacity={presence}>
          <Line frame={frame} color={steady ? palette.steady : palette.base} />
          {!steady && <TravellingLight {...scene} />}
        </Group>
      </Canvas>
    </View>
  );
}
