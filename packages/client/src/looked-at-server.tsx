import type { QueryClient } from '@tanstack/react-query';
import {
  focusManager,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import type * as React from 'react';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Connection, OpenConnection } from '#features/connection';
import { ConnectionContext, holdCacheOnline } from '#features/connection';
import { TRPCProvider, useTRPC } from '#features/connection';
import { FullToolOutputProvider } from '#features/feed';
import {
  type AnotherServerProps,
  type AppServer,
  type ServerConnections,
  ServerConnectionsContext,
  useAppServers,
} from '#features/servers';
import { ServerScopeProvider } from '#lib/product/server-scope';
import {
  createServerQueryClient,
  trimDevice,
  writeToDevice,
} from './server-cache';
import { ServerUrls } from './server-urls';

export interface LookedAtServerProps {
  servers: readonly AppServer[];
  lookingAt: string;
  connections: ServerConnections;
  children: ReactNode;
}

/*
 * The Sessions, Projects and Feed of the one Server the App is looking at, read over that Server's own Connection.
 * Nothing is drawn until that Connection is open for the screens to read through.
 */
export function LookedAtServer(
  props: LookedAtServerProps,
): React.JSX.Element | null {
  const [queryClient] = useState(() =>
    createServerQueryClient(props.lookingAt),
  );

  useEffect(followsAppForeground, []);
  const looked = lookedAt(props);

  if (!looked) return null;

  return (
    <ConnectionProviders {...looked} queryClient={queryClient}>
      {props.children}
    </ConnectionProviders>
  );
}

/*
 * Another Server the App holds, read beside the one it is looking at, as the Sessions list reads every Server's
 * Sessions (ADR-0022). Its own query client keeps its answers apart from the looked-at Server's. The looked-at Server
 * alone drives the cache's online flag and writes the Device copy, so this one touches neither.
 */
export function AnotherServer({
  serverId,
  children,
}: AnotherServerProps): React.JSX.Element | null {
  const [queryClient] = useState(() => createServerQueryClient(serverId));
  const held = useHeldServer(serverId);

  if (!held) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider
        trpcClient={held.connection.client}
        queryClient={queryClient}
        keyPrefix={serverId}
      >
        <ServerContexts {...held}>{children}</ServerContexts>
      </TRPCProvider>
    </QueryClientProvider>
  );
}

// A Server the App holds and the Connection it opened to it; none once the App lets it go.
function useHeldServer(serverId: string): LookedAtConnection | undefined {
  const { servers } = useAppServers();
  const connection = useContext(ServerConnectionsContext).get(serverId);
  const server = servers.find(({ id }) => id === serverId);

  return server && connection ? { server, connection } : undefined;
}

// TanStack's React Native recipe: a phone has no tab focus, so the App's foreground state stands in for it.
function followsAppForeground(): (() => void) | undefined {
  if (Platform.OS === 'web') return undefined;

  const subscription = AppState.addEventListener('change', (state) => {
    focusManager.setFocused(state === 'active');
  });

  return (): void => {
    subscription.remove();
  };
}

// A Server with somewhere to open a Connection, and the Connection opened to it.
interface LookedAtConnection {
  server: AppServer;
  connection: OpenConnection;
}

function lookedAt(props: LookedAtServerProps): LookedAtConnection | undefined {
  const server = props.servers.find(({ id }) => id === props.lookingAt);

  const connection = props.connections.get(props.lookingAt);

  return server && connection ? { server, connection } : undefined;
}

interface ServerProvidersProps extends LookedAtConnection {
  children: ReactNode;
}

interface ConnectionProvidersProps extends ServerProvidersProps {
  queryClient: QueryClient;
}

// Only this Server drives the cache's online flag, so another Server being unreachable never pauses these queries.
const useCacheOnline = (connection: Connection): void => {
  useEffect(() => holdCacheOnline(connection), [connection]);
};

function ConnectionProviders({
  queryClient,
  ...props
}: ConnectionProvidersProps): React.JSX.Element {
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider
        trpcClient={props.connection.client}
        queryClient={queryClient}
        keyPrefix={props.server.id}
      >
        <ServerProviders {...props} />
      </TRPCProvider>
    </QueryClientProvider>
  );
}

function ServerProviders(props: ServerProvidersProps): React.JSX.Element {
  const queryClient = useQueryClient();
  const trpc = useTRPC();

  // This Server's own cache on the Device: each kept query draws from it first, then is caught up by the Connection.
  useEffect(() => {
    void trimDevice({ serverId: props.server.id });
  }, [props.server.id]);

  useEffect(
    () => writesToDevice(queryClient, trpc, props.server.id),
    [queryClient, trpc, props.server.id],
  );
  useCacheOnline(props.connection.connection);

  return <ServerContexts {...props} />;
}

// A phone that goes to the background may be stopped before the cache's next write, so what is waiting is written then.
function writesToDevice(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  serverId: string,
): () => void {
  const device = writeToDevice(queryClient, trpc, { serverId });

  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') device.flush();
  });

  return (): void => {
    subscription.remove();
    device.stop();
  };
}

function ServerContexts({
  server,
  connection: { connection, fetch },
  children,
}: ServerProvidersProps): React.JSX.Element {
  return (
    <ServerScopeProvider server={server}>
      <ConnectionContext.Provider value={connection}>
        <ServerUrls server={server} read={fetch}>
          <FullToolOutputProvider>{children}</FullToolOutputProvider>
        </ServerUrls>
      </ConnectionContext.Provider>
    </ServerScopeProvider>
  );
}
