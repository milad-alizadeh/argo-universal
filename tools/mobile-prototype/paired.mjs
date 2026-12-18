import {
  installAnnouncements,
  installMotion,
  confirmConnection,
  installState,
  trackConnection,
} from './lifecycle/bridge.mjs';
import { device } from './local-device.mjs';
import { phone } from './settings.mjs';

export function install({ React, bindings, load, client, query }) {
  const net = load('./.local/network.cjs');
  const transport = React.createContext(null);
  bind({ net, React, bindings, transport });
  const { context, store } = provide({ React, bindings, client, load });

  return routes({
    ...phone({ React, bindings, load, client }),
    net,
    React,
    bindings,
    context,
    store,
    load,
    client,
    transport,
    query,
  });
}

function bind({ net, React, bindings, transport }) {
  const adapters = overlay(React);
  const storage = device(net);

  // Compose mode draws the kit's own Android alert.
  if (process.env.PROBE_COMPOSE === '1')
    delete adapters['@repo/kit/primitives/overlays/alert'];

  Object.assign(bindings, adapters, {
    '@repo/contracts': net.contracts,
    '@react-native-async-storage/async-storage': storage,
    '#features/connection': {
      // The isolated host has no discovery service. A typed loopback
      // address bypasses discovery and still runs the actual key exchange.
      browseServers: null,
      bonjourDeclared: () => false,
      pairWithServer: net.pairWithServer,
      requestServerKey: net.requestServerKey,
      useTRPC: () => React.useContext(transport),
    },
  });
  bindings['react-native'].AppState = installState();

  if (process.env.PROBE_FIRST_SCREEN !== '1')
    installMotion(bindings['react-native'].AccessibilityInfo);

  if (process.env.PROBE_PERMISSION_SERVICE === '1')
    bindings['react-native'].AccessibilityInfo.announceForAccessibility =
      installAnnouncements();
  delete bindings['./pair-outcome'];
  delete bindings['./use-auto-compact'];
}

function provide({ React, bindings, client, load }) {
  const base = client + '/features/servers/';
  const context = load(base + 'servers-context');
  const store = load(base + 'servers-store').createServersStore();
  bindings['#features/servers'] = {
    ...context,
    ...load(base + 'pairing/use-pair-server'),
  };
  bindings['#features/agents'] = load(
    client + '/features/agents/hooks/use-suggestion-models',
  );
  Object.assign(bindings['#lib/product/server-scope'], {
    useServerScope: () => context.useAppServers().servers[0],
    useServerPaired: () => true,
  });
  bindings['@repo/client'].useShowsServer = context.useShowsServer;
  const providers = bindings['@repo/client'].AppProviders;
  bindings['@repo/client'].AppProviders = ({ children }) => {
    const snapshot = React.useSyncExternalStore(
      store.subscribe,
      store.getSnapshot,
    );

    if (!snapshot.read) return null;

    return React.createElement(
      providers,
      null,
      React.createElement(
        context.ServersContext,
        { value: { ...snapshot, add: store.add } },
        children,
      ),
    );
  };

  return { context, store };
}

function connectionHook({ React, client, load, store }) {
  const { usePairedServerNames } = load(
    client + '/features/servers/paired-server-names',
  );

  // The one open Connection, as the app's own list of them has it.
  return function useConnections(server, session) {
    const connections = React.useMemo(
      () => new Map(session ? [[server.id, session.open]] : []),
      [server.id, session],
    );

    usePairedServerNames(connections, store.reportName);

    return connections;
  };
}

function routes(options) {
  const { ConnectionContext, Settings, net, React, context } = options;
  const { store, load, client, transport, query } = options;
  const h = React.createElement;

  const { useNotificationForeground } = load(
    client + '/features/notifications/use-foreground',
  );

  const { ServerConnectionsContext } = load(
    client + '/features/servers/server-connections',
  );

  const useConnections = connectionHook({ React, client, load, store });

  return function Paired({ route }) {
    const server = context.useAppServers().servers[0];
    const [session, ready] = React.useState(null);
    const connections = useConnections(server, session);
    const foreground = useNotificationForeground();
    React.useLayoutEffect(() => trackConnection(session), [session]);
    React.useEffect(() => {
      if (session) session.signal(foreground);
    }, [session, foreground]);

    const {
      id,
      channel: { host, port },
    } = server;

    React.useEffect(
      () => authenticate({ net, id, host, port, query, ready }),
      [id, host, port],
    );

    if (!session) {
      if (process.env.PROBE_COMPOSE !== '1')
        return h('Text', null, 'Connecting…');
      // Keep the host's transient connection message in the Activity too.
      const { Text } = options.bindings['@repo/kit/primitives/content/text'];
      return h('View', { style: [{ flex: 1 }] }, h(Text, null, 'Connecting…'));
    }

    return h(
      transport,
      { value: session.rpc },
      h(
        ConnectionContext,
        { value: session.connection },
        h(
          ServerConnectionsContext,
          { value: connections },
          h(Settings, { route }),
        ),
      ),
    );
  };
}

function authenticate({ net, id, host, port, query, ready }) {
  const socket = net.openConnection(
    {
      host,
      port,
      serverPublicKey: id,
    },
    net.appChannelPlatform,
    null,
  );

  const client = socket.client;
  let active = true;
  client.system.info.query().then(async (info) => {
    if (!active) return;
    console.error('source encrypted system.info', info.version);

    const rpc = net.createTRPCOptionsProxy({
      client,
      queryClient: query,
      keyPrefix: id,
    });

    // Include the three isolated Server answers in the first actionable frame.
    await Promise.all(
      [rpc.project.list, rpc.agent.list, rpc.plugin.list].map((endpoint) =>
        query.ensureQueryData(endpoint.queryOptions()),
      ),
    );

    if (!active) return;
    ready({
      connection: socket.connection,
      open: socket,
      rpc,
      signal: connectionSignal(net, socket),
    });
  });

  return () => {
    active = false;
    void socket.close();
  };
}

function connectionSignal(net, socket) {
  let returning = false;

  return async (foreground) => {
    net.signalAppForeground([socket.connection], foreground, 'ios');
    console.error(
      'source Argo foreground',
      foreground,
      socket.connection.state(),
    );

    if (foreground && returning) {
      await socket.client.system.info.query();
      console.error(
        'source encrypted resume system.info',
        socket.connection.state(),
      );
    }

    returning = !foreground;
    confirmConnection(foreground);
  };
}

function overlay(React) {
  const h = React.createElement;

  return {
    '@repo/kit/error-toast': { errorToast: (_, error) => error },
    '@repo/kit/primitives/overlays/toast': {
      useErrorToast: (error) => {
        if (error) throw error;
      },
      showToast: ({ title }) => console.error(title),
    },
    '@repo/kit/primitives/overlays/alert': {
      Alert: ({ title, message }) =>
        h('Message', { title, description: message }),
    },
    '@repo/kit/primitives/scaffolds/pairing-sheet': {
      PairingSheet: ({ title, description }) =>
        h('Message', { title, description }),
      CapsuleButton: 'Button',
      SheetField: 'View',
      CodeBlock: 'View',
      EvidenceCard: 'View',
    },
    '@repo/kit/native-sidebar': {
      NativeSidebarHeader: React.createContext(null),
    },
    './settings-list-theme': { showsTextSize: false, themeSection: () => null },
  };
}
