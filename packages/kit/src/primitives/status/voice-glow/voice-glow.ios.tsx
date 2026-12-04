import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { useUniwind } from 'uniwind';
import { VoiceGlowFrame } from './voice-glow-frame';
import {
  type VoiceGlowProps,
  iosVoiceGlowFadeHeight,
  voiceGlowFadeHeight,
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

  const glow = (
    <VoiceGlowView
      active={props.active === true}
      dark={theme === 'dark'}
      fadeHeight={fadeHeight}
      pointerEvents="none"
      accessibilityElementsHidden
      style={anchored ? StyleSheet.absoluteFill : background}
    />
  );

  return (
    <VoiceGlowFrame cover={cover} bottomExtension={bottomExtension} glow={glow}>
      {children}
    </VoiceGlowFrame>
  );
}

const background = {
  position: 'absolute',
  top: -voiceGlowFadeHeight,
  right: 0,
  bottom: 0,
  left: 0,
} as const;
