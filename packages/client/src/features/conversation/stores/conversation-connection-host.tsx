import type { Conversation, ConversationStatus } from '@repo/contracts';
import { useKeepAwake } from 'expo-keep-awake';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  ConversationFrameContext,
  type ConversationFrameSignal,
} from '#lib/product/conversation-frame-context';
import { useServerScope } from '#lib/product/server-scope';
import type { useStartCall } from '../hooks/use-conversation-reads';
import { useEndsUnreached } from '../hooks/use-ends-unreached';
import {
  conversationLevel,
  toggleMicrophone,
  type ConversationConnection,
} from '../types/conversation-connection';
import type { ConversationMoment } from '../utils/conversation-haptics';
import { followConversation } from '../utils/follow-conversation';
import { playConversationHaptic } from './conversation-haptics';
import {
  ConversationLiveActivity,
  type ConversationLiveActivityProps,
} from './conversation-live-activity';
import {
  placedConversation,
  usePlacedConversation,
  usePlacedSession,
} from './placed-conversation';

const appIsActive = (): boolean => AppState.currentState === 'active';

function KeepConversationScreenAwake(): null {
  useKeepAwake();

  return null;
}

function observeAppState(notify: () => void): () => void {
  const subscription = AppState.addEventListener('change', notify);

  return () => subscription.remove();
}

interface HostProps {
  connection: ConversationConnection;
  // The Server's standing for the call, as `conversation.watch` gives it.
  status: ConversationStatus;
  reopen?: ReturnType<typeof useStartCall>;
  online?: boolean;
  onIdle?: (serverId: string) => void;
  onHangUp?: (conversation: Conversation) => void;
  // Ends the Server's call as failed, with this as the Notice, when its voice never connected.
  onUnreached?: (conversation: Conversation, failure: string) => void;
  // Plays a call's haptic; the phone's own, unless a test listens.
  haptic?: (moment: ConversationMoment) => void;
}

function useAppActive(): boolean {
  return useSyncExternalStore(observeAppState, appIsActive, appIsActive);
}

function useFrameSignal(
  connection: ConversationConnection,
): ConversationFrameSignal {
  const placing = usePlacedConversation();
  const failed = useFailedConversation(connection);
  const answered = useAnsweredConversation(connection);
  const muted = useMicrophoneMuted(connection);
  const active = (answered !== undefined && !failed) || placing !== null;

  return useMemo(
    () => ({
      active,
      muted,
      level: (): number => conversationLevel(connection),
    }),
    [active, muted, connection],
  );
}

function useMicrophoneMuted(connection: ConversationConnection): boolean {
  const microphoneMuted = (): boolean => connection.mutes().microphone;

  return useSyncExternalStore(
    connection.subscribe,
    microphoneMuted,
    microphoneMuted,
  );
}

function useFailedConversation(
  connection: ConversationConnection,
): string | undefined {
  return useSyncExternalStore(
    connection.subscribe,
    connection.failedConversationId,
    connection.failedConversationId,
  );
}

function useAnsweredConversation(
  connection: ConversationConnection,
): string | undefined {
  return useSyncExternalStore(
    connection.subscribe,
    connection.conversationId,
    connection.conversationId,
  );
}

/*
 * Follows and ends the call through its Server, regardless of the screen shown.
 */
export function ConversationConnectionHost({
  connection,
  status,
  reopen,
  online = true,
  onHangUp,
  onIdle,
  onUnreached,
  haptic = playConversationHaptic,
}: HostProps): JSX.Element {
  const active = useAppActive();
  const { id: serverId } = useServerScope();

  const follower = useMemo(() => followConversation(connection), [connection]);

  const failed = useFailedConversation(connection);

  useEndsUnreached({
    connection,
    serverId,
    follower,
    call: status.conversation,
    onUnreached,
    haptic,
  });

  useEffect(
    () =>
      follower.hear(status, reopen, {
        online,
        active,
        ...(failed && { failed }),
      }),
    [follower, status, reopen, online, active, failed],
  );

  const owned = useCarriedConversation({
    connection,
    status,
    failed,
    serverId,
    follower,
    onIdle,
  });

  useConnectedFeedback(owned, connection, haptic);

  return (
    <ConversationSystemControls
      connection={connection}
      owned={owned}
      active={active}
      hangUp={() => follower.hangUp()}
      onHangUp={onHangUp}
    />
  );
}

function useCarriedConversation({
  connection,
  status,
  failed,
  serverId,
  follower,
  onIdle,
}: Pick<HostProps, 'connection' | 'status' | 'onIdle'> & {
  failed: string | undefined;
  serverId: string;
  follower: ReturnType<typeof followConversation>;
}): Conversation | null {
  const answered = useAnsweredConversation(connection);
  const placing = usePlacedSession(serverId);

  useEffect(() => {
    if (!answered && !placing && !follower.recovering()) onIdle?.(serverId);
  }, [answered, placing, follower, onIdle, serverId, status]);

  const call = status.conversation;

  return call?.conversationId === answered && !failed ? call : null;
}

// The call this App carries is felt and heard once as it connects, when the person can start talking without looking.
function useConnectedFeedback(
  owned: Conversation | null,
  connection: ConversationConnection,
  haptic: (moment: ConversationMoment) => void,
): void {
  const connected =
    owned?.status === 'connected' ? owned.conversationId : undefined;

  const feel = useEffectEvent(() => {
    haptic('connected');
    connection.cueConnected();
  });

  useEffect(() => {
    if (connected) feel();
  }, [connected]);
}

export function ConversationFrame({
  connection,
  children,
}: {
  connection: ConversationConnection;
  children: ReactNode;
}): JSX.Element {
  const frame = useFrameSignal(connection);

  return (
    <ConversationFrameContext value={frame}>
      {children}
    </ConversationFrameContext>
  );
}

type CallLiveActivityProps = Pick<
  ConversationLiveActivityProps,
  'active' | 'conversationId' | 'end'
> & { connection: ConversationConnection };

// The call's Live Activity, drawing the mute the connection holds and flipping it when its mic button is pressed.
function CallLiveActivity({
  connection,
  ...call
}: CallLiveActivityProps): JSX.Element {
  const mutes = useSyncExternalStore(
    connection.subscribe,
    connection.mutes,
    connection.mutes,
  );

  return (
    <ConversationLiveActivity
      {...call}
      microphoneMuted={mutes.microphone}
      toggleMicrophone={() => toggleMicrophone(connection)}
    />
  );
}

function ConversationSystemControls({
  connection,
  owned,
  active,
  hangUp,
  onHangUp,
}: {
  connection: ConversationConnection;
  owned: Conversation | null;
  active: boolean;
  hangUp: () => void;
  onHangUp?: HostProps['onHangUp'];
}): JSX.Element {
  const { id: serverId } = useServerScope();
  const keepScreenAwake = Platform.OS === 'ios' && active && owned;

  const end = (): void => {
    if (!owned || connection.conversationId() !== owned.conversationId) return;

    placedConversation.release(serverId, owned.sessionId);
    hangUp();
    onHangUp?.(owned);
  };

  return (
    <>
      {keepScreenAwake ? <KeepConversationScreenAwake /> : null}
      {onHangUp && (
        <CallLiveActivity
          connection={connection}
          active={active}
          conversationId={owned?.conversationId}
          end={end}
        />
      )}
    </>
  );
}
