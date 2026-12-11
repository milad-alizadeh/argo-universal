import type { Microphone } from '../types/conversation-environment';

const iceGatheringLimitMs = 3000;

interface OfferPeer<Offer> {
  iceGatheringState: string;
  localDescription: { sdp?: string | null } | null;
  createDataChannel: (label: string, options?: { ordered?: boolean }) => object;
  createOffer: () => Promise<Offer>;
  setLocalDescription: (offer: Offer) => Promise<void>;
  addEventListener: (
    type: 'icegatheringstatechange',
    listener: () => void,
  ) => void;
  removeEventListener?: (
    type: 'icegatheringstatechange',
    listener: () => void,
  ) => void;
}

// The provider receives the offer once its candidates are gathered or the wait expires.
export async function offerWithCandidates<Offer>(
  peer: OfferPeer<Offer>,
  channel: { label: string; ordered?: boolean; opened?: boolean } = {
    label: 'oai-events',
  },
): Promise<string> {
  if (!channel.opened)
    peer.createDataChannel(
      channel.label,
      channel.ordered ? { ordered: true } : undefined,
    );
  await peer.setLocalDescription(await peer.createOffer());
  await new Promise<void>((resolve) => {
    let settled = false;

    const done = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(limit);
      peer.removeEventListener?.('icegatheringstatechange', check);
      resolve();
    };

    const check = (): void => {
      if (peer.iceGatheringState === 'complete') done();
    };

    const limit = setTimeout(done, iceGatheringLimitMs);
    peer.addEventListener('icegatheringstatechange', check);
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

interface PeerStateConnection {
  connectionState: string;
  iceConnectionState?: string;
  addEventListener: (
    type: 'connectionstatechange' | 'iceconnectionstatechange',
    listener: () => void,
  ) => void;
}

// Calls the listener once, when media first reaches the provider.
function watchPeerConnected(
  peer: PeerStateConnection,
  connected: () => void,
): void {
  let heard = false;

  peer.addEventListener('connectionstatechange', () => {
    if (heard || peer.connectionState !== 'connected') return;

    heard = true;
    connected();
  });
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

/*
 * Only a failed peer needs a new offer. An ICE disconnection may recover on its own,
 * but once either connectionState or iceConnectionState reaches failed, report it once.
 */
function watchPeerFailure(peer: PeerStateConnection, failed: () => void): void {
  let reported = false;

  const notify = (): void => {
    if (reported) return;
    reported = true;
    failed();
  };

  peer.addEventListener('connectionstatechange', () => {
    if (peer.connectionState === 'failed') notify();
  });

  peer.addEventListener('iceconnectionstatechange', () => {
    if (peer.iceConnectionState === 'failed') notify();
  });
}
