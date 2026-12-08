import { afterEach, expect, it, vi } from 'vitest';
import type { ByteSocket } from './byte-socket';
import { ChannelCipher } from './channel-cipher';
import { CipherState } from './cipher-state';
import { NativeChannel, type ChannelNative } from './native-channel';
import { nativeChannelWebSocket } from './native-channel-web-socket';
import { SecureStream } from './secure-stream';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ignore = (): void => {
  // The module is never reached.
};

const module: ChannelNative = {
  open: () => Promise.resolve(),
  write: ignore,
  handOver: ignore,
  send: ignore,
  close: ignore,
  addListener: () => ({ remove: ignore }),
};

// The constants the wrapper reads; the Proxy needs a constructor to stand in front of.
class ReadyStates {
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;
}

const key = (fill: number): Uint8Array => new Uint8Array(32).fill(fill);

// The Server welcomed this Device, then the socket closed before the module took the channel over.
function endedStream(): SecureStream {
  const socket: ByteSocket = {
    write: ignore,
    close: ignore,
    onData: ignore,
    onClose: ignore,
  };

  const stream = new SecureStream(
    socket,
    new ChannelCipher(new CipherState(key(1)), new CipherState(key(2))),
    new Uint8Array(0),
  );

  socket.onClose();

  return stream;
}

it('closes, not stays connecting, when the channel ends before the module takes it over', async () => {
  vi.stubGlobal('WebSocket', ReadyStates);
  vi.spyOn(console, 'error').mockImplementation(ignore);

  const Socket = nativeChannelWebSocket({
    native: new NativeChannel(module),
    openChannel: () =>
      Promise.resolve({
        stream: endedStream(),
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
});
