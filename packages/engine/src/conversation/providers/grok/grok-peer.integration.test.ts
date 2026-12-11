import { grokVoiceChannel } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { RTCPeerConnection } from 'werift';
import { createWeriftGrokPeer } from './grok-werift-peer';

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
        type: 'response.output_audio.delta',
        delta: 'voice',
      });

      answerer.send(delta);
      await waitFor(() => heard.includes(delta));
    } finally {
      answerer.close();
      await offerer.close();
    }
  });
});
