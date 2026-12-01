import type * as React from 'react';
import { useEffect, useRef } from 'react';
import { type LayoutChangeEvent, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useAnimatedReaction, useAnimatedStyle } from '../../../animated-hooks';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import {
  type LampProps,
  lightOf,
  placeShare,
  sample,
  useLampPicture,
} from './undertone-palette';
import type { UndertoneLevel, UndertoneLight } from './undertone-props';
import {
  attack,
  breath,
  coreScale,
  coreStrength,
  fade,
  heard,
  release,
  steadyLevel,
  washStrength,
} from './undertone-strength';

interface LampMotion {
  // Whether the lamp is lit, from 0 to 1.
  on: SharedValue<number>;
  // How far along the surface its core sits.
  place: SharedValue<number>;
  // The level it shows, from 0 to 1.
  lit: SharedValue<number>;
  // Whether it breathes: kept from its last light, so it fades out as it was.
  breathes: SharedValue<boolean>;
}

const linear = { easing: Easing.linear };

// Toward a level: quickly up, slowly down.
function toward(lit: SharedValue<number>, level: number): void {
  'worklet';

  lit.set(
    withTiming(level, {
      ...linear,
      duration: level > lit.get() ? attack : release,
    }),
  );
}

// Lights the lamp and puts its core in place. A lamp that was out appears in place; a lit one slides there.
function useSwitch(
  motion: LampMotion,
  light: UndertoneLight | undefined,
): void {
  const lit = useRef(false);
  const place = light?.place;

  useEffect(() => {
    if (!place) {
      lit.current = false;
      motion.on.set(withTiming(0, { duration: fade }));

      return;
    }

    const share = placeShare(place);

    motion.place.set(
      lit.current ? withTiming(share, { duration: fade }) : share,
    );
    motion.on.set(withTiming(1, { duration: fade }));
    lit.current = true;
  }, [motion, place]);
}

const breathing = (): number =>
  withSequence(
    withTiming(0, { duration: fade }),
    withRepeat(
      withTiming(1, { duration: breath / 2, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    ),
  );

const sharedOf = (level?: UndertoneLevel): SharedValue<number> | undefined =>
  typeof level === 'function' ? undefined : level;

// The level the lamp shows: held with Reduce Motion, breathing, or following the sound.
function useLit(
  motion: LampMotion,
  light: UndertoneLight | undefined,
  level: UndertoneLevel | undefined,
): void {
  const steady = useReducedMotionNow();
  const breathes = light?.breathes === true;
  const follows = Boolean(light) && !steady && !breathes;
  const shared = sharedOf(level);
  const read = typeof level === 'function' ? level : undefined;

  useEffect(() => {
    if (!light) return;

    motion.breathes.set(breathes);

    if (steady) motion.lit.set(withTiming(steadyLevel, { duration: fade }));
    else if (breathes) motion.lit.set(breathing());
    else if (!shared && !read)
      motion.lit.set(withTiming(0, { duration: fade }));
  }, [motion, light, steady, breathes, shared, read]);

  // A phone's levels arrive on the UI thread, and the lamp follows them there.
  useAnimatedReaction(
    () => (follows && shared ? heard(shared.get()) : undefined),
    (next) => {
      if (next !== undefined) toward(motion.lit, next);
    },
    [follows, shared, motion],
  );

  // A level that is a function is read here, as a page's is.
  useEffect(() => {
    if (!follows || !read) return;

    const timer = setInterval(() => {
      const next = heard(read());

      motion.lit.set(
        withTiming(next, {
          ...linear,
          duration: next > motion.lit.get() ? attack : release,
        }),
      );
    }, sample);

    return (): void => clearInterval(timer);
  }, [follows, read, motion]);
}

function useLampMotion(
  light: UndertoneLight | undefined,
  level: UndertoneLevel | undefined,
): LampMotion {
  const motion = {
    on: useSharedValue(0),
    place: useSharedValue(0),
    lit: useSharedValue(0),
    breathes: useSharedValue(false),
  };

  useSwitch(motion, light);
  useLit(motion, light, level);

  return motion;
}

const half = 0.5;

type LayerStyle = ReturnType<typeof useAnimatedStyle<ViewStyle>>;

function useWashStyle(motion: LampMotion): LayerStyle {
  return useAnimatedStyle(
    () => ({
      opacity:
        motion.on.get() * washStrength(motion.lit.get(), motion.breathes.get()),
    }),
    [motion.on, motion.lit, motion.breathes],
  );
}

// The core sits at its place along the surface, whose width is measured once it is laid out.
function useCoreStyle(
  motion: LampMotion,
  width: SharedValue<number>,
): LayerStyle {
  return useAnimatedStyle(
    () => ({
      opacity:
        motion.on.get() * coreStrength(motion.lit.get(), motion.breathes.get()),
      transform: [
        { translateX: motion.place.get() * width.get() },
        { scale: coreScale(motion.lit.get()) },
      ],
    }),
    [motion.on, motion.lit, motion.breathes, motion.place, width],
  );
}

// One tone's wash and core. Each is drawn once; after that only its opacity and transform change, on the UI thread.
export function Lamp(props: LampProps): React.JSX.Element | null {
  const picture = useLampPicture(props.tone, props.wide);
  const motion = useLampMotion(lightOf(props), props.level);
  const width = useSharedValue(0);
  const washStyle = useWashStyle(motion);
  const coreStyle = useCoreStyle(motion, width);

  if (!picture) return null;

  const { wash, core } = picture.boxes;

  return (
    <View
      className="absolute inset-x-0 top-0 h-0"
      onLayout={(event: LayoutChangeEvent): void =>
        width.set(event.nativeEvent.layout.width)
      }
    >
      <Animated.View
        testID={`undertone-wash-${props.tone}`}
        style={[
          {
            position: 'absolute',
            left: -wash.outset,
            right: -wash.outset,
            top: wash.below - wash.height * half,
            height: wash.height,
            experimental_backgroundImage: picture.wash,
          },
          washStyle,
        ]}
      />
      <Animated.View
        testID={`undertone-core-${props.tone}`}
        style={[
          {
            position: 'absolute',
            left: -core.width * half,
            top: core.below - core.height * half,
            width: core.width,
            height: core.height,
            experimental_backgroundImage: picture.core,
          },
          coreStyle,
        ]}
      />
    </View>
  );
}
