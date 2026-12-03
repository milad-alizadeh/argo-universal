import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useUniwind } from 'uniwind';
import {
  type VoiceGlowProps,
  iosVoiceGlowFadeHeight,
  voiceGlowFadeHeight,
  voiceGlowPlacement,
} from './voice-glow-props';
import { VoiceGlowView } from './voice-glow-view';

// iOS draws VoiceGlowKit in a separate native background behind the Composer.
export function VoiceGlow(props: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();
  const { bottomCover, bottomExtension = 0, children } = props;
  const anchored = bottomCover !== undefined && children == null;
  const fadeHeight = anchored ? iosVoiceGlowFadeHeight : voiceGlowFadeHeight;

  const cover = anchored
    ? bottomCover + fadeHeight + bottomExtension
    : bottomCover;

  const placement = voiceGlowPlacement(cover);

  return (
    <View
      className="relative"
      pointerEvents={children == null ? 'none' : undefined}
      style={placement && [placement, { bottom: -bottomExtension }]}
    >
      <VoiceGlowView
        active={props.active === true}
        dark={theme === 'dark'}
        fadeHeight={fadeHeight}
        pointerEvents="none"
        accessibilityElementsHidden
        style={anchored ? StyleSheet.absoluteFill : background}
      />
      {children}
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
