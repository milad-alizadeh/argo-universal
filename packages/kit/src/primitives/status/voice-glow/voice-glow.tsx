import type { ReactElement } from 'react';
import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useUniwind } from 'uniwind';
import { VoiceBeam } from 'voice-glow';
import {
  type VoiceGlowProps,
  voiceGlowFadeHeight,
  voiceGlowPlacement,
} from './voice-glow-props';

const silent = (): number => 0;

const maxDistortionArea = 60_000;

/*
 * Web and desktop draw VoiceBeam behind the Composer. Its wide lobes and shallow contour
 * spread the light along the bottom of the pane.
 */
export function VoiceGlow(props: VoiceGlowProps): ReactElement {
  const { theme } = useUniwind();
  const [largeHost, setLargeHost] = useState(false);

  function measureHost({ nativeEvent: { layout } }: LayoutChangeEvent): void {
    // voice-glow's README, “WebKit / Safari notes”, explains the cost of the SVG warp on large hosts.
    setLargeHost(
      layout.width * (layout.height + voiceGlowFadeHeight) > maxDistortionArea,
    );
  }

  return (
    <View
      className="relative"
      style={voiceGlowPlacement(props.bottomCover)}
      onLayout={measureHost}
    >
      <VoiceBeam
        type="mobile"
        borderRadius={0}
        strength={0.55}
        glowWidth={3}
        glowHeight={1.5}
        softness={1.07}
        coreSize={0.16}
        bend={60}
        bandSpread={1.3}
        rangeWidth={2.3}
        lobeSpacing={0.85}
        bandSkew={0}
        spread={0.9}
        {...(largeHost ? { distortion: 0 } : {})}
        active={props.active === true}
        level={props.level ?? silent}
        theme={theme === 'dark' ? 'dark' : 'light'}
        aria-hidden
        style={background}
      >
        <div style={fill} />
      </VoiceBeam>
      {props.children}
    </View>
  );
}

const topFade = `linear-gradient(to bottom, transparent, black ${voiceGlowFadeHeight}px)`;
// A long, gentle falloff that keeps the light running edge to edge, rising a little in the middle.
const edgeFade =
  'radial-gradient(ellipse 78% 115% at center bottom, rgb(0 0 0 / 82%), rgb(0 0 0 / 90%) 40%, rgb(0 0 0 / 86%) 60%, rgb(0 0 0 / 74%) 75%, rgb(0 0 0 / 60%) 90%, rgb(0 0 0 / 50%))';
const fadeMask = `${topFade}, ${edgeFade}`;

const background = {
  position: 'absolute',
  // Taller than the children, and faded over the extra height, so the glow dies out above the card instead of being cut.
  top: -voiceGlowFadeHeight,
  right: 0,
  bottom: 0,
  left: 0,
  maskImage: fadeMask,
  WebkitMaskImage: fadeMask,
  maskComposite: 'intersect',
  // Its own stacking context, so voice-glow's layered z-indexes stay beneath the children that follow it.
  zIndex: 0,
  pointerEvents: 'none',
} as const;

const fill = { width: '100%', height: '100%' } as const;
