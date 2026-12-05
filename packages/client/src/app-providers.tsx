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
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, Platform } from 'react-native';
import { holdCacheOnline } from '#features/connection';
import {
  type AppServers as AppServersValue,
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
import { FrameSessionMemoryProvider } from '#lib/product/frame-session-memory';
import { FollowUpDismissalProvider } from './features/composer/stores/follow-up-dismissal';
import { PairedOperationRelay } from './features/servers/paired-operation-relay';
import { usePairedServerNames } from './features/servers/paired-server-names';
import { keepServer } from './server-cache';
import { ServerScope } from './server-scope';
import { serversStoreHooks } from './servers-store-hooks';

export interface AppProvidersProps {
  // The Server on this Device, where it runs one: the desktop app and the web App do, a phone or tablet does not.
  serverUrl?: string;
  // How a Connection to a Server is opened; a story stands in for the network here.
  openServer?: OpenServerConnection;
  // Opens Sessions once the routed tree for the shown Server has mounted.
  onShowSessions?: (reason: ServerLanding) => void;
  children: ReactNode;
}

type ServerLanding = 'switched' | 'paired-again';

/*
 * The App's Servers: a Connection to each one it holds (ADR-0022), and the Sessions, Projects and Feed of the one it
 * is looking at.
 */
export function AppProviders(props: AppProvidersProps): React.JSX.Element {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(followsAppForeground, []);

  const store = useMemo(
    () => createServersStore(props.serverUrl, serversStoreHooks(queryClient)),
    [props.serverUrl, queryClient],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <FollowUpDismissalProvider>
        <FrameSessionMemoryProvider>
          <AppServers
            store={store}
            openServer={props.openServer}
            onShowSessions={props.onShowSessions}
          >
            {props.children}
          </AppServers>
        </FrameSessionMemoryProvider>
      </FollowUpDismissalProvider>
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
  onShowSessions?: AppProvidersProps['onShowSessions'];
  children: ReactNode;
}

// What the App does once a Server it moved to has mounted its screens.
type LandingAsked =
  | { reason: ServerLanding }
  | { reason: 'open'; open: () => void };

type Landing = LandingAsked & { serverId: string };

function serversActions(
  store: Pick<ServersStore, 'getSnapshot' | 'look' | 'add' | 'remove'>,
  land: (landing: LandingAsked) => void,
): Pick<AppServersValue, 'look' | 'add' | 'remove'> {
  const lookingAt = (): string => store.getSnapshot().lookingAt;

  return {
    look: (id, options) => {
      const previous = lookingAt();

      store.look(id);

      const switched = previous !== lookingAt();

      // A switch remounts the screens, which would drop a navigation sent now, so it waits for the new ones.
      if (options?.open && !switched) options.open();
      else if (options?.open) land({ reason: 'open', open: options.open });
      else if (switched && !options?.keepPage) land({ reason: 'switched' });
    },
    add: (server) => {
      const previous = lookingAt();

      store.add(server);

      land({
        reason: previous === lookingAt() ? 'paired-again' : 'switched',
      });
    },
    remove: (id, onSameServer) => {
      const previous = lookingAt();

      store.remove(id);

      if (previous === lookingAt()) onSameServer?.();
      else if (lookingAt()) land({ reason: 'switched' });
    },
  };
}

// Every Server the App holds, each with its own Connection, and the one it is looking at.
function AppServers({
  store,
  onShowSessions,
  ...props
}: AppServersProps): React.JSX.Element {
  const servers = useServers(store);

  const [landing, setLanding] = useState<Landing>();

  const handled = useRef<typeof landing | null>(null);

  const actions = useMemo(
    () =>
      serversActions(store, (next) =>
        setLanding({ ...next, serverId: store.getSnapshot().lookingAt }),
      ),
    [store],
  );

  const connections = useAppServerConnections(
    servers,
    props.openServer,
    store.reportName,
  );

  useEffect(() => {
    if (
      !connections.has(servers.lookingAt) ||
      !landing ||
      landing.serverId !== servers.lookingAt ||
      handled.current === landing
    )
      return;

    handled.current = landing;

    if (landing.reason === 'open') landing.open();
    else onShowSessions?.(landing.reason);
  }, [connections, landing, onShowSessions, servers.lookingAt]);

  return (
    <ServersContext.Provider value={{ ...servers, ...actions }}>
      <ServerConnectionsContext.Provider value={connections}>
        <PairedOperationRelay
          servers={servers.servers}
          connections={connections}
        />
        <ServerScopeContext.Provider value={ServerScope}>
          {servers.read ? shown(servers, props.children) : null}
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

// With no Server the phone can show Pairing. A Server switch still remounts the routed tree.
const shown = (servers: ServersSnapshot, children: ReactNode): ReactNode =>
  showsServer(servers.servers, servers.lookingAt) ? (
    <ServerScope key={servers.lookingAt} serverId={servers.lookingAt}>
      {children}
    </ServerScope>
  ) : (
    children
  );
