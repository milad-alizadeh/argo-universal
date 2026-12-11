import { useEffect, useRef } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import {
  type AnimatedStyle,
  controlIn,
  useControlStyle,
} from './composer-conversation-motion';
import type { SendLayout } from './composer-toolbar-types';

// Whether the primary button offers a call, belongs to one, or does neither.
type CallPhase = 'offer' | 'call' | 'other';

const callPhases: Partial<Record<SendLayout['sendState'], CallPhase>> = {
  conversation: 'offer',
  connecting: 'call',
  end: 'call',
};

const phaseOf = (sendState: SendLayout['sendState']): CallPhase =>
  callPhases[sendState] ?? 'other';

// Leave Send and Stop alone. The call glyph fades when the primary action changes.
const crossesCall = (from: CallPhase, to: CallPhase): boolean =>
  from !== to && ![from, to].includes('other');

export function useCallGlyphFade(
  sendState: SendLayout['sendState'],
): AnimatedStyle {
  const shown = useSharedValue(1);
  const phase = phaseOf(sendState);
  const last = useRef(phase);

  useEffect(() => {
    if (crossesCall(last.current, phase)) {
      shown.set(0);
      shown.set(controlIn());
    }

    last.current = phase;
  }, [phase, shown]);

  return useControlStyle(shown);
}
