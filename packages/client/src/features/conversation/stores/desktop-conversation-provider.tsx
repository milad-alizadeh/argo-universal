import type { Conversation, ConversationStatus } from '@repo/contracts';
import { useMutation } from '@tanstack/react-query';
import { useKeepAwake } from 'expo-keep-awake';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useConnectionState, useTRPC } from '#features/connection';
import {
  ServerConnectionsContext,
  useAppServers,
  useServerScopeComponent,
} from '#features/servers';
import { ConversationFrameContext } from '#lib/product/conversation-frame-context';
import { useServerScope } from '#lib/product/server-scope';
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
import { appConversation } from './app-conversation';
import {
  browserCarriesAudio,
  browserConversationEnvironment,
} from './browser-conversation-environment';
import {
  ConversationConnectionProvider,
  PinConversationServerContext,
} from './conversation-connection-context';
import { useConversationDeviceChoice } from './conversation-device-choice';
import {
  ConversationLiveActivity,
  type ConversationLiveActivityProps,
} from './conversation-live-activity';
import { phoneConversationEnvironment } from './phone-conversation-environment';
import {
  placedConversation,
  usePlacedConversation,
  usePlacedSession,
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
  onIdle?: (serverId: string) => void;
  onHangUp?: (conversation: Conversation) => void;
  // Ends the Server's call as failed, with this as the Notice, when its voice never connected.
  onUnreached?: (conversation: Conversation, failure: string) => void;
}

function useAppActive(): boolean {
  return useSyncExternalStore(observeAppState, appIsActive, appIsActive);
}

function useFrameSignal(connection: ConversationConnection): {
  active: boolean;
  level: () => number;
} {
  const placing = usePlacedConversation();
  const failed = useFailedConversation(connection);
  const answered = useAnsweredConversation(connection);
  const active = (answered !== undefined && !failed) || placing !== null;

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

  const call = status.conversation;
  const answered = useAnsweredConversation(connection);
  const owned = call?.conversationId === answered && !failed ? call : null;
  const placing = usePlacedSession(serverId);

  useEffect(() => {
    if (!answered && !placing && !follower.recovering()) onIdle?.(serverId);
  }, [answered, placing, follower, onIdle, serverId, status]);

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

// The host, following the Server's call from the root of the App.
function ServerConversationHost({
  connection,
  desktop,
  onIdle,
}: {
  connection: ConversationConnection;
  desktop: boolean;
  onIdle: NonNullable<HostProps['onIdle']>;
}): JSX.Element {
  const status = useServerConversationStatus();
  const online = useConnectionState() === 'open';
  const reopen = useStartCall(connection);
  useConversationDiagnostics(connection);
  const hangUp = useMutation(
    useTRPC().conversation.end.mutationOptions({ networkMode: 'always' }),
  );

  return (
    <>
      <ConversationConnectionHost
        connection={connection}
        status={status}
        online={online}
        reopen={reopen}
        onIdle={onIdle}
        onHangUp={({ sessionId, conversationId }) =>
          hangUp.mutate({ sessionId, conversationId })
        }
        onUnreached={({ sessionId, conversationId }, failure) =>
          hangUp.mutate({ sessionId, conversationId, failure })
        }
      />
      {desktop && <FollowsDeviceChoice connection={connection} />}
    </>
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

export function DesktopConversationProvider({
  desktop,
  children,
}: Props): JSX.Element {
  const [connection] = useState(() => connectionFor(desktop));
  const [pinnedServer, pinServer] = useState<string>();
  const { servers, lookingAt } = useAppServers();
  const connections = useContext(ServerConnectionsContext);
  const Scope = useServerScopeComponent();
  const pinned = servers.some(({ id }) => id === pinnedServer);
  const serverId = pinned ? pinnedServer : lookingAt;
  const releasePin = useCallback((id: string) => {
    pinServer((current) => (current === id ? undefined : current));
  }, []);

  useEffect(() => {
    if (pinned || pinnedServer === undefined) return;

    const placement = placedConversation.read();
    if (placement?.serverId === pinnedServer)
      placedConversation.release(pinnedServer, placement.sessionId);

    if (connection) {
      appConversation.forgetConnection(connection);
      connection.close();
    }

    releasePin(pinnedServer);
  }, [connection, pinned, pinnedServer, releasePin]);

  return (
    <PinConversationServerContext value={pinServer}>
      <ConversationConnectionProvider value={connection}>
        {connection && Scope && serverId && connections.has(serverId) && (
          <Scope serverId={serverId} key={serverId}>
            <ServerConversationHost
              connection={connection}
              desktop={desktop}
              onIdle={releasePin}
            />
          </Scope>
        )}
        {connection ? (
          <ConversationFrame connection={connection}>
            {children}
          </ConversationFrame>
        ) : (
          children
        )}
      </ConversationConnectionProvider>
    </PinConversationServerContext>
  );
}
