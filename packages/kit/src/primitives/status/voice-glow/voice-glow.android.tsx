import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { useUniwind } from 'uniwind';
import { isAnchoredVoiceGlow, VoiceGlowFrame } from './voice-glow-frame';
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

export function VoiceGlow({
  active,
  children,
  bottomCover,
  bottomExtension = 0,
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  const anchored = isAnchoredVoiceGlow({ bottomCover, children });

  const glow = (
    <NativeVoiceGlow
      active={active === true}
      dark={theme === 'dark'}
      pointerEvents="none"
      style={anchored ? StyleSheet.absoluteFill : styles.background}
    />
  );

  return (
    <VoiceGlowFrame
      anchored={anchored}
      cover={bottomCover}
      bottomExtension={bottomExtension}
      glow={glow}
    >
      {children}
    </VoiceGlowFrame>
  );
}
