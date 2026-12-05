import type * as React from 'react';
import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  type AppServers as AppServersValue,
  AnotherServerContext,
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
import { AnotherServer, LookedAtServer } from './looked-at-server';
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
  const store = useMemo(
    () => createServersStore(props.serverUrl, serversStoreHooks),
    [props.serverUrl],
  );

  return (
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
  );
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

  const connections = useServerConnections(servers.servers, props.openServer);
  const ready = connections.has(servers.lookingAt);

  useRememberConnected(connections);
  usePairedServerNames(connections, store.reportName);

  useEffect(() => {
    if (
      !ready ||
      !landing ||
      landing.serverId !== servers.lookingAt ||
      handled.current === landing
    )
      return;

    handled.current = landing;

    if (landing.reason === 'open') landing.open();
    else onShowSessions?.(landing.reason);
  }, [ready, landing, onShowSessions, servers.lookingAt]);

  return (
    <ServersContext.Provider value={{ ...servers, ...actions }}>
      <ServerConnectionsContext.Provider value={connections}>
        <PairedOperationRelay
          servers={servers.servers}
          connections={connections}
        />
        <AnotherServerContext.Provider value={AnotherServer}>
          {servers.read ? shown({ servers, connections, ...props }) : null}
        </AnotherServerContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}

interface LookedAtProps {
  servers: ServersSnapshot;
  connections: ServerConnections;
  children: ReactNode;
}

// A phone that holds no Server draws its screens with no Connection under them, so the router can show Pairing.
const shown = (props: LookedAtProps): ReactNode =>
  showsServer(props.servers.servers, props.servers.lookingAt)
    ? lookedAtServer(props)
    : props.children;

/*
 * Looking at another Server starts its screens again on a QueryClient of its own — a new key, so a new client — and
 * no answer from one Server is ever shown for another; the Connections themselves stay open either way. Nothing is
 * drawn until the kept list has been read, so the App opens on the Server it was last looking at rather than showing
 * its own Server's Sessions and moving off them.
 */
const lookedAtServer = ({
  servers,
  connections,
  children,
}: LookedAtProps): React.JSX.Element => (
  <LookedAtServer
    key={servers.lookingAt}
    {...servers}
    connections={connections}
  >
    {children}
  </LookedAtServer>
);
