import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useUniwind } from 'uniwind';
import {
  type VoiceGlowProps,
  voiceGlowFadeHeight,
  voiceGlowPlacement,
} from './voice-glow-props';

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
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  return (
    <View className="relative" style={voiceGlowPlacement(bottomCover)}>
      <NativeVoiceGlow
        active={active === true}
        dark={theme === 'dark'}
        pointerEvents="none"
        style={styles.background}
      />
      {children}
    </View>
  );
}
