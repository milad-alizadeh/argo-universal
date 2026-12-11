import {
  cssColourOf,
  rgbOf,
} from '../components/conversation-band/band-colour';

// The theme tokens the Live Activity draws with: the same ones the Composer's call controls and the Band take.
const colorTokens = [
  ['speech', '--color-speech'],
  ['quiet', '--color-tertiary'],
  ['danger', '--color-danger'],
  ['foreground', '--color-foreground'],
  ['mutedForeground', '--color-muted-foreground'],
  ['card', '--color-card'],
  ['muted', '--color-muted'],
  ['mutedStrong', '--color-muted-hover'],
  ['primary', '--color-primary'],
] as const;

type ColorRole = (typeof colorTokens)[number][0];

// One theme's colours, as the theme resolved its tokens.
export type LiveActivityColors = Record<ColorRole, string>;

// The token names, in the order `liveActivityColors` reads their values.
export const liveActivityTokens: string[] = colorTokens.map(
  ([, token]) => token,
);

const complete = (
  colors: Partial<LiveActivityColors>,
): colors is LiveActivityColors =>
  colorTokens.every(([role]) => colors[role] !== undefined);

// A theme's colours from its tokens' values, or none while the theme has yet to resolve one of them.
export function liveActivityColors(
  values: readonly unknown[],
): LiveActivityColors | undefined {
  const colors: Partial<LiveActivityColors> = {};

  for (const [index, [role]] of colorTokens.entries()) {
    const value = values[index];

    if (typeof value === 'string') colors[role] = value;
  }

  return complete(colors) ? colors : undefined;
}

export type LiveActivityPress = 'end' | 'microphone';

// A button's name carries its Conversation, so a press from an earlier one's Live Activity names nothing here.
const targetOf = (press: LiveActivityPress, conversationId: string): string =>
  `${press}:${conversationId}`;

// How one surface colours the row: its words, the waveform and the two circles.
export interface LiveActivityLook<Color = string> {
  card: Color;
  caption: Color;
  title: Color;
  waveform: Color;
  microphone: Color;
  microphoneCircle: Color;
  endCircle: Color;
  endGlyph: Color;
}

// A muted mic sits on a wash of the danger colour, stronger on a dark ground.
const washes = { light: 0.12, dark: 0.24 } as const;

type Theme = keyof typeof washes;

// The colour at a strength, as iOS reads it; a colour that is neither hex nor `rgb()` stays whole.
function washOf(colour: string, theme: Theme): string {
  const rgb = rgbOf(colour);

  return rgb ? cssColourOf(rgb, washes[theme]) : colour;
}

// What differs from one surface to the next: the ink and fills the board gives it.
interface Surface<Color> {
  caption: Color;
  ink: Color;
  speech: Color;
  quiet: Color;
  danger: Color;
  wash: Color;
  card: Color;
  microphoneCircle: Color;
  endCircle: Color;
  endGlyph: Color;
}

// The Composer's call controls, read for the Live Activity: a muted mic turns red and the waveform goes quiet.
const lookOf = <Color>(
  muted: boolean,
  surface: Surface<Color>,
): LiveActivityLook<Color> => ({
  card: surface.card,
  caption: surface.caption,
  title: muted ? surface.danger : surface.ink,
  waveform: muted ? surface.quiet : surface.speech,
  microphone: muted ? surface.danger : surface.ink,
  microphoneCircle: muted ? surface.wash : surface.microphoneCircle,
  endCircle: surface.endCircle,
  endGlyph: surface.endGlyph,
});

type Themes = Record<Theme, LiveActivityColors>;

/*
 * Paper "A · Composer controls". The light theme's card and foreground are the white and the ink a glyph on a light
 * circle takes on every surface. The Dynamic Island is black whatever the appearance, so it takes the dark colours,
 * with that white for its words and for End.
 */
const islandOf = ({ light, dark }: Themes): Surface<string> => ({
  caption: dark.mutedForeground,
  ink: light.card,
  speech: dark.speech,
  quiet: dark.quiet,
  danger: dark.danger,
  wash: washOf(dark.danger, 'dark'),
  card: dark.card,
  microphoneCircle: dark.muted,
  endCircle: light.card,
  endGlyph: light.foreground,
});

// Makes one colour of a light and a dark one, as the system's appearance picks between them.
export type Adapt<Color> = (light: string, dark: string) => Color;

/*
 * The Lock Screen follows the system's appearance, so each of its colours is the two themes' as one. The Muted fill
 * is too faint on the light theme's white card, so light takes its stronger step.
 */
