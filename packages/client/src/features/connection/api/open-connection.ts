import {
  abnormalSocketClosure,
  appPongTimeout,
  serverPongTimeout,
} from '@repo/contracts/app-web-socket';
import { browseServers } from '../discovery/browse-servers';
import {
  announcedAddresses,
  type BrowseServers,
} from '../discovery/resolve-server';
import { type Connection, createConnection } from '../stores/connection';
import { reportConnectionClose } from '../stores/connection-close-events';
import { appChannelPlatform } from './channel/channel-platform';
import {
  type ChannelPlatform,
  type ChannelTarget,
  createChannelTransport,
} from './channel/channel-transport';
import {
  isPaired,
  type PairedEndpoint,
  type ServerEndpoint,
} from './server-endpoint';
import {
  channelServerUrl,
  createTRPCClient,
  type ChannelTransport,
  type ServerClient,
} from './trpc/create-trpc-client';

export interface OpenConnection {
  client: ServerClient['client'];
  connection: Connection;
  // Present for a paired Server: the way its Blobs and Plugin assets are read, inside the channel, since no URL names them.
  fetch?: ChannelTransport['fetch'];
  close: () => Promise<void>;
}

// Where the App finds Servers on the local network, and how; one place so a test can announce a Server of its own.
interface Network {
  platform: ChannelPlatform;
  browse: BrowseServers | null;
}

// The address Pairing kept is a fallback: the Server is looked for by its key whenever the address that answered last does not (ADR-0045).
function channelOf(
  endpoint: PairedEndpoint,
  network: Network,
  onRefused: () => void,
): ChannelTransport {
  const { host, port, serverPublicKey, others } = endpoint;

  const target: ChannelTarget = {
    address: { host, port },
    others,
    serverPublicKey,
    locate: async () => announcedAddresses(serverPublicKey, network.browse),
  };

  return createChannelTransport(target, network.platform, onRefused);
}

interface Wiring {
  url: string;
  channel: ChannelTransport | undefined;
}

const wiredTo = (
  endpoint: ServerEndpoint,
  network: Network,
  connection: Connection,
): Wiring =>
  isPaired(endpoint)
    ? {
        url: channelServerUrl,
        channel: channelOf(endpoint, network, connection.refuse),
      }
    : { url: endpoint.url, channel: undefined };

const isAbnormalDrop = (code: number): boolean =>
  code === abnormalSocketClosure ||
  code === appPongTimeout.code ||
  code === serverPongTimeout.code;

const closing =
  (connection: Connection, trpc: ServerClient, stopObservingPath: () => void) =>
  async (): Promise<void> => {
    stopObservingPath();
    connection.stop();
    await trpc.close();
  };

/*
 * The App's Connection to a Server: a tRPC client whose socket opens only when the Connection allows each attempt. The Server on this Device is reached on its loopback WebSocket; a paired Server only inside the encrypted channel, with no plain-HTTP route left to fall back to (ADR-0045).
 */
export const openConnection = (
  endpoint: ServerEndpoint,
  platform: ChannelPlatform = appChannelPlatform,
  browse: BrowseServers | null = browseServers,
): OpenConnection => openOver(endpoint, { platform, browse });

interface ConnectionHooks {
  resetRoute?: () => void;
  probeSocket?: () => void;
}

function openOver(endpoint: ServerEndpoint, network: Network): OpenConnection {
  const hooks: ConnectionHooks = {};

  const connection = createConnection({
    onNetworkChange: () => {
      hooks.resetRoute?.();
      hooks.probeSocket?.();
    },
  });

  const wired = wiredTo(endpoint, network, connection);
  hooks.resetRoute = wired.channel?.resetRoute;

  const trpc = createTRPCClient(wired.url, connection.nextAttempt, {
    channel: wired.channel,
    onProbe: (probe) => {
      hooks.probeSocket = probe;
    },
    onClose: (event) => {
      if (isAbnormalDrop(event.code)) hooks.resetRoute?.();
      reportConnectionClose(connection, event);
    },
  });

  const stopObservingPath =
    network.platform.nativeChannel?.onNetworkPathChange(() =>
      connection.networkChanged(),
    ) ?? ((): void => {});

  connection.watch(trpc.webSocketClient.connectionState);

  return {
    client: trpc.client,
    connection,
    fetch: wired.channel?.media,
    close: closing(connection, trpc, stopObservingPath),
  };
}
