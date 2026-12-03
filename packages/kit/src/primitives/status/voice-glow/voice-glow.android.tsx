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
  bottomExtension = 0,
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  const anchored = bottomCover !== undefined && children == null;
  const cover = anchored
    ? bottomCover + voiceGlowFadeHeight + bottomExtension
    : bottomCover;
  const placement = voiceGlowPlacement(cover);

  return (
    <View
      className="relative"
      pointerEvents={children == null ? 'none' : undefined}
      style={placement && [placement, { bottom: -bottomExtension }]}
    >
      <NativeVoiceGlow
        active={active === true}
        dark={theme === 'dark'}
        pointerEvents="none"
        style={anchored ? StyleSheet.absoluteFill : styles.background}
      />
      {children}
    </View>
  );
}
