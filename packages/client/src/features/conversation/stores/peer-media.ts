import type { Microphone } from '../types/conversation-environment';

const iceGatheringLimitMs = 3000;

interface OfferPeer<Offer> {
  iceGatheringState: string;
  localDescription: { sdp?: string | null } | null;
  createDataChannel: (label: string) => object;
  createOffer: () => Promise<Offer>;
  setLocalDescription: (offer: Offer) => Promise<void>;
  addEventListener: (
    type: 'icegatheringstatechange',
    listener: () => void,
  ) => void;
}

// The provider receives the offer once its candidates are gathered or the wait expires.
export async function offerWithCandidates<Offer>(
  peer: OfferPeer<Offer>,
): Promise<string> {
  peer.createDataChannel('oai-events');
  await peer.setLocalDescription(await peer.createOffer());
  await new Promise<void>((resolve) => {
    const check = (): void => {
      if (peer.iceGatheringState === 'complete') resolve();
    };

    peer.addEventListener('icegatheringstatechange', check);
    setTimeout(resolve, iceGatheringLimitMs);
    check();
  });

  return peer.localDescription?.sdp ?? '';
}

interface AudioSender<Track> {
  track: { kind: string } | null;
  replaceTrack: (track: Track | null) => Promise<void>;
}

// Keep the sender in its place in the offer so the microphone can change without renegotiation.
export function microphoneReplacer<Track>(
  peer: { getSenders: () => AudioSender<Track>[] },
  streamOf: (microphone: Microphone) => { getAudioTracks: () => Track[] },
): (microphone: Microphone) => Promise<void> {
  return async (microphone) => {
    const [track] = streamOf(microphone).getAudioTracks();

    const sender = peer
      .getSenders()
      .find((each) => each.track?.kind === 'audio');

    await sender?.replaceTrack(track ?? null);
  };
}

export function firstVoiceStream<Stream>(
  listener: (voice: Stream) => void,
): (event: { streams: readonly Stream[] }) => void {
  return ({ streams: [voice] }) => {
    if (voice) listener(voice);
  };
}

// Calls the listener once, when media first reaches the provider.
export function watchPeerConnected(
  peer: {
    connectionState: string;
    addEventListener: (
      type: 'connectionstatechange',
      listener: () => void,
    ) => void;
  },
  connected: () => void,
): void {
  let heard = false;

  peer.addEventListener('connectionstatechange', () => {
    if (heard || peer.connectionState !== 'connected') return;

    heard = true;
    connected();
  });
}

interface PeerStateConnection {
  connectionState: string;
  addEventListener: (
    type: 'connectionstatechange',
    listener: () => void,
  ) => void;
}

// What the call needs to hear of a peer's media: when it first connects, and when it fails for good.
interface PeerStateWatchers {
  onConnected: (listener: () => void) => void;
  onFailure: (listener: () => void) => void;
}

export const peerStateWatchers = (
  connection: PeerStateConnection,
): PeerStateWatchers => ({
  onConnected: (listener) => watchPeerConnected(connection, listener),
  onFailure: (listener) => watchPeerFailure(connection, listener),
});

// Only a failed peer needs a new offer. An ICE disconnection may recover on its own.
export function watchPeerFailure(
  peer: {
    connectionState: string;
    addEventListener: (
      type: 'connectionstatechange',
      listener: () => void,
    ) => void;
  },
  failed: () => void,
): void {
  peer.addEventListener('connectionstatechange', () => {
    if (peer.connectionState === 'failed') failed();
  });
}
