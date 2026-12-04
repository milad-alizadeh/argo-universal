import { formatCallTime } from '@repo/kit/format-elapsed';
import { Icon } from '@repo/kit/primitives/content/icon';
import { ClockText, Text } from '@repo/kit/primitives/content/text';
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

// The call mark takes the status slot during a Conversation.
export function SessionRowCallMark({
  call,
}: {
  call: SessionRowCall;
}): React.JSX.Element {
  return (
    <View testID="session-call" className="flex-row items-center">
      {call.muted ? (
        <Icon name="voice-off" size="sm" tone="danger" />
      ) : (
        call.indicator
      )}
    </View>
  );
}

// While the Conversation connects, the status slot marks it without metadata.
export function sessionRowCallDetail(
  call: Pick<SessionRowCall, 'startedAt' | 'muted' | 'now'> | undefined,
): React.ReactElement | null {
  if (!call) return null;

  const { startedAt, muted, now } = call;

  if (muted) {
    return (
      <Text role="row-detail" tone="danger">
        Muted
      </Text>
    );
  }

  return startedAt === null ? null : <CallTime {...{ startedAt, now }} />;
}

// The timer ticks independently of the list.
function CallTime({
  startedAt,
  now,
}: {
  startedAt: string;
  now?: number;
}): React.JSX.Element {
  const clock = useClock(true, now);

  return (
    <ClockText role="row-detail" tone="muted" numberOfLines={1}>
      {formatCallTime(startedAt, clock)}
    </ClockText>
  );
}
