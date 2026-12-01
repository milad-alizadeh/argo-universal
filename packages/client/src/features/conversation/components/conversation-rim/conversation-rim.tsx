import { useDerivedValue } from '@repo/kit/animated-hooks';
import { RimLight } from '@repo/kit/primitives/status/rim-light';
import type * as React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import type { SpectrumSource } from '../../types/conversation-connection';
import { bandLookOf, type EdgeCall } from '../conversation-band/band-state';
import { type RimLook, rimLookOf } from './rim-look';

export interface ConversationRimProps {
  call: EdgeCall;
  // Both voices' levels. A phone gives the shared value native code writes on the UI thread; anything else leaves the light at its resting strength.
  levels?: SpectrumSource;
}

/*
 * The speaking voice's level, read on the UI thread from the value native code writes there: no reading reaches the JS
 * thread. A phone has one band per voice.
 */
function useVoiceLevel(
  levels: SpectrumSource | undefined,
  voice: RimLook['voice'],
): SharedValue<number> {
  const bands = typeof levels === 'object' ? levels : undefined;

  return useDerivedValue(
    () => (bands && voice ? (bands.get()[voice][0] ?? 0) : 0),
    [bands, voice],
  );
}

// A call on a phone, drawn as a light round the Composer's edge.
export function ConversationRim({
  call,
  levels,
}: ConversationRimProps): React.JSX.Element {
  const look = bandLookOf(call);
  const { voice, ...light } = rimLookOf(look.state);
  const level = useVoiceLevel(levels, voice);

  return <RimLight {...light} level={level} accessibilityLabel={look.label} />;
}
