import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { Text } from '@repo/kit/primitives/content/text';
import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import { installOnUIRuntime, requireOptionalNativeModule } from 'expo';
import { type ReactElement, useEffect } from 'react';
import { View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import {
  createSerializable,
  getUIRuntimeHolder,
  type SerializableRef,
} from 'react-native-worklets';
import type { VoiceGlowBenchmarkMode } from './voice-glow-benchmark';

interface LevelsNative {
  benchmarkMode?: () => VoiceGlowBenchmarkMode | null;
  start: (
    id: number,
    onLevels: SerializableRef<(input: number, output: number) => void>,
  ) => void;
  stop: (id: number) => void;
}

const levels = requireOptionalNativeModule<LevelsNative>(
  'ArgoConversationLevels',
);

const benchmarkPeer = -1;

export function voiceGlowBenchmarkMode(): VoiceGlowBenchmarkMode | undefined {
  return levels?.benchmarkMode?.() ?? undefined;
}

export function VoiceGlowBenchmark({
  mode,
}: {
  mode: VoiceGlowBenchmarkMode;
}): ReactElement {
  const active = mode !== 'resting';
  const level = useSharedValue(0);

  useEffect(() => {
    if (!active || !levels) return;
    installOnUIRuntime(getUIRuntimeHolder());
    levels.start(
      benchmarkPeer,
      createSerializable((input: number, output: number): void => {
        'worklet';

        level.set(Math.max(input, output));
      }),
    );

    return (): void => levels.stop(benchmarkPeer);
  }, [active, level]);

  const card = (
    <View className="px-4 pb-8.5">
      <LiquidGlass corners="sheet" className="h-24.5 w-full">
        <Text role="body" className="px-4 pt-3 text-muted-foreground">
          Message
        </Text>
      </LiquidGlass>
    </View>
  );

  return (
    <View
      className="flex-1 justify-end overflow-hidden bg-content"
      testID={`voice-glow-${mode}`}
    >
      {active ? (
        <VoiceGlow active nativeLevel={level}>
          {card}
        </VoiceGlow>
      ) : (
        <View className="relative min-h-0 shrink">{card}</View>
      )}
    </View>
  );
}
