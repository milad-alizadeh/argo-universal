import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

// The space above the Composer where the glow fades to transparent.
export const voiceGlowFadeHeight = 96;

export const iosVoiceGlowFadeHeight = 48;

export interface VoiceGlowProps {
  // Whether a Conversation is open. The glow fades in when it turns true and out when it turns false.
  active?: boolean;
  // Web-only getter (0 to 1). Native reads the active Conversation's levels.
  level?: () => number;
  // Height below the top fade when anchored to the full-width bottom edge of its parent.
  bottomCover?: number;
  // Space between the iOS layout's bottom and the physical screen edge.
  bottomExtension?: number;
  // The content the glow sits behind when used as a wrapper.
  children?: ReactNode;
}

export function voiceGlowPlacement(
  cover: number | undefined,
): ViewStyle | undefined {
  if (cover === undefined) return undefined;

  return { position: 'absolute', left: 0, right: 0, bottom: 0, height: cover };
}