const lockScreenOf = <Color>(
  { light, dark }: Themes,
  adapt: Adapt<Color>,
): Surface<Color> => ({
  caption: adapt(light.mutedForeground, dark.mutedForeground),
  ink: adapt(light.foreground, dark.foreground),
  speech: adapt(light.speech, dark.speech),
  quiet: adapt(light.quiet, dark.quiet),
  danger: adapt(light.danger, dark.danger),
  wash: adapt(washOf(light.danger, 'light'), washOf(dark.danger, 'dark')),
  card: adapt(light.card, dark.card),
  microphoneCircle: adapt(light.mutedStrong, dark.muted),
  endCircle: adapt(light.primary, dark.primary),
  endGlyph: adapt(light.card, light.foreground),
});

/*
 * The wave is a row of capsules, each as tall as its share of the call's level. A Live Activity runs no animation of
 * its own, but the system eases a view from one update's size to the next, so the App hands over new heights every
 * step and the bars bounce between them.
 */
const millisecondsPerSecond = 1000;

export const waveBarCount = 6;

export const waveStepMs = 350;

// Every bar a dot: the wave of a silent, muted or ended call.
export const stillWave: readonly number[] = Array.from(
  { length: waveBarCount },
  () => 0,
);

// Under this a voice is silence, and the bars rest as dots and send no update.
const quietest = 0.02;

// How much of the level a bar shows at a dip; a peak shows all of it.
const dip = 0.25;

// How far through its bounce each bar moves per step, and where it starts: no two alike, so neighbours differ.
const bounces = [
  { turn: 0.47, start: 0.1 },
  { turn: 0.37, start: 0.55 },
  { turn: 0.43, start: 0.8 },
  { turn: 0.31, start: 0.3 },
  { turn: 0.41, start: 0.65 },
  { turn: 0.35, start: 0.95 },
];

const hundredths = 100;

// The level as the Session row's Band lifts it, so ordinary speech fills the bars.
const liftRate = 4;

// Each bar's height at a step, from 0 (a dot) to 1 (full height), for a level from 0 to 1.
export function waveBars(level: number, step: number): readonly number[] {
  const loud = 1 - Math.exp(-liftRate * Math.max(0, level));

  if (loud < quietest) return stillWave;

  return bounces.map(({ turn, start }) => {
    const swing = (1 + Math.sin(2 * Math.PI * (start + turn * step))) / 2;

    return (
      Math.round(loud * (dip + (1 - dip) * swing) * hundredths) / hundredths
    );
  });
}

// Everything the Live Activity draws from: it runs outside the App, so it is handed each surface's look.
export interface LiveActivityContent<Color> {
  endTarget: string;
  microphoneTarget: string;
  microphoneMuted: boolean;
  microphoneSymbol: 'mic.fill' | 'mic.slash.fill';
  // What the mic button does next, as the Composer's says it.
  microphoneLabel: string;
  title: string;
  // Each bar's height, from 0 (a dot) to 1; all dots while the call is silent or muted.
  wave: readonly number[];
  // How long the bars take from one update's heights to the next.
  waveStepSeconds: number;
  island: LiveActivityLook;
  lockScreen: LiveActivityLook<Color>;
}

// The call the Live Activity is for, whether its microphone is muted, and the heights of its wave's bars.
export interface LiveActivityCall {
  conversationId: string | undefined;
  microphoneMuted: boolean;
  wave?: readonly number[];
}

// What to draw for the call, or nothing without a call or before both themes have their colours.
export function liveActivityContent<Color>(
  { conversationId, microphoneMuted, wave }: LiveActivityCall,
  { light, dark }: Partial<Themes>,
  adapt: Adapt<Color>,
): LiveActivityContent<Color> | undefined {
  if (!conversationId || !light || !dark) return undefined;

  const themes = { light, dark };

  return {
    endTarget: targetOf('end', conversationId),
    microphoneTarget: targetOf('microphone', conversationId),
    microphoneMuted,
    microphoneSymbol: microphoneMuted ? 'mic.slash.fill' : 'mic.fill',
    microphoneLabel: microphoneMuted ? 'Unmute microphone' : 'Mute microphone',
    title: microphoneMuted ? 'Muted' : 'Conversation',
    wave: microphoneMuted || !wave ? stillWave : wave,
    waveStepSeconds: waveStepMs / millisecondsPerSecond,
    island: lookOf(microphoneMuted, islandOf(themes)),
    lockScreen: lookOf(microphoneMuted, lockScreenOf(themes, adapt)),
  };
}

// Which of the call's buttons a press names, if either.
export function liveActivityPress(
  target: string | undefined,
  conversationId: string,
): LiveActivityPress | undefined {
  const presses = ['end', 'microphone'] as const;

  return presses.find((press) => target === targetOf(press, conversationId));
}

/*
 * What the Live Activity needs when its content changes: iOS starts one only while the App is in the foreground, and
 * once it is shown it follows every change, a mute made from the Live Activity itself included.
 */
export function liveActivityStep<Content>(
  shown: Content | undefined,
  next: Content | undefined,
  active: boolean,
): 'start' | 'update' | undefined {
  if (!next || shown === next) return undefined;

  if (shown) return 'update';

  return active ? 'start' : undefined;
}
