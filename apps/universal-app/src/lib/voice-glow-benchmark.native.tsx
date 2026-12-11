import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { Text } from '@repo/kit/primitives/content/text';
import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState, type ReactElement } from 'react';
import { View } from 'react-native';
import type { VoiceGlowBenchmarkMode } from './voice-glow-benchmark';

interface LevelsNative {
  benchmarkMode?: () => VoiceGlowBenchmarkMode | null;
  benchmarkColdMount?: () => boolean;
  benchmarkMountRequested?: () => void;
  start: (id: number, microphoneMuted: boolean) => void;
  stop: (id: number) => void;
}

const levels = requireOptionalNativeModule<LevelsNative>(
  'ArgoConversationLevels',
);

export function voiceGlowBenchmarkMode(): VoiceGlowBenchmarkMode | undefined {
  return levels?.benchmarkMode?.() ?? undefined;
}

const benchmarkPeer = -1;

const coldMountDelayMs = 12_000;

export function VoiceGlowBenchmark({
  mode,
}: {
  mode: VoiceGlowBenchmarkMode;
}): ReactElement {
  const [mountGlow, setMountGlow] = useState(
    () => !levels?.benchmarkColdMount?.(),
  );

  const active = mode !== 'resting' && mountGlow;

  useEffect(() => {
    if (mode === 'resting' || mountGlow) return;

    // Give Instruments or Perfetto time to attach while the card has no renderer.
    const timer = setTimeout(() => {
      levels?.benchmarkMountRequested?.();
      setMountGlow(true);
    }, coldMountDelayMs);

    return (): void => clearTimeout(timer);
  }, [mode, mountGlow]);

  useEffect(() => {
    if (!active || !levels) return;
    levels.start(benchmarkPeer, false);

    return (): void => levels.stop(benchmarkPeer);
  }, [active]);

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
        <VoiceGlow active>{card}</VoiceGlow>
      ) : (
        <View className="relative min-h-0 shrink">{card}</View>
      )}
    </View>
  );
}
