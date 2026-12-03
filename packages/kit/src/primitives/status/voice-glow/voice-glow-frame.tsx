import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { voiceGlowPlacement } from './voice-glow-props';

interface VoiceGlowFrameProps {
  cover: number | undefined;
  bottomExtension: number;
  glow: ReactElement;
  children: ReactNode;
}

export function VoiceGlowFrame({
  cover,
  bottomExtension,
  glow,
  children,
}: VoiceGlowFrameProps): ReactElement {
  const placement = voiceGlowPlacement(cover);

  return (
    <View
      className="relative"
      pointerEvents={children == null ? 'none' : undefined}
      style={placement && [placement, { bottom: -bottomExtension }]}
    >
      {glow}
      {children}
    </View>
  );
}
