import {
  observedAppSocket,
  type AppSocketClose,
} from '@repo/contracts/app-web-socket';
import {
  currentPluginSurface,
  type PluginSurface,
} from '@repo/contracts/plugins/kit';
import type { AppRouter } from '@repo/engine/router';
import * as trpc from '@trpc/client';
import { bytesHex } from '../channel/bytes';
import { appChannelPlatform } from '../channel/channel-platform';
import { pluginPlatform } from './plugin-platform';

export interface ServerClient {
  client: trpc.TRPCClient<AppRouter>;
  webSocketClient: ReturnType<typeof trpc.createWSClient>;
  close: ReturnType<typeof trpc.createWSClient>['close'];
}

// An HTTP route on the Server's WebSocket address, such as tRPC at /trpc (ADR 0002).
export function serverHttpUrl(serverUrl: string, path: string): string {
  const url = new URL(path, serverUrl);
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';

  return url.toString();
}

// How tRPC reaches a paired Server: a WebSocket and a fetch that both run inside the encrypted channel, not on an address (ADR-0045).
export interface ChannelTransport {
  WebSocket: typeof WebSocket;
  fetch: typeof fetch;
  // Reads Blobs and Plugin assets on one channel it keeps, which `fetch` would open for each.
  media: typeof fetch;
  // Clears the cached winning address so the next reconnect races every known address (e.g. LAN and Tailscale) in parallel.
  resetRoute?: () => void;
}

// The address tRPC writes into a request that goes over a channel. The socket is already open to the one Server, so this names nothing.
export const channelServerUrl = 'wss://argo.channel/';

const appSurface = (): PluginSurface => currentPluginSurface(pluginPlatform());

const appInstanceBytes = 16;

interface ClientOptions {
  onClose?: (report: AppSocketClose) => void;
  onProbe?: (probe: () => void) => void;
  surface?: () => PluginSurface;
  channel?: ChannelTransport;
  keepAlive?: { intervalMs: number; pongTimeoutMs: number };
}

// A Connection that died without closing, after a Wi-Fi change for example, is noticed promptly (and via NWPathMonitor immediate probes) while 15s keepalives cut cellular radio wakeups 3x and survive brief latency spikes.
const defaultKeepAlive = { intervalMs: 15_000, pongTimeoutMs: 10_000 };

// `beforeConnect` waits out the retry delay, so foreground and Try again can cut it short.
const urlAfter =
  (serverUrl: string, beforeConnect: () => Promise<void>) =>
  async (): Promise<string> => {
    await beforeConnect();

    return serverUrl;
  };

function createWebSocketClient(
  serverUrl: string,
  beforeConnect: () => Promise<void>,
  {
    surface = appSurface,
    channel,
    keepAlive = defaultKeepAlive,
    onClose,
    onProbe,
  }: ClientOptions,
): ServerClient['webSocketClient'] {
  const appInstance = bytesHex(
    appChannelPlatform.randomBytes(appInstanceBytes),
  );

  return trpc.createWSClient({
    WebSocket: observedAppSocket(
      channel?.WebSocket ?? WebSocket,
      onClose,
      onProbe,
    ),
    url: urlAfter(serverUrl, beforeConnect),
    connectionParams: () => ({
      appInstance,
      pluginSurface: JSON.stringify(surface()),
    }),
    retryDelayMs: () => 0,
    keepAlive: { enabled: true, ...keepAlive },
  });
}

const httpLink = (
  serverUrl: string,
  channel?: ChannelTransport,
): ReturnType<typeof trpc.httpLink> =>
  trpc.httpLink({
    url: serverHttpUrl(serverUrl, '/trpc'),
    ...(channel && { fetch: channel.fetch }),
  });

function createServerClient(
  serverUrl: string,
  webSocketClient: ServerClient['webSocketClient'],
  channel?: ChannelTransport,
): ServerClient['client'] {
  return trpc.createTRPCClient<AppRouter>({
    links: [
      trpc.splitLink({
        condition: (operation) => trpc.isNonJsonSerializable(operation.input),
        true: httpLink(serverUrl, channel),
        false: trpc.wsLink<AppRouter>({ client: webSocketClient }),
      }),
    ],
  });
}

// Every tRPC call goes over one WebSocket to the Server, except a call with a file, which goes over HTTP (ADR 0002).
export function createTRPCClient(
  serverUrl: string,
  beforeConnect: () => Promise<void> = async (): Promise<void> => {},
  options: ClientOptions = {},
): ServerClient {
  const ws = createWebSocketClient(serverUrl, beforeConnect, options);
  const client = createServerClient(serverUrl, ws, options.channel);

  return { client, webSocketClient: ws, close: () => ws.close() };
}

export type ClientError = trpc.TRPCClientErrorLike<AppRouter>;
