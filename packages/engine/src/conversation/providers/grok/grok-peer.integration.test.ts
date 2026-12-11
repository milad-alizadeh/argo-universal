import { grokVoiceChannel, pcmDeltaType } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { RTCPeerConnection } from 'werift';
import { z } from 'zod';
import { createWeriftGrokPeer } from './grok-werift-peer';

const deltaFrame = z.object({
  type: z.literal(pcmDeltaType),
  delta: z.string(),
});

const decodeDelta = (raw: string | Buffer): Buffer | undefined => {
  if (typeof raw !== 'string') return undefined;

  const parsed = deltaFrame.safeParse(JSON.parse(raw));

  return parsed.success ? Buffer.from(parsed.data.delta, 'base64') : undefined;
};

const totalBytes = (chunks: readonly Buffer[]): number =>
  chunks.reduce((total, chunk) => total + chunk.length, 0);

const waitFor = async (ready: () => boolean): Promise<void> => {
  const started = Date.now();

  while (!ready()) {
    if (Date.now() - started > 4000) throw new Error('timed out');

    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

const hostOnly = {
  iceServers: [],
  iceUseDefaultStunServer: false,
};

const connected = async (peer: RTCPeerConnection): Promise<void> => {
  const started = Date.now();

  while (peer.connectionState !== 'connected') {
    if (peer.connectionState === 'failed' || Date.now() - started > 4000) {
      throw new Error(
        `peer did not connect (ice ${peer.iceConnectionState}, connection ${peer.connectionState})`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

describe('the Engine WebRTC peer', () => {
  it('carries PCM16 JSON on the xai-voice data channel and not a media track', async () => {
    const offerer = new RTCPeerConnection(hostOnly);

    const channel = offerer.createDataChannel(grokVoiceChannel, {
      ordered: true,
    });

    const heard: string[] = [];

    const offer = (
      await offerer.setLocalDescription(await offerer.createOffer())
    ).toSdp();

    const answerer = createWeriftGrokPeer();
    const fromApp: string[] = [];
    answerer.listen((message) => fromApp.push(message));

    try {
      const answer = await answerer.answer(offer.sdp);
      expect(answer).toContain('a=candidate:');
      expect(answer).not.toContain('typ srflx');
      expect(answer).not.toContain('opus');
      channel.onmessage = (event): void => {
        if (typeof event.data === 'string') heard.push(event.data);
      };

      await offerer.setRemoteDescription({ type: 'answer', sdp: answer });
      await connected(offerer);
      await waitFor(() => channel.readyState === 'open');

      const append = JSON.stringify({
        type: 'input_audio_buffer.append',
        audio: 'mic',
      });

      channel.send(append);
      await waitFor(() => fromApp.includes(append));

      const delta = JSON.stringify({
        type: pcmDeltaType,
        delta: 'voice',
      });

      answerer.send(delta);
      await waitFor(() => heard.includes(delta));
    } finally {
      answerer.close();
      await offerer.close();
    }
  });

  it('splits an oversized output_audio.delta across SCTP-safe frames without splitting PCM16 samples', async () => {
    const offerer = new RTCPeerConnection(hostOnly);

    const channel = offerer.createDataChannel(grokVoiceChannel, {
      ordered: true,
    });

    const received: Buffer[] = [];

    const offer = (
      await offerer.setLocalDescription(await offerer.createOffer())
    ).toSdp();

    const answerer = createWeriftGrokPeer();

    try {
      const answer = await answerer.answer(offer.sdp);
      channel.onmessage = (event): void => {
        const chunk = decodeDelta(event.data);

        if (chunk) received.push(chunk);
      };

      await offerer.setRemoteDescription({ type: 'answer', sdp: answer });
      await connected(offerer);
      await waitFor(() => channel.readyState === 'open');

      // 250,000 PCM16 bytes -> ~333,384-byte JSON frame, over werift's 262,144-byte SCTP max-message-size.
      const pcm = Buffer.alloc(250_000);

      for (let index = 0; index < pcm.length; index += 1) {
        pcm[index] = index % 251;
      }

      const oversized = JSON.stringify({
        type: pcmDeltaType,
        delta: pcm.toString('base64'),
      });

      expect(Buffer.byteLength(oversized, 'utf8')).toBeGreaterThan(262_144);

      answerer.send(oversized);
      await waitFor(() => totalBytes(received) >= pcm.length);

      expect(received.length).toBeGreaterThan(1);

      for (const chunk of received) expect(chunk.length % 2).toBe(0);
      expect(Buffer.concat(received).equals(pcm)).toBe(true);
    } finally {
      answerer.close();
      await offerer.close();
    }
  });
});
