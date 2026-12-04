import type * as React from 'react';
import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import {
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
import { PairedOperationRelay } from './features/servers/paired-operation-relay';
import { usePairedServerNames } from './features/servers/paired-server-names';
import { AnotherServer, LookedAtServer } from './looked-at-server';
import { serversStoreHooks } from './servers-store-hooks';

export interface AppProvidersProps {
  // The Server on this Device, where it runs one: the desktop app and the web App do, a phone or tablet does not.
  serverUrl?: string;
  // How a Connection to a Server is opened; a story stands in for the network here.
  openServer?: OpenServerConnection;
  children: ReactNode;
}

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
    <AppServers store={store} openServer={props.openServer}>
      {props.children}
    </AppServers>
  );
}

const useServers = (store: ServersStore): ServersSnapshot =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

interface AppServersProps {
  store: ServersStore;
  openServer?: OpenServerConnection;
  children: ReactNode;
}

const serversActions = (
  store: ServersStore,
): Pick<ServersStore, 'look' | 'add' | 'remove'> => ({
  look: store.look,
  add: store.add,
  remove: store.remove,
});

// Every Server the App holds, each with its own Connection, and the one it is looking at.
function AppServers({ store, ...props }: AppServersProps): React.JSX.Element {
  const servers = useServers(store);
  const connections = useServerConnections(servers.servers, props.openServer);

  useRememberConnected(connections);
  usePairedServerNames(connections, store.reportName);

  return (
    <ServersContext.Provider value={{ ...servers, ...serversActions(store) }}>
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
