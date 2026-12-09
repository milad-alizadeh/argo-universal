import { randomInt } from 'node:crypto';
import {
  MediaStreamTrack,
  RTCPeerConnection,
  RtpHeader,
  RtpPacket,
  useOPUS,
} from 'werift';
import { opusPayload, type GrokPeer } from './grok-peer';
import { grokConnectReason } from './grok-reasons';

// WebRTC Opus uses a 48 kHz clock, so 20 ms is 960. xAI documents 24 kHz packets. The payload is forwarded as it arrived.
const opusStep = 960;

// RTP sequence numbers are 16 bits and timestamps are 32. An SSRC stays in the positive 31-bit range.
const rtpBits = 2 * 2 * 2 * 2;

const sequenceBound = 2 ** rtpBits;

const timestampBound = 2 ** (rtpBits * 2);

const ssrcBound = timestampBound / 2 - 1;

type AudioTransceiver = ReturnType<
  RTCPeerConnection['getTransceivers']
>[number];

// Answers the App with werift. setLocalDescription gathers host candidates before it resolves, so the answer is complete.
class WeriftGrokPeer implements GrokPeer {
  // werift asks stun.l.google.com when iceServers is empty. The App gathers host candidates only, and so does this peer.
  private readonly connection = new RTCPeerConnection({
    iceServers: [],
    iceUseDefaultStunServer: false,
    // oxlint-disable-next-line react-hooks/rules-of-hooks -- werift's Opus codec helper is named useOPUS and is not a React hook
    codecs: { audio: [useOPUS()], video: [] },
  });
  private readonly outbound = new MediaStreamTrack({ kind: 'audio' });
  private onAudio: ((packet: Buffer) => void) | undefined;
  private sequence = randomInt(0, sequenceBound);
  private timestamp = randomInt(0, timestampBound);
  private readonly ssrc = randomInt(1, ssrcBound);
  private readonly heard = new Set<string>();
  private payloadType = 111;

  public async answer(offer: string): Promise<string> {
    await this.connection.setRemoteDescription({ type: 'offer', sdp: offer });
    await this.prepare(this.audioTransceiver());

    return this.localAnswer();
  }

  private audioTransceiver(): AudioTransceiver | undefined {
    return this.connection
      .getTransceivers()
      .find((transceiver) => transceiver.kind === 'audio');
  }

  private async prepare(audio: AudioTransceiver | undefined): Promise<void> {
    if (!audio) throw new Error(grokConnectReason);

    audio.direction = 'sendrecv';
    await audio.sender.replaceTrack(this.outbound);
    this.hear(audio.receiver.track);
    audio.onTrack.subscribe((track) => this.hear(track));
  }

  private async localAnswer(): Promise<string> {
    const description = await this.connection.setLocalDescription(
      await this.connection.createAnswer(),
    );

    const sdp =
      description.toSdp().sdp || this.connection.localDescription?.sdp;

    if (!sdp) throw new Error(grokConnectReason);

    return sdp;
  }

  public listen(onAudio: (packet: Buffer) => void): void {
    this.onAudio = onAudio;
  }

  public send(packet: Buffer): void {
    const header = new RtpHeader({
      payloadType: this.payloadType,
      sequenceNumber: this.sequence,
      timestamp: this.timestamp,
      ssrc: this.ssrc,
    });

    this.sequence = (this.sequence + 1) % sequenceBound;
    this.timestamp = (this.timestamp + opusStep) >>> 0;
    this.outbound.writeRtp(new RtpPacket(header, packet));
  }

  // Drops RTP the sender has not written yet. Packets already on the wire stay played.
  public dropUnplayed(): void {
    this.outbound.notifySourceChanged({
      sequenceNumber: this.sequence,
      timestamp: this.timestamp,
    });
  }

  public close(): void {
    this.outbound.stop();
    // Hangup does not wait on the transport. A rejection means it is already gone.
    void this.connection.close().catch(() => {});
  }

  private hear(track: MediaStreamTrack): void {
    if (this.heard.has(track.uuid)) return;

    this.heard.add(track.uuid);
    track.onReceiveRtp.subscribe((packet, _extensions, info) => {
      const payload = opusPayload(packet.payload, info?.type);

      if (!payload) return;

      if (packet.header.payloadType)
        this.payloadType = packet.header.payloadType;

      this.onAudio?.(Buffer.from(payload));
    });
  }
}

export const createWeriftGrokPeer = (): GrokPeer => new WeriftGrokPeer();
