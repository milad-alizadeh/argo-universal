import type { ConversationStatus } from '@repo/contracts';
import { useKeepAwake } from 'expo-keep-awake';
import {
  useEffect,
  useMemo,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useConnectionState } from '#features/connection';
import { useShowsServer } from '#features/servers';
import { useStartCall } from '../hooks/use-conversation-reads';
import { useServerConversationStatus } from '../hooks/use-conversation-status';
import { useReportedConversationDevices } from '../hooks/use-reported-conversation-devices';
import type { ConversationConnection } from '../types/conversation-connection';
import { followConversation } from '../utils/follow-conversation';
import {
  browserCarriesAudio,
  browserConversationEnvironment,
} from './browser-conversation-environment';
import { ConversationConnectionProvider } from './conversation-connection-context';
import { useConversationDeviceChoice } from './conversation-device-choice';
import { phoneConversationEnvironment } from './phone-conversation-environment';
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
  children: ReactNode;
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
  children,
}: HostProps): JSX.Element {
  const active = useSyncExternalStore(
    observeAppState,
    appIsActive,
    appIsActive,
  );

  const hear = useMemo(() => followConversation(connection), [connection]);

  const failed = useSyncExternalStore(
    connection.subscribe,
    connection.failedConversationId,
    connection.failedConversationId,
  );

  const answered = useSyncExternalStore(
    connection.subscribe,
    connection.conversationId,
    connection.conversationId,
  );

  const keepScreenAwake =
    Platform.OS === 'ios' &&
    active &&
    answered !== undefined &&
    status.conversation?.conversationId === answered &&
    !failed;

  useEffect(
    () =>
      hear(status, reopen, {
        online,
        active,
        ...(failed && { failed }),
      }),
    [hear, status, reopen, online, active, failed],
  );

  return (
    <ConversationConnectionProvider value={connection}>
      {keepScreenAwake ? <KeepConversationScreenAwake /> : null}
      {children}
    </ConversationConnectionProvider>
  );
}

// The host, following the Server's call from the root of the App.
function ServerConversationHost({
  connection,
  children,
}: Pick<HostProps, 'connection' | 'children'>): JSX.Element {
  const reopen = useStartCall(connection);

  return (
    <ConversationConnectionHost
      connection={connection}
      status={useServerConversationStatus()}
      online={useConnectionState() === 'open'}
      reopen={reopen}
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

function Hosted(props: {
  connection: ConversationConnection;
  desktop: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <ServerConversationHost connection={props.connection}>
      {props.desktop ? (
        <FollowsDeviceChoice connection={props.connection} />
      ) : null}
      {props.children}
    </ServerConversationHost>
  );
}

export function DesktopConversationProvider({
  desktop,
  children,
}: Props): JSX.Element {
  const connection = useMemo(() => connectionFor(desktop), [desktop]);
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
