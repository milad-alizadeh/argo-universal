import type { Conversation, ConversationStatus } from '@repo/contracts';
import { useMutation } from '@tanstack/react-query';
import { useKeepAwake } from 'expo-keep-awake';
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useConnectionState, useTRPC } from '#features/connection';
import { useShowsServer } from '#features/servers';
import { ConversationFrameContext } from '#lib/product/conversation-frame-context';
import { useConversationDiagnostics } from '../hooks/use-conversation-diagnostics';
import { useStartCall } from '../hooks/use-conversation-reads';
import { useServerConversationStatus } from '../hooks/use-conversation-status';
import { useEndsUnreached } from '../hooks/use-ends-unreached';
import { useReportedConversationDevices } from '../hooks/use-reported-conversation-devices';
import {
  conversationLevel,
  toggleMicrophone,
  type ConversationConnection,
} from '../types/conversation-connection';
import { followConversation } from '../utils/follow-conversation';
import {
  browserCarriesAudio,
  browserConversationEnvironment,
} from './browser-conversation-environment';
import { ConversationConnectionProvider } from './conversation-connection-context';
import { useConversationDeviceChoice } from './conversation-device-choice';
import {
  ConversationLiveActivity,
  type ConversationLiveActivityProps,
} from './conversation-live-activity';
import { phoneConversationEnvironment } from './phone-conversation-environment';
import {
  placedConversation,
  usePlacedConversation,
} from './placed-conversation';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

// Desktop and supported native Apps carry Conversation audio through their respective environments.
function connectionFor(desktop: boolean): ConversationConnection | null {
  if (desktop && browserCarriesAudio())
    return createWebRtcConversationConnection(browserConversationEnvironment);

  return phoneConversationEnvironment
    ? createWebRtcConversationConnection(phoneConversationEnvironment)
    : null;
}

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
  onHangUp?: (conversation: Conversation) => void;
  // Ends the Server's call as failed, with this as the Notice, when its voice never connected.
  onUnreached?: (conversation: Conversation, failure: string) => void;
  children: ReactNode;
}

function useAppActive(): boolean {
  return useSyncExternalStore(observeAppState, appIsActive, appIsActive);
}

function useFrameSignal(
  carrying: boolean,
  connection: ConversationConnection,
): { active: boolean; level: () => number } {
  const placing = usePlacedConversation();
  const active = carrying || placing !== null;

  return useMemo(
    () => ({ active, level: (): number => conversationLevel(connection) }),
    [active, connection],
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

function useCarriedConversation(
  connection: ConversationConnection,
  conversation: Conversation | null,
  failed: string | undefined,
): Conversation | null {
  const answered = useSyncExternalStore(
    connection.subscribe,
    connection.conversationId,
    connection.conversationId,
  );

  return conversation && conversation.conversationId === answered && !failed
    ? conversation
    : null;
}

/*
 * The App's voice connection, given to every screen and closed when the Server's call ends, whatever screen is shown.
 * Pages read it; none decides its lifetime.
 */
export function ConversationConnectionHost({
  connection,
  status,
  reopen,
  online = true,
  onHangUp,
  onUnreached,
  children,
}: HostProps): JSX.Element {
  const active = useAppActive();

  const follower = useMemo(() => followConversation(connection), [connection]);

  const failed = useFailedConversation(connection);

  useEndsUnreached({
    connection,
    follower,
    call: status.conversation,
    onUnreached,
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

  const carried = useCarriedConversation(
    connection,
    status.conversation,
    failed,
  );

  const frame = useFrameSignal(carried !== null, connection);

  return (
    <ConversationConnectionProvider value={connection}>
      <ConversationFrameContext value={frame}>
        <ConversationSystemControls
          connection={connection}
          owned={carried}
          active={active}
          hangUp={() => follower.hangUp()}
          onHangUp={onHangUp}
        />
        {children}
      </ConversationFrameContext>
    </ConversationConnectionProvider>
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
  const keepScreenAwake = Platform.OS === 'ios' && active && owned;

  const end = (): void => {
    if (!owned || connection.conversationId() !== owned.conversationId) return;

    placedConversation.release(owned.sessionId);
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

// The host, following the Server's call from the root of the App.
function ServerConversationHost({
  connection,
  status,
  children,
}: Pick<HostProps, 'connection' | 'status' | 'children'>): JSX.Element {
  const reopen = useStartCall(connection);
  useConversationDiagnostics(connection);
  const hangUp = useMutation(useTRPC().conversation.end.mutationOptions());

  return (
    <ConversationConnectionHost
      connection={connection}
      status={status}
      online={useConnectionState() === 'open'}
      reopen={reopen}
      onHangUp={({ sessionId, conversationId }) =>
        hangUp.mutate({ sessionId, conversationId })
      }
      onUnreached={({ sessionId, conversationId }, failure) =>
        hangUp.mutate({ sessionId, conversationId, failure })
      }
    >
      {children}
    </ConversationConnectionHost>
  );
}

// Hands the connection this Device's chosen microphone and speaker, at start and whenever Settings or the Server changes them.
function FollowsDeviceChoice({
  connection,
}: {
  connection: ConversationConnection;
}): null {
  const { choice } = useConversationDeviceChoice();

  useReportedConversationDevices();
  useEffect(() => void connection.chooseDevices(choice), [connection, choice]);

  return null;
}

type Props = { desktop: boolean; children: ReactNode };

function Hosted({
  connection,
  desktop,
  children,
}: Props & { connection: ConversationConnection }): JSX.Element {
  return (
    <ServerConversationHost
      connection={connection}
      status={useServerConversationStatus()}
    >
      {desktop && <FollowsDeviceChoice connection={connection} />}
      {children}
    </ServerConversationHost>
  );
}

export function DesktopConversationProvider({
  desktop,
  children,
}: Props): JSX.Element {
  // Keep the peer for the lifetime of the App, including Fast Refresh during a call.
  const [connection] = useState(() => connectionFor(desktop));
  // The Server's call is read over a Server's Connection; a Device holding none, as a clean install is, has no call to follow.
  const showsServer = useShowsServer();

  return connection && showsServer ? (
    <Hosted connection={connection} desktop={desktop}>
      {children}
    </Hosted>
  ) : (
    <ConversationConnectionProvider value={null}>
      {children}
    </ConversationConnectionProvider>
  );
}
