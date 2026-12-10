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
 * One pass of the wave's bars. A Live Activity runs no animation of its own, but the system moves a timer bar between
 * two times by itself, so a sweep names those times and which way the bars go; the next sweep reverses them.
 */
export interface WaveSweep {
  from: number;
  to: number;
  reversed: boolean;
}

export const waveSweepMs = 2000;

// The sweep after `previous`, starting now: the bars that rose fall, and the ones that fell rise.
export const nextWaveSweep = (
  previous: WaveSweep | undefined,
  now: number,
): WaveSweep => ({
  from: now,
  to: now + waveSweepMs,
  reversed: !(previous?.reversed ?? true),
});

// Everything the Live Activity draws from: it runs outside the App, so it is handed each surface's look.
export interface LiveActivityContent<Color> {
  endTarget: string;
  microphoneTarget: string;
  microphoneMuted: boolean;
  microphoneSymbol: 'mic.fill' | 'mic.slash.fill';
  // What the mic button does next, as the Composer's says it.
  microphoneLabel: string;
  title: string;
  // The wave's current sweep while the call hears the person; none once they mute, and the waveform is still.
  sweep: WaveSweep | undefined;
  island: LiveActivityLook;
  lockScreen: LiveActivityLook<Color>;
}

// The call the Live Activity is for, whether its microphone is muted, and the sweep its wave is on.
export interface LiveActivityCall {
  conversationId: string | undefined;
  microphoneMuted: boolean;
  sweep?: WaveSweep;
}

// What to draw for the call, or nothing without a call or before both themes have their colours.
export function liveActivityContent<Color>(
  { conversationId, microphoneMuted, sweep }: LiveActivityCall,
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
    sweep: microphoneMuted ? undefined : sweep,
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
