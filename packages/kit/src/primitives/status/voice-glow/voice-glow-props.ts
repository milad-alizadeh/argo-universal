import type { ReactNode } from 'react';

export interface VoiceGlowProps {
  // Whether a Conversation is open. The glow fades in when it turns true and out when it turns false.
  active?: boolean;
  // The voice, 0 to 1, read every frame without a render. Without it the glow rests at voice-glow's idle breathing.
  level?: () => number;
  // The Composer and the space below it. The glow is the background behind it.
  children: ReactNode;
}
