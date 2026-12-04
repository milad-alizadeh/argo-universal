import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { useUniwind } from 'uniwind';
import { VoiceGlowFrame } from './voice-glow-frame';
import { type VoiceGlowProps, voiceGlowFadeHeight } from './voice-glow-props';

const NativeVoiceGlow = requireNativeView<
  ViewProps & { active: boolean; dark: boolean }
>('ArgoVoiceGlow');

const styles = StyleSheet.create({
  background: {
    ...StyleSheet.absoluteFill,
    top: -voiceGlowFadeHeight,
  },
});

// Android draws the stock Compose glow behind the Composer.
export function VoiceGlow({
  active,
  children,
  bottomCover,
  bottomExtension = 0,
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  const anchored = bottomCover !== undefined && children == null;

  const cover = anchored
    ? bottomCover + voiceGlowFadeHeight + bottomExtension
    : bottomCover;

  const glow = (
    <NativeVoiceGlow
      active={active === true}
      dark={theme === 'dark'}
      pointerEvents="none"
      style={anchored ? StyleSheet.absoluteFill : styles.background}
    />
  );

  return (
    <VoiceGlowFrame cover={cover} bottomExtension={bottomExtension} glow={glow}>
      {children}
    </VoiceGlowFrame>
  );
}
