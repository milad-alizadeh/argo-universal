import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { useEffect, useMemo } from 'react';
import {
  type FrameInfo,
  type SharedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { useCSSVariable } from 'uniwind';
import type {
  SpectrumSource,
  VoiceBands,
} from '../../types/conversation-connection';
import { rgbOf, type Rgb } from './band-colour';
import {
  newSim,
  stepBand,
  type BandFrame,
  type BandSim,
  type Palette,
} from './band-frame';
import type { BandState } from './band-motion';
import { sameVoices } from './band-voices';

interface BandSettings {
  state: BandState;
  count: number;
  palette: Palette;
  reduced: boolean;
}

const noVoices: VoiceBands = { user: [], agent: [] };

const emptyFrame: BandFrame = { heights: [], fills: [], strengths: [] };

/*
 * The theme's colours the band draws with. The Agent's blue is the `info` token, the person's voice is the `speech`
 * token, and the rest are tokens too.
 */
const tokens = [
  '--color-speech',
  '--color-info',
  '--color-tertiary',
  '--color-warning',
  '--color-danger',
];

const grey = 128;

const fallback: Rgb = [grey, grey, grey];

const colourOf = (value: string | number | undefined): Rgb =>
  (typeof value === 'string' ? rgbOf(value) : undefined) ?? fallback;

function usePalette(): Palette {
  const [user, agent, quiet, warn, danger] = useCSSVariable(tokens);

  return useMemo(
    () => ({
      user: colourOf(user),
      agent: colourOf(agent),
      quiet: colourOf(quiet),
      warn: colourOf(warn),
      danger: colourOf(danger),
    }),
    [user, agent, quiet, warn, danger],
  );
}

/*
 * A page's sound comes from the JS thread, where its analysers live: this copies it into a shared value when it
 * changes, so the UI thread reads it without React rendering and a frame with the same sound sends nothing. A phone's
 * levels are written on the UI thread already, so its shared value is read as it is and nothing runs here. Without a
 * source the bands stay silent.
 */
function useVoices(source?: SpectrumSource): SharedValue<VoiceBands> {
  const copied = useSharedValue(noVoices);
  const read = typeof source === 'function' ? source : undefined;

  useEffect(() => {
    if (!read) return;

    let frame = 0;
    let held = noVoices;

    const copy = (): void => {
      const bands = read();

      if (!sameVoices(held, bands)) {
        held = { user: [...bands.input], agent: [...bands.output] };
        copied.set(held);
      }

      frame = requestAnimationFrame(copy);
    };

    frame = requestAnimationFrame(copy);

    return (): void => cancelAnimationFrame(frame);
  }, [read, copied]);

  return typeof source === 'object' ? source : copied;
}

const millisecondsPerSecond = 1000;

const maxBandFramesPerSecond = 30;

// Cap the band worklet to 30 fps even on 120 Hz ProMotion displays; voice levels only arrive ~7–10 times a second.
const minStepIntervalSeconds = 1 / maxBandFramesPerSecond;

// A frame that took longer than this was a pause, not a step to simulate.
const longestFrame = 0.1;

interface Running {
  motion?: SharedValue<boolean>;
  settings: SharedValue<BandSettings>;
  voices: SharedValue<VoiceBands>;
  sim: SharedValue<BandSim>;
  frame: SharedValue<BandFrame>;
  elapsed: SharedValue<number>;
}

function consumeFrameDt(
  elapsed: SharedValue<number>,
  info: FrameInfo,
): number | null {
  'worklet';

  const accumulated =
    elapsed.get() + (info.timeSincePreviousFrame ?? 0) / millisecondsPerSecond;

  if (accumulated > 0 && accumulated < minStepIntervalSeconds) {
    elapsed.set(accumulated);

    return null;
  }

  elapsed.set(0);

  return Math.min(longestFrame, accumulated);
}

// One frame on the UI thread: steps the sim at <=30 fps from the latest settings and voices, and publishes the bars.
function nextStep(run: Running, info: FrameInfo): void {
  'worklet';

  if (run.motion?.get() === false) {
    run.elapsed.set(0);

    return;
  }

  const dt = consumeFrameDt(run.elapsed, info);

  if (dt === null) return;

  const { reduced, ...scene } = run.settings.get();

  const step = stepBand(run.sim.get(), {
    ...scene,
    ...run.voices.get(),
    tick: { dt, reduced },
  });

  run.sim.set(step.sim);
  run.frame.set(step.frame);
}

const useFrameStep = (run: Running): void => {
  useFrameCallback((info: FrameInfo) => {
    'worklet';

    nextStep(run, info);
  });
};

const useSceneSettings = (state: BandState, count: number): BandSettings => {
  const palette = usePalette();
  const reduced = useReducedMotionNow();

  return useMemo(
    () => ({ state, count, palette, reduced }),
    [state, count, palette, reduced],
  );
};

// The settings the frame step reads, kept in a shared value so the UI thread sees each change without a render.
function useSettings(
  state: BandState,
  count: number,
): SharedValue<BandSettings> {
  const settings = useSceneSettings(state, count);
  const shared = useSharedValue(settings);

  useEffect(() => {
    shared.set(settings);
  }, [shared, settings]);

  return shared;
}

// Where the band's sound comes from, and whether anything shows it.
export interface BandSources {
  spectrum?: SpectrumSource;
  // False while nothing shows the band, as when the Session screen covers the Sessions list: the bars hold still and no frame lays them out.
  motion?: SharedValue<boolean>;
}

/*
 * Runs the band on the UI thread: each frame steps the sim from the latest settings and voices and writes the bars'
 * heights and fills to a shared value that every bar's animated style reads. React only renders when the call's state,
 * the width or the theme changes.
 */
export function useBandFrame(
  state: BandState,
  count: number,
  { spectrum, motion }: BandSources,
): SharedValue<BandFrame> {
  const settings = useSettings(state, count);
  const voices = useVoices(spectrum);
  const frame = useSharedValue(emptyFrame);
  const sim = useSharedValue(newSim());
  const elapsed = useSharedValue(0);

  useFrameStep({ motion, settings, voices, sim, frame, elapsed });

  return frame;
}
