import { afterEach, expect, it, vi } from 'vitest';
import type { ByteSocket } from './byte-socket';
import { ChannelCipher } from './channel-cipher';
import { channelWebSocket } from './channel-web-socket';
import { CipherState } from './cipher-state';
import { SecureStream } from './secure-stream';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ignore = (): void => {
  // Nothing comes back.
};

// The constants the wrapper reads; the Proxy needs a constructor to stand in front of.
class ReadyStates {
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;
}

const key = (fill: number): Uint8Array => new Uint8Array(32).fill(fill);

const closedSockets = vi.fn<() => void>();

// The socket went away just after the handshake: the upgrade request cannot be written.
function deadStream(): SecureStream {
  const socket: ByteSocket = {
    write: () => {
      throw new Error('The socket is closed');
    },
    close: closedSockets,
    onData: ignore,
    onClose: ignore,
  };

  return new SecureStream(
    socket,
    new ChannelCipher(new CipherState(key(1)), new CipherState(key(2))),
    new Uint8Array(0),
  );
}

it('closes, not stays connecting, and lets the channel go when it fails as the socket starts on it', async () => {
  vi.stubGlobal('WebSocket', ReadyStates);
  vi.spyOn(console, 'error').mockImplementation(ignore);

  const Socket = channelWebSocket({
    openChannel: () =>
      Promise.resolve({
        stream: deadStream(),
        deviceId: 'device',
        compressed: false,
      }),
    randomBytes: (length) => new Uint8Array(length),
  });

  const socket = new Socket('wss://server/trpc');
  const closes = vi.fn<() => void>();

  socket.addEventListener('close', closes);
  await vi.waitFor(() => {
    expect(closes).toHaveBeenCalled();
  });

  expect({
    readyState: socket.readyState,
    closes: closes.mock.calls.length,
  }).toEqual({
    readyState: 3,
    closes: 1,
  });
  expect(closedSockets).toHaveBeenCalled();
});
