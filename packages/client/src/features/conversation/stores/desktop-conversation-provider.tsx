import type { Conversation, ConversationStatus } from '@repo/contracts';
import { useMutation } from '@tanstack/react-query';
import { useKeepAwake } from 'expo-keep-awake';
import {
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useConnectionState, useTRPC } from '#features/connection';
import { useShowsServer } from '#features/servers';
import { ConversationBackground } from '#lib/product/conversation-background';
import { useStartCall } from '../hooks/use-conversation-reads';
import { useServerConversationStatus } from '../hooks/use-conversation-status';
import { useReportedConversationDevices } from '../hooks/use-reported-conversation-devices';
import {
  conversationLevel,
  type ConversationConnection,
} from '../types/conversation-connection';
import { followConversation } from '../utils/follow-conversation';
import {
  browserCarriesAudio,
  browserConversationEnvironment,
} from './browser-conversation-environment';
import { ConversationConnectionProvider } from './conversation-connection-context';
import { useConversationDeviceChoice } from './conversation-device-choice';
import { ConversationLiveActivity } from './conversation-live-activity';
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

export const unreachedFailure =
  'The voice could not connect from this network, which may block calls. Try another Wi-Fi network or mobile data.';

// Retrying from the same network would fail the same way, so the call ends with a Notice saying why.
function useEndsUnreached({
  connection,
  follower,
  call,
  onUnreached,
}: {
  connection: ConversationConnection;
  follower: ReturnType<typeof followConversation>;
  call: Conversation | null;
  onUnreached: HostProps['onUnreached'];
}): void {
  const unreached = useSyncExternalStore(
    connection.subscribe,
    connection.unreachedConversationId,
    connection.unreachedConversationId,
  );

  useEffect(() => {
    if (!call || call.conversationId !== unreached) return;

    placedConversation.release(call.sessionId);
    follower.hangUp();
    onUnreached?.(call, unreachedFailure);
  }, [follower, call, unreached, onUnreached]);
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
  const active = useSyncExternalStore(
    observeAppState,
    appIsActive,
    appIsActive,
  );

  const follower = useMemo(() => followConversation(connection), [connection]);

  const failed = useSyncExternalStore(
    connection.subscribe,
    connection.failedConversationId,
    connection.failedConversationId,
  );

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

  return (
    <ConversationConnectionProvider value={connection}>
      <ConversationSystemControls
        connection={connection}
        conversation={status.conversation}
        active={active}
        failed={failed}
        hangUp={() => follower.hangUp()}
        onHangUp={onHangUp}
      />
      {children}
    </ConversationConnectionProvider>
  );
}

function ConversationSystemControls({
  connection,
  conversation,
  active,
  failed,
  hangUp,
  onHangUp,
}: {
  connection: ConversationConnection;
  conversation: Conversation | null;
  active: boolean;
  failed: string | undefined;
  hangUp: () => void;
  onHangUp?: HostProps['onHangUp'];
}): JSX.Element {
  const answered = useSyncExternalStore(
    connection.subscribe,
    connection.conversationId,
    connection.conversationId,
  );

  const owned =
    conversation && conversation.conversationId === answered && !failed
      ? conversation
      : null;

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
        <ConversationLiveActivity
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

function DesktopBackground({
  connection,
  status,
  children,
}: Pick<HostProps, 'status' | 'children'> & {
  connection: ConversationConnection | null;
}): JSX.Element {
  const placing = usePlacedConversation();
  const level = useCallback(() => conversationLevel(connection), [connection]);

  return (
    <ConversationBackground
      active={status.conversation !== null || placing !== null}
      level={level}
    >
      {children}
    </ConversationBackground>
  );
}

function Hosted({
  connection,
  desktop,
  children,
}: Props & {
  connection: ConversationConnection | null;
}): JSX.Element {
  const status = useServerConversationStatus();

  const content =
    Platform.OS === 'web' ? (
      <DesktopBackground connection={connection} status={status}>
        {children}
      </DesktopBackground>
    ) : (
      children
    );

  return connection ? (
    <ServerConversationHost connection={connection} status={status}>
      {desktop && <FollowsDeviceChoice connection={connection} />}
      {content}
    </ServerConversationHost>
  ) : (
    <ConversationConnectionProvider value={null}>
      {content}
    </ConversationConnectionProvider>
  );
}

export function DesktopConversationProvider({
  desktop,
  children,
}: Props): JSX.Element {
  const connection = useMemo(() => connectionFor(desktop), [desktop]);
  // The Server's call is read over a Server's Connection; a Device holding none, as a clean install is, has no call to follow.
  const showsServer = useShowsServer();

  return showsServer && (connection || Platform.OS === 'web') ? (
    <Hosted connection={connection} desktop={desktop}>
      {children}
    </Hosted>
  ) : (
    <ConversationConnectionProvider value={null}>
      {children}
    </ConversationConnectionProvider>
  );
}
