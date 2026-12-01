import type { VoiceGlowProps } from './voice-glow-props';

export type VoiceGlowState = Omit<VoiceGlowProps, 'children'>;

export const resting = {} satisfies VoiceGlowState;

// A held voice, so a screenshot shows the glow at one height.
export const speaking = {
  active: true,
  level: (): number => 0.6,
} satisfies VoiceGlowState;

export const silent = { active: true } satisfies VoiceGlowState;
