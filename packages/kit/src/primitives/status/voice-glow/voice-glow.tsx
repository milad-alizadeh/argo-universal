import type { ReactElement } from 'react';
import { View } from 'react-native';
import { useUniwind } from 'uniwind';
import { VoiceBeam } from 'voice-glow';
import {
  type VoiceGlowProps,
  voiceGlowFadeHeight,
  voiceGlowPlacement,
} from './voice-glow-props';

const silent = (): number => 0;

/*
 * Web and desktop: voice-glow's stock VoiceBeam, in its `mobile` type for the bottom of a screen, drawn on an empty
 * box behind the children. The Composer above keeps its own surface and the glow is the background behind it. Every
 * look option keeps the library's default; only the level, the theme and whether a Conversation is open come from Argo.
 */
export function VoiceGlow(props: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  return (
    <View className="relative" style={voiceGlowPlacement(props.bottomCover)}>
      <VoiceBeam
        type="mobile"
        active={props.active === true}
        level={props.level ?? silent}
        theme={theme === 'dark' ? 'dark' : 'light'}
        aria-hidden
        style={background}
      >
        <div style={fill} />
      </VoiceBeam>
      {props.children}
    </View>
  );
}

const fadeMask = `linear-gradient(to bottom, transparent, black ${voiceGlowFadeHeight}px)`;

const background = {
  position: 'absolute',
  // Taller than the children, and faded over the extra height, so the glow dies out above the card instead of being cut.
  top: -voiceGlowFadeHeight,
  right: 0,
  bottom: 0,
  left: 0,
  maskImage: fadeMask,
  WebkitMaskImage: fadeMask,
  // Its own stacking context, so voice-glow's layered z-indexes stay beneath the children that follow it.
  zIndex: 0,
  pointerEvents: 'none',
} as const;

const fill = { width: '100%', height: '100%' } as const;
