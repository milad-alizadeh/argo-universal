import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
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

/*
 * Android draws the stock Compose glow's phone preset. Anchored at the screen's bottom edge, its canvas is the
 * whole stage and past it to the screen edge, square at the corners, so the light rises from the edge and blooms
 * with the voice with no edge of its own.
 */
export function VoiceGlow({
  active,
  children,
  bottomCover,
  bottomExtension = 0,
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();

  const anchored = bottomCover !== undefined && children == null;

  const glow = (
    <NativeVoiceGlow
      active={active === true}
      dark={theme === 'dark'}
      pointerEvents="none"
      style={anchored ? StyleSheet.absoluteFill : styles.background}
    />
  );

  if (anchored)
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { bottom: -bottomExtension }]}
      >
        {glow}
      </View>
    );

  return (
    <VoiceGlowFrame cover={bottomCover} bottomExtension={0} glow={glow}>
      {children}
    </VoiceGlowFrame>
  );
}
