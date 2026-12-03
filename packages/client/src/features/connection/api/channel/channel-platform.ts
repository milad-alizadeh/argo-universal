import type { DesktopBridge } from '@repo/contracts';
import type { ByteSocket, ChannelAddress } from './byte-socket';
import { hexBytes } from './bytes';
import type { ChannelPlatform } from './channel-transport';
import { keypairFromPrivateKey } from './x25519';

type DesktopWindow = Window & { argo?: Pick<DesktopBridge, 'pairing'> };

type DesktopPairing = NonNullable<DesktopBridge['pairing']>;

function desktopPairing(): DesktopPairing {
  const pairing = (globalThis.window as DesktopWindow | undefined)?.argo
    ?.pairing;

  if (!pairing) throw new Error('Pairing needs the desktop or mobile App');

  return pairing;
}

function connect(address: ChannelAddress): Promise<ByteSocket> {
  const opening = Promise.withResolvers<ByteSocket>();

  const carrier = desktopPairing().connect(address, {
    open: () => opening.resolve(socket),
    data: (bytes) => socket.onData(bytes),
    close: (message) => {
      const error = message ? new Error(message) : undefined;
      opening.reject(error ?? new Error('The Server closed the channel'));
      socket.onClose(error);
    },
  });

  const socket: ByteSocket = {
    write: (bytes) => carrier.write(bytes),
    close: () => {
      carrier.close();
      socket.onClose();
    },
    onData: () => {},
    onClose: () => {},
  };

  return opening.promise;
}

// Electron opens the same encrypted channel as mobile through its preload. A browser has no Device Key store.
export const appChannelPlatform: ChannelPlatform = {
  openSocket: async (address) => connect(address),
  randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
  deviceKey: async () =>
    keypairFromPrivateKey(hexBytes(await desktopPairing().deviceKey())),
  claim: () => {
    const { platform } = desktopPairing();

    return { name: platform === 'macos' ? 'Mac' : 'Desktop App', platform };
  },
};
