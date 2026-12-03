// The theme tokens the Live Activity draws with: the same ones the Composer's call controls and the Band take.
const colorTokens = [
  ['speech', '--color-speech'],
  ['quiet', '--color-tertiary'],
  ['danger', '--color-danger'],
  ['foreground', '--color-foreground'],
  ['mutedForeground', '--color-muted-foreground'],
  ['card', '--color-card'],
  ['muted', '--color-muted'],
  ['primary', '--color-primary'],
  ['primaryForeground', '--color-primary-foreground'],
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

// How one surface, light or dark, colours the row: its words, the waveform and the two circles.
export interface LiveActivityLook {
  card: string;
  caption: string;
  title: string;
  waveform: string;
  microphone: string;
  microphoneCircle: string;
  // How strongly the mic's circle is filled, from 0 to 1.
  microphoneWash: number;
  endCircle: string;
  endGlyph: string;
}

// A muted mic sits on a wash of the danger colour, stronger on a dark ground.
const washes = { light: 0.12, dark: 0.24 } as const;

type Theme = keyof typeof washes;

// The Composer's call controls, read for the Live Activity: a muted mic turns red and the waveform goes quiet.
const lookOf = (
  colors: LiveActivityColors,
  muted: boolean,
  theme: Theme,
): LiveActivityLook => ({
  card: colors.card,
  caption: colors.mutedForeground,
  title: muted ? colors.danger : colors.foreground,
  waveform: muted ? colors.quiet : colors.speech,
  microphone: muted ? colors.danger : colors.foreground,
  microphoneCircle: muted ? colors.danger : colors.muted,
  microphoneWash: muted ? washes[theme] : 1,
  endCircle: colors.primary,
  endGlyph: colors.primaryForeground,
});

/*
 * Everything the Live Activity draws from. It runs outside the App, so it is handed both themes' looks: the Lock
 * Screen follows the system's appearance, and the Dynamic Island is always dark.
 */
export interface LiveActivityContent {
  endTarget: string;
  microphoneTarget: string;
  microphoneMuted: boolean;
  microphoneSymbol: 'mic.fill' | 'mic.slash.fill';
  // What the mic button does next, as the Composer's says it.
  microphoneLabel: string;
  title: string;
  light: LiveActivityLook;
  dark: LiveActivityLook;
}

type ThemeColors = Record<Theme, LiveActivityColors | undefined>;

// What to draw for the call, or nothing without a call or before both themes have their colours.
export function liveActivityContent(
  conversationId: string | undefined,
  microphoneMuted: boolean,
  { light, dark }: ThemeColors,
): LiveActivityContent | undefined {
  if (!conversationId || !light || !dark) return undefined;

  return {
    endTarget: targetOf('end', conversationId),
    microphoneTarget: targetOf('microphone', conversationId),
    microphoneMuted,
    microphoneSymbol: microphoneMuted ? 'mic.slash.fill' : 'mic.fill',
    microphoneLabel: microphoneMuted ? 'Unmute microphone' : 'Mute microphone',
    title: microphoneMuted ? 'Muted' : 'Conversation',
    light: lookOf(light, microphoneMuted, 'light'),
    dark: lookOf(dark, microphoneMuted, 'dark'),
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
