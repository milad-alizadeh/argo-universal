import type * as React from 'react';
import { View } from 'react-native';
import { LiquidGlass } from '#primitives/content/liquid-glass';
import { Text } from '#primitives/content/text';
import { VoiceGlow } from './voice-glow';
import type { VoiceGlowState } from './voice-glow-fixtures';

/*
 * The frosted Composer card at the bottom of a phone screen and of a desktop window, with the glow behind it. The web
 * cannot draw system Liquid Glass, so the phone card is the web's own glass material, which lets the glow through as
 * Liquid Glass does; the real glass is checked on iOS.
 */
export function VoiceGlowHosts(light: VoiceGlowState): React.JSX.Element {
  return (
    <View className="flex-row flex-wrap items-end gap-6 bg-muted p-6">
      <View className="h-65 w-98 justify-end overflow-hidden rounded-b-sheet bg-content">
        <VoiceGlow {...light}>
          <View className="px-4 pb-8.5">
            <Card corners="sheet" />
          </View>
        </VoiceGlow>
      </View>
      <View className="h-65 w-240 justify-end overflow-hidden rounded-2xl bg-content">
        <VoiceGlow {...light}>
          <View className="px-20 pb-9">
            <Card corners="container" />
          </View>
        </VoiceGlow>
      </View>
    </View>
  );
}

function Card({
  corners,
}: {
  corners: 'sheet' | 'container';
}): React.JSX.Element {
  return (
    <LiquidGlass
      corners={corners}
      className={corners === 'sheet' ? 'h-24.5 w-full' : 'h-20 w-full'}
    >
      <Text role="body" className="px-4 pt-3 text-muted-foreground">
        Message
      </Text>
    </LiquidGlass>
  );
}
