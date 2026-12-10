import { BodyTextStyleProvider } from '@repo/kit/primitives/content/text';
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import type * as React from 'react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, Platform } from 'react-native';
import { holdCacheOnline } from '#features/connection';
import { DesktopConversationProvider } from '#features/conversation';
import { SessionAttentionProvider } from '#features/notifications';
import {
  ServerScopeContext,
  createServersStore,
  type OpenServerConnection,
  type ServerConnections,
  ServerConnectionsContext,
  ServersContext,
  type ServersSnapshot,
  type ServersStore,
  showsServer,
  useRememberConnected,
  useServerConnections,
} from '#features/servers';
import { UnarchiveFeedProvider } from '#features/sessions';
import { FrameSessionMemoryProvider } from '#lib/product/frame-session-memory';
import { FollowUpDismissalProvider } from './features/composer/stores/follow-up-dismissal';
import { PairedOperationRelay } from './features/servers/paired-operation-relay';
import { usePairedServerNames } from './features/servers/paired-server-names';
import { pauseBackgroundNotifications } from './lib/product/background-notifications';
import { keepServer } from './server-cache';
import { ServerScope } from './server-scope';
import { serversStoreHooks } from './servers-store-hooks';

export interface AppProvidersProps {
  // The Server on this Device, where it runs one: the desktop app and the web App do, a phone or tablet does not.
  serverUrl?: string;
  // How a Connection to a Server is opened; a story stands in for the network here.
  openServer?: OpenServerConnection;
  conversation?: { desktop: boolean };
  children: ReactNode;
}

/*
 * The App's Servers: a Connection to each one it holds (ADR-0022), and the Sessions, Projects and Feed of the one it
 * is looking at.
 */
export function AppProviders(props: AppProvidersProps): React.JSX.Element {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(followsAppForeground, []);
  useEffect(pauseBackgroundNotifications, []);

  const store = useMemo(
    () => createServersStore(props.serverUrl, serversStoreHooks(queryClient)),
    [props.serverUrl, queryClient],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <BodyTextStyleProvider>
        <FollowUpDismissalProvider>
          <FrameSessionMemoryProvider>
            <UnarchiveFeedProvider>
              <AppServers
                store={store}
                openServer={props.openServer}
                conversation={props.conversation}
              >
                {props.children}
              </AppServers>
            </UnarchiveFeedProvider>
          </FrameSessionMemoryProvider>
        </FollowUpDismissalProvider>
      </BodyTextStyleProvider>
    </QueryClientProvider>
  );
}

// On native, the App's foreground state supplies the focus signal for the App's cache.
function followsAppForeground(): (() => void) | undefined {
  if (Platform.OS === 'web') return undefined;

  const subscription = AppState.addEventListener('change', (state) => {
    focusManager.setFocused(state === 'active');
  });

  return () => subscription.remove();
}

// Flush pending writes before a phone can be stopped in the background.
function keepServerOnDevice(
  queryClient: QueryClient,
  serverId: string,
): () => void {
  const device = keepServer(queryClient, serverId);

  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') device.flush();
  });

  return (): void => {
    subscription.remove();
    device.stop();
  };
}

const useServers = (store: ServersStore): ServersSnapshot =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

interface AppServersProps {
  store: ServersStore;
  openServer?: OpenServerConnection;
  conversation?: { desktop: boolean };
  children: ReactNode;
}

// Every Server the App holds, each with its own Connection, and the one it is looking at.
function AppServers({ store, ...props }: AppServersProps): React.JSX.Element {
  const servers = useServers(store);

  const connections = useAppServerConnections(
    servers,
    props.openServer,
    store.reportName,
  );

  const frame = servers.read
    ? shown(servers, connections, props.children)
    : null;

  return (
    <ServersContext.Provider
      value={{
        ...servers,
        look: store.look,
        add: store.add,
        remove: store.remove,
      }}
    >
      <ServerConnectionsContext.Provider value={connections}>
        <PairedOperationRelay
          servers={servers.servers}
          connections={connections}
        />
        <ServerScopeContext.Provider value={ServerScope}>
          <SessionAttentionProvider>
            {props.conversation ? (
              <DesktopConversationProvider
                desktop={props.conversation.desktop}
                ServerScope={ServerScope}
              >
                {frame}
              </DesktopConversationProvider>
            ) : (
              frame
            )}
          </SessionAttentionProvider>
        </ServerScopeContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}

function useAppServerConnections(
  servers: ServersSnapshot,
  openServer: OpenServerConnection | undefined,
  reportName: ServersStore['reportName'],
): ServerConnections {
  const queryClient = useQueryClient();

  const keep = useCallback(
    (serverId: string) => keepServerOnDevice(queryClient, serverId),
    [queryClient],
  );

  const connections = useServerConnections(servers.servers, openServer, keep);

  const lookedAt = connections.get(servers.lookingAt);

  useRememberConnected(connections);
  usePairedServerNames(connections, reportName);

  // The looked-at Server alone drives TanStack's global online flag.
  useEffect(
    () => (lookedAt ? holdCacheOnline(lookedAt.connection) : undefined),
    [lookedAt],
  );

  return connections;
}

// Pairing a Server publishes it before its Connection. Keep drawing through a held Server until then.
function shown(
  { servers, lookingAt }: ServersSnapshot,
  connections: ServerConnections,
  children: ReactNode,
): ReactNode {
  if (!showsServer(servers, lookingAt)) return children;

  const serverId = connections.has(lookingAt)
    ? lookingAt
    : (servers.find(({ id }) => connections.has(id))?.id ?? lookingAt);

  return <ServerScope serverId={serverId}>{children}</ServerScope>;
}
