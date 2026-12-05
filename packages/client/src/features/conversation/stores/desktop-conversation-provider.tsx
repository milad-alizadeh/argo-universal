import { useMutation } from '@tanstack/react-query';
import {
  type ComponentType,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { useConnectionState, useTRPC } from '#features/connection';
import {
  ServerConnectionsContext,
  type ServerScopeProps,
  useAppServers,
} from '#features/servers';
import { useConversationDiagnostics } from '../hooks/use-conversation-diagnostics';
import { useStartCall } from '../hooks/use-conversation-reads';
import { useServerConversationStatus } from '../hooks/use-conversation-status';
import { useReportedConversationDevices } from '../hooks/use-reported-conversation-devices';
import type { ConversationConnection } from '../types/conversation-connection';
import { appConversation } from './app-conversation';
import {
  browserCarriesAudio,
  browserConversationEnvironment,
} from './browser-conversation-environment';
import {
  ConversationConnectionProvider,
  PinConversationServerContext,
} from './conversation-connection-context';
import {
  ConversationConnectionHost,
  ConversationFrame,
} from './conversation-connection-host';
import { useConversationDeviceChoice } from './conversation-device-choice';
import { phoneConversationEnvironment } from './phone-conversation-environment';
import { placedConversation } from './placed-conversation';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

// Desktop and supported native Apps carry Conversation audio through their respective environments.
function connectionFor(desktop: boolean): ConversationConnection | null {
  if (desktop && browserCarriesAudio())
    return createWebRtcConversationConnection(browserConversationEnvironment);

  return phoneConversationEnvironment
    ? createWebRtcConversationConnection(phoneConversationEnvironment)
    : null;
}

// The host, following the Server's call from the root of the App.
function ServerConversationHost({
  connection,
  desktop,
  onIdle,
}: {
  connection: ConversationConnection;
  desktop: boolean;
  onIdle: (serverId: string) => void;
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

type Props = {
  desktop: boolean;
  children: ReactNode;
  ServerScope: ComponentType<ServerScopeProps>;
};

interface ConversationServerPin {
  serverId: string | null;
  pinServer: (serverId: string) => void;
  releasePin: (serverId: string) => void;
}

function useConversationServerPin(
  connection: ConversationConnection | null,
): ConversationServerPin {
  const [pinnedServer, pinServer] = useState<string | null>(null);
  const { servers, lookingAt } = useAppServers();
  const pinned = servers.some(({ id }) => id === pinnedServer);
  const serverId = pinned ? pinnedServer : lookingAt;

  const releasePin = useCallback((id: string) => {
    pinServer((current) => (current === id ? null : current));
  }, []);

  const disconnectIfRemoved = useEffectEvent((removed: string) => {
    if (servers.some(({ id }) => id === removed)) return;

    const placement = placedConversation.read();

    if (placement?.serverId === removed)
      placedConversation.release(removed, placement.sessionId);

    if (connection) {
      appConversation.forgetConnection(connection);
      connection.close();
    }
  });

  useEffect(
    () =>
      pinnedServer === null
        ? undefined
        : (): void => disconnectIfRemoved(pinnedServer),
    [pinnedServer],
  );

  if (!pinned && pinnedServer !== null) pinServer(null);

  return { serverId, pinServer, releasePin };
}

export function DesktopConversationProvider({
  desktop,
  children,
  ServerScope,
}: Props): JSX.Element {
  const [connection] = useState(() => connectionFor(desktop));
  const connections = useContext(ServerConnectionsContext);

  const { serverId, pinServer, releasePin } =
    useConversationServerPin(connection);

  return (
    <PinConversationServerContext value={pinServer}>
      <ConversationConnectionProvider value={connection}>
        {connection && serverId && connections.has(serverId) && (
          <ServerScope serverId={serverId} key={serverId}>
            <ServerConversationHost
              connection={connection}
              desktop={desktop}
              onIdle={releasePin}
            />
          </ServerScope>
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
