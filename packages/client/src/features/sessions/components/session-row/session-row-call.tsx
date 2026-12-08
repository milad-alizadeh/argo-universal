import { formatCallTime } from '@repo/kit/format-elapsed';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { useClock } from '@repo/kit/use-clock';
import type * as React from 'react';
import { createContext, useContext } from 'react';
import { View } from 'react-native';

// The Conversation attached to a Session, as its row marks it.
export interface SessionRowCall {
  sessionId: string;
  // When the call connected; null while it connects.
  startedAt: string | null;
  muted: boolean;
  indicator?: React.ReactNode;
  // Fixes the timer's clock, for stories and tests.
  now?: number;
}

// A row's props with the call attached to its Session, if any.
export type CalledRowProps = { call?: SessionRowCall };

const SessionRowCallContext = createContext<SessionRowCall | null>(null);

// Gives the Sessions list the one live Conversation, so the row it is attached to marks it.
export const SessionRowCallProvider = SessionRowCallContext.Provider;

// The live call when it is attached to this Session; none otherwise.
export function useSessionRowCall(
  sessionId: string,
): SessionRowCall | undefined {
  const call = useContext(SessionRowCallContext);

  return call?.sessionId === sessionId ? call : undefined;
}

const callWords = (call: SessionRowCall): string =>
  call.muted ? 'in a Conversation, mic muted' : 'in a Conversation';

// The row's label, ending on the call while one is attached.
export const withCallLabel = (
  label: string,
  call: SessionRowCall | undefined,
): string => (call ? `${label}, ${callWords(call)}` : label);

// The waveform, or the muted mic, beside the call's words on the meta line.
function SessionRowCallMark({
  call,
}: {
  call: SessionRowCall;
}): React.JSX.Element {
  return (
    <View testID="session-call" className="shrink-0 flex-row items-center">
      {call.muted ? (
        <Icon name="voice-off" size="sm" tone="danger" />
      ) : (
        call.indicator
      )}
    </View>
  );
}

// The call under the title. Its words start on the title's edge and its mark follows them, so the
// row's own end stays free. While it connects, only the mark shows.
export function sessionRowCallDetail(
  call: SessionRowCall | undefined,
): React.ReactElement | null {
  if (!call) return null;

  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      {callCaption(call)}
      <SessionRowCallMark call={call} />
    </View>
  );
}

function callCaption(call: SessionRowCall): React.ReactElement | null {
  if (call.muted) {
    return (
      <Text role="row-detail" tone="danger">
        Muted
      </Text>
    );
  }

  return call.startedAt === null ? null : (
    <CallTime startedAt={call.startedAt} now={call.now} />
  );
}

// The timer ticks independently of the list. Its digits start at the title: ClockText centres
// its own so the controls around a call stay put, and a fixed minimum keeps the waveform still
// while the same number of digits tick.
function CallTime({
  startedAt,
  now,
}: {
  startedAt: string;
  now?: number;
}): React.JSX.Element {
  const clock = useClock(true, now);

  return (
    <Text
      role="row-detail"
      tone="muted"
      numberOfLines={1}
      className="min-w-12 text-left tabular-nums"
    >
      {formatCallTime(startedAt, clock)}
    </Text>
  );
}
