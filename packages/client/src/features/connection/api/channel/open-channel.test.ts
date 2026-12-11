import { randomBytes } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import type { ByteSocket } from './byte-socket';
import { handshakeAnswerMs, openChannel } from './open-channel';
import { keypairFromPrivateKey, storedPublicKey } from './x25519';

afterEach(() => {
  vi.useRealTimers();
});

const bytes = (length: number): Uint8Array =>
  new Uint8Array(randomBytes(length));

const ignore = (): void => {
  // Nothing comes back.
};

// A socket that opened, took the handshake, and never hears back: lossy cellular after the TCP and WebSocket open.
function silentSocket(): ByteSocket & { closed: boolean } {
  const socket = {
    closed: false,
    write: ignore,
    close: (): void => {
      socket.closed = true;
    },
    onData: ignore,
    onClose: ignore,
  };

  return socket;
}

it('gives up on a Server that opened the socket but never answers the handshake', async () => {
  vi.useFakeTimers();
  const socket = silentSocket();

  const opening = openChannel(
    {
      address: { host: '192.0.2.1', port: 1 },
      serverPublicKey: storedPublicKey(bytes(32)),
      deviceKey: keypairFromPrivateKey(bytes(32)),
      claim: { name: 'Test phone', platform: 'ios' },
      randomBytes: bytes,
    },
    () => Promise.resolve(socket),
  );

  const settled = opening.then(
    () => 'opened',
    () => 'gave up',
  );

  await vi.advanceTimersByTimeAsync(handshakeAnswerMs);

  expect(await Promise.race([settled, Promise.resolve('still waiting')])).toBe(
    'gave up',
  );
  expect(socket.closed).toBe(true);
});
