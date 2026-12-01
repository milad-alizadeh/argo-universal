import { Text } from '@repo/kit/primitives/content/text';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import { View } from 'react-native';
import {
  type BandLook,
  bandLookOf,
  type EdgeCall,
} from '../conversation-band/band-state';
import { holdsStill } from './rim-look';

export interface ConversationClockProps {
  call: EdgeCall;
  // How long the call has run, as the timer reads it.
  elapsed: string;
}

// The state is written out where the light cannot say it by moving: under Reduce Motion, and for trouble.
function useWord(look: BandLook): string | undefined {
  const reducedMotion = useReducedMotionNow();

  return reducedMotion || holdsStill(look.state) ? look.label : undefined;
}

/*
 * The call's timer beside the microphone, once the call connects. Its digits are tabular, so the buttons beside it do
 * not shift as it counts.
 */
export function ConversationClock({
  call,
  elapsed,
}: ConversationClockProps): React.JSX.Element | null {
  const look = bandLookOf(call);
  const word = useWord(look);

  if (!word && !look.timer) return null;

  return (
    <View
      testID="conversation-clock"
      className="shrink-0 flex-row items-baseline gap-1 tabular-nums"
    >
      {word && (
        <Text role="secondary" tone={look.tone}>
          {word}
        </Text>
      )}
      {word && look.timer && (
        <Text role="secondary" tone="muted">
          ·
        </Text>
      )}
      {look.timer && (
        <Text role="secondary" tone="muted">
          {elapsed}
        </Text>
      )}
    </View>
  );
}
