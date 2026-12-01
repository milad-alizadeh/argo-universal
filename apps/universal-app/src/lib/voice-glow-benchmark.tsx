import type { ReactElement } from 'react';

export type VoiceGlowBenchmarkMode = 'resting' | 'silent' | 'speaking';

export function voiceGlowBenchmarkMode(): VoiceGlowBenchmarkMode | undefined {
  return undefined;
}

export function VoiceGlowBenchmark(_props: {
  mode: VoiceGlowBenchmarkMode;
}): ReactElement | null {
  return null;
}
