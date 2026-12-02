import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useUniwind } from 'uniwind';
import type { VoiceGlowProps } from './voice-glow-props';

const NativeVoiceGlow = requireNativeView<
  ViewProps & { active: boolean; dark: boolean }
>('ArgoVoiceGlow');

const styles = StyleSheet.create({
  background: {
    ...StyleSheet.absoluteFill,
    top: -96,
  },
});

// Android draws the stock Compose glow behind the Composer.
export function VoiceGlow({ active, children }: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  return (
    <View className="relative">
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
