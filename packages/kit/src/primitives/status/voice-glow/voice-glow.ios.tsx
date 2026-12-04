import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useUniwind } from 'uniwind';
import { VoiceGlowFrame } from './voice-glow-frame';
import { type VoiceGlowProps, voiceGlowFadeHeight } from './voice-glow-props';
import { VoiceGlowView } from './voice-glow-view';

/*
 * iOS draws VoiceGlowKit's phone preset. Anchored at the screen's bottom edge, its canvas is the whole screen, as
 * the library's own phone screen draws it: the light rises from the edge and blooms up behind the Composer with
 * the voice, and fades out by itself, so no mask cuts it short.
 */
export function VoiceGlow(props: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();
  const { bottomCover, bottomExtension = 0, children } = props;
  const anchored = bottomCover !== undefined && children == null;

  const glow = (
    <VoiceGlowView
      active={props.active === true}
      dark={theme === 'dark'}
      fadeHeight={anchored ? 0 : voiceGlowFadeHeight}
      pointerEvents="none"
      accessibilityElementsHidden
      style={anchored ? StyleSheet.absoluteFill : background}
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

const background = {
  position: 'absolute',
  top: -voiceGlowFadeHeight,
  right: 0,
  bottom: 0,
  left: 0,
} as const;
