import { grokVoiceChannel } from '@repo/contracts';
import { RTCPeerConnection, type RTCDataChannel } from 'werift';
import { isPcmDelta, pcmAppendMessage, pcmDeltaChunks } from './grok-pcm';
import type { GrokPeer } from './grok-peer';
import { grokConnectReason } from './grok-reasons';

// Answers the App with werift. Audio is PCM16 JSON on the xai-voice data channel, not a media track.
class WeriftGrokPeer implements GrokPeer {
  // werift asks stun.l.google.com when iceServers is empty. The App gathers host candidates only, and so does this peer.
  private readonly connection = new RTCPeerConnection({
    iceServers: [],
    iceUseDefaultStunServer: false,
  });
  private onMessage: ((message: string) => void) | undefined;
  private channel: RTCDataChannel | undefined;
  private readonly waiting: string[] = [];

  public constructor() {
    this.connection.ondatachannel = (event): void => {
      if (event.channel.label === grokVoiceChannel) this.take(event.channel);
    };
  }

  public async answer(offer: string): Promise<string> {
    await this.connection.setRemoteDescription({ type: 'offer', sdp: offer });

    return this.localAnswer();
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

  public listen(onMessage: (message: string) => void): void {
    this.onMessage = onMessage;
  }

  public send(message: string): void {
    for (const chunk of pcmDeltaChunks(message)) this.sendFrame(chunk);
  }

  private sendFrame(message: string): void {
    if (this.channel?.readyState !== 'open') {
      this.waiting.push(message);

      return;
    }

    this.channel.send(message);
  }

  // Drops PCM queued for the data channel. Bytes already sent stay with the App, which clears its own playback.
  public dropUnplayed(): void {
    for (let index = this.waiting.length - 1; index >= 0; index -= 1) {
      const message = this.waiting[index];

      if (message !== undefined && isPcmDelta(message))
        this.waiting.splice(index, 1);
    }
  }

  public close(): void {
    this.channel?.close();
    void this.connection.close().catch(() => {});
  }

  private take(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.onmessage = (event): void => {
      const text =
        typeof event.data === 'string'
          ? event.data
          : event.data.toString('utf8');

      const append = pcmAppendMessage(text);

      if (append) this.onMessage?.(append);
    };

    channel.onopen = (): void => this.flush();

    if (channel.readyState === 'open') this.flush();
  }

  private flush(): void {
    const channel = this.channel;

    if (channel?.readyState !== 'open') return;

    for (const message of this.waiting.splice(0)) channel.send(message);
  }
}

export const createWeriftGrokPeer = (): GrokPeer => new WeriftGrokPeer();
