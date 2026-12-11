import type { ReactNode } from 'react';
import type { VoiceGlowProps } from './voice-glow-props';

// Phones draw no light yet: VoiceGlowKit on iOS and voice-glow-compose on Android come next, through a native module.
export function VoiceGlow(props: VoiceGlowProps): ReactNode {
  return props.children;
}
