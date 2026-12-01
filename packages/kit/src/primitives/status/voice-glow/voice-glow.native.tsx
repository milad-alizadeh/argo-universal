import MaskedView from '@react-native-masked-view/masked-view';
import { type ReactElement, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { VoiceBeam } from 'react-native-voice-glow';
import { useUniwind } from 'uniwind';
import { useVoiceGlowLevel } from './voice-glow-level.native';
import type { VoiceGlowProps } from './voice-glow-props';

const fade = 96;

// Only the drawing is masked. The Composer keeps its own glass surface and touch targets.
function GlowMask(): ReactElement {
  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height={fade}>
        <Defs>
          <LinearGradient id="glowFade" x1="0" x2="0" y1="0" y2="100%">
            <Stop offset="0" stopColor="black" stopOpacity={0} />
            <Stop offset="1" stopColor="black" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={fade} fill="url(#glowFade)" />
      </Svg>
      <View style={styles.opaque} />
    </View>
  );
}

export function VoiceGlow({
  active = false,
  children,
}: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();
  const level = useVoiceGlowLevel(active);
  const [hasGlow, setHasGlow] = useState(active);

  if (active && !hasGlow) setHasGlow(true);

  return (
    <View style={styles.host}>
      {hasGlow && (
        <MaskedView
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.background}
          maskElement={<GlowMask />}
        >
          <VoiceBeam
            style={StyleSheet.absoluteFill}
            type="mobile"
            active={active}
            level={level}
            theme={theme === 'dark' ? 'dark' : 'light'}
            onDeactivate={() => setHasGlow(false)}
          />
        </MaskedView>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'relative', minHeight: 0, flexShrink: 1 },
  background: {
    position: 'absolute',
    top: -fade,
    right: 0,
    bottom: 0,
    left: 0,
  },
  opaque: { flex: 1, backgroundColor: 'black' },
});
