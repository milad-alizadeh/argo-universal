import type { ReactElement, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { type VoiceGlowProps, voiceGlowPlacement } from './voice-glow-props';

export function isAnchoredVoiceGlow({
  bottomCover,
  children,
}: Pick<VoiceGlowProps, 'bottomCover' | 'children'>): boolean {
  return bottomCover !== undefined && children == null;
}

interface VoiceGlowFrameProps {
  anchored: boolean;
  cover: number | undefined;
  bottomExtension: number;
  glow: ReactElement;
  children: ReactNode;
}

export function VoiceGlowFrame({
  anchored,
  cover,
  bottomExtension,
  glow,
  children,
}: VoiceGlowFrameProps): ReactElement {
  if (anchored)
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { bottom: -bottomExtension }]}
      >
        {glow}
      </View>
    );

  const placement = voiceGlowPlacement(cover);

  return (
    <View
      className="relative"
      pointerEvents={children == null ? 'none' : undefined}
      style={placement}
    >
      {glow}
      {children}
    </View>
  );
}
