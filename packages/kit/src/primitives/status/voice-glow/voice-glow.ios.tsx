import type { ReactElement } from 'react';
import { View } from 'react-native';
import { useUniwind } from 'uniwind';
import {
  type VoiceGlowProps,
  voiceGlowFadeHeight,
  voiceGlowPlacement,
} from './voice-glow-props';
import { VoiceGlowView } from './voice-glow-view';

// iOS draws VoiceGlowKit in a separate native background behind the Composer.
export function VoiceGlow(props: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  return (
    <View className="relative" style={voiceGlowPlacement(props.bottomCover)}>
      <VoiceGlowView
        active={props.active === true}
        dark={theme === 'dark'}
        pointerEvents="none"
        accessibilityElementsHidden
        style={background}
      />
      {props.children}
    </View>
  );
}

const background = {
  position: 'absolute',
  top: -voiceGlowFadeHeight,
  right: 0,
  bottom: 0,
  left: 0,
} as const;
