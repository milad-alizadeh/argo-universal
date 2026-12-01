import type { ReactNode } from 'react';

export interface VoiceGlowProps {
  // Whether a Conversation is open. The glow fades in when it turns true and out when it turns false.
  active?: boolean;
  // Web-only getter (0 to 1). Native reads the active Conversation's levels.
  level?: () => number;
  // The Composer and the space below it. The glow is the background behind it.
  children: ReactNode;
}
