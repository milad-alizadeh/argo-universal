import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import type { ReactElement, ReactNode } from 'react';
import { phoneGlowLevel } from '#features/conversation';

export function ComposerVoiceGlow(props: {
  active: boolean;
  children: ReactNode;
}): ReactElement {
  return <VoiceGlow {...props} nativeLevel={phoneGlowLevel} />;
}
