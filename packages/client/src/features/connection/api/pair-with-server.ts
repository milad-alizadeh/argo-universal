import type { ByteSocket } from './channel/byte-socket';
import { appChannelPlatform } from './channel/channel-platform';
import type { ChannelPlatform } from './channel/channel-transport';
import { openChannel } from './channel/open-channel';
import type { PairedEndpoint } from './server-endpoint';

export interface PairOptions {
  platform?: ChannelPlatform;
  signal?: AbortSignal;
  onReached?: () => void;
}

// Opens only the endpoint that supplied the Server's key. The owner still answers on the Server Device.
export async function pairWithServer(
  endpoint: PairedEndpoint,
  ticket: string,
  options: PairOptions,
): Promise<{ deviceId: string }> {
  const platform = options.platform ?? appChannelPlatform;
  const deviceKey = await platform.deviceKey();
  const opening = new PairingSocket(options.signal);

  try {
    const { stream, deviceId } = await openChannel(
      {
        address: endpoint,
        serverPublicKey: endpoint.serverPublicKey,
        deviceKey,
        claim: { ...platform.claim(), ticket },
        randomBytes: platform.randomBytes,
        onAsked: () => {
          opening.release();
          options.onReached?.();
        },
      },
      async (address) => {
        options.signal?.throwIfAborted();

        return opening.watch(await platform.openSocket(address));
      },
    );

    stream.close();

    return { deviceId };
  } finally {
    opening.release();
  }
}

// Once the owner has been asked, the Server owns the approval window (ADR-0045).
class PairingSocket {
  private socket?: ByteSocket;

  public constructor(private readonly signal?: AbortSignal) {}

  public watch(socket: ByteSocket): ByteSocket {
    if (this.signal?.aborted) {
      socket.close();
      this.signal.throwIfAborted();
    }

    this.socket = socket;
    this.signal?.addEventListener('abort', this.close, { once: true });

    return socket;
  }

  public release(): void {
    this.signal?.removeEventListener('abort', this.close);
    this.socket = undefined;
  }

  private readonly close = (): void => this.socket?.close();
}
