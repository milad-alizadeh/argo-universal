import { installOnUIRuntime, requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import {
  createSerializable,
  getUIRuntimeHolder,
  type SerializableRef,
} from 'react-native-worklets';

interface ConversationLevels {
  benchmarkMode?: () => 'resting' | 'silent' | 'speaking' | null;
  start: (
    peer: number,
    onLevels: SerializableRef<(input: number, output: number) => void>,
  ) => void;
  stop: (peer: number) => void;
}

const levels = requireOptionalNativeModule<ConversationLevels>(
  'ArgoConversationLevels',
);

const benchmarkPeer = -1;

// The benchmark drives the same UI runtime as Conversation levels, with the native timer in place of the peer.
export function useVoiceGlowLevel(active: boolean): SharedValue<number> {
  const level = useSharedValue(0);

  useEffect(() => {
    const mode = levels?.benchmarkMode?.();

    if (!active || !levels || (mode !== 'silent' && mode !== 'speaking'))
      return;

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

  return level;
}
