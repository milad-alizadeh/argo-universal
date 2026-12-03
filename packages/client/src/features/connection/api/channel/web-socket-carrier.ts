import { channelConnectTimeoutMs, channelUrl } from '@repo/contracts';
import type { ByteSocket, OpenSocket, UpgradeHeaders } from './byte-socket';

export { channelUrl } from '@repo/contracts';

type Message = ArrayBuffer | string;

const bytesOf = (data: Message): Uint8Array =>
  typeof data === 'string'
    ? new TextEncoder().encode(data)
    : new Uint8Array(data);

function adapter(webSocket: WebSocket): ByteSocket {
  const bytes: ByteSocket = {
    write: (data) => webSocket.send(data),
    close: () => webSocket.close(),
    onData: () => {},
    onClose: () => {},
  };

  webSocket.onmessage = (event): void => bytes.onData(bytesOf(event.data));
  webSocket.onclose = (): void => bytes.onClose();
  webSocket.onerror = (): void => bytes.onClose(new Error('channel closed'));

  return bytes;
}

type Settle = Pick<PromiseWithResolvers<ByteSocket>, 'resolve' | 'reject'>;

function giveUpAfterTimeout(
  webSocket: WebSocket,
  url: string,
  settle: Settle,
): ReturnType<typeof setTimeout> {
  return setTimeout(() => {
    webSocket.close();
    settle.reject(new Error(`No answer at ${url}`));
  }, channelConnectTimeoutMs);
}

/*
 * The channel's bytes over a WebSocket at the Server's channel path (ADR-0045). The WebSocket only carries; the Noise handshake inside it proves the Server.
 * `connect` makes the WebSocket, so a platform whose WebSocket takes upgrade headers can pass them; the browser's takes none, and the module sets its own.
 */
export const webSocketCarrierWith =
  (connect: (url: string, headers?: UpgradeHeaders) => WebSocket): OpenSocket =>
  (address, headers) => {
    const opening = Promise.withResolvers<ByteSocket>();
    const url = channelUrl(address);
    const webSocket = connect(url, headers);

    webSocket.binaryType = 'arraybuffer';
    settleWhenOpen(webSocket, url, opening);

    return opening.promise;
  };

export const openWebSocketCarrier: OpenSocket = webSocketCarrierWith(
  (url) => new WebSocket(url),
);

function settleWhenOpen(
  webSocket: WebSocket,
  url: string,
  opening: Settle,
): void {
  const timeout = giveUpAfterTimeout(webSocket, url, opening);

  webSocket.onopen = (): void => {
    clearTimeout(timeout);
    opening.resolve(adapter(webSocket));
  };

  webSocket.onerror = (): void => {
    clearTimeout(timeout);
    opening.reject(new Error(`Could not open ${url}`));
  };
}
