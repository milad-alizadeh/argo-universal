import { describe, expect, it } from 'vitest';
import {
  MediaStreamTrack,
  RTCPeerConnection,
  RtpHeader,
  RtpPacket,
  useOPUS,
} from 'werift';
import { opusPayload } from './grok-peer';
import { createWeriftGrokPeer } from './grok-werift-peer';

const waitFor = async (ready: () => boolean): Promise<void> => {
  const started = Date.now();

  while (!ready()) {
    if (Date.now() - started > 4000) throw new Error('timed out');

    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

// werift asks stun.l.google.com when iceServers is empty. The App does not, and neither does this offerer.
const hostOnly = {
  iceServers: [],
  iceUseDefaultStunServer: false,
  // oxlint-disable-next-line react-hooks/rules-of-hooks -- werift's Opus codec helper is named useOPUS and is not a React hook
  codecs: { audio: [useOPUS()], video: [] },
};

const includesNine = (packet: Buffer): boolean => packet.includes(9);

const includesFour = (packet: Buffer): boolean => packet.includes(4);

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
  it('drops padding and empty payloads', () => {
    expect(opusPayload(Buffer.from([1]), 'padding')).toBeUndefined();
    expect(opusPayload(Buffer.alloc(0), 'media')).toBeUndefined();
    expect(opusPayload(Buffer.from([1, 2]), 'media')?.length).toBe(2);
  });

  it('answers with host candidates and carries an Opus payload both ways', async () => {
    const offerer = new RTCPeerConnection(hostOnly);
    const microphone = new MediaStreamTrack({ kind: 'audio' });
    const heard: Buffer[] = [];
    offerer.addTransceiver(microphone, { direction: 'sendrecv' });

    const offer = (
      await offerer.setLocalDescription(await offerer.createOffer())
    ).toSdp();

    const answerer = createWeriftGrokPeer();
    const fromApp: Buffer[] = [];
    answerer.listen((packet) => fromApp.push(packet));

    try {
      const answer = await answerer.answer(offer.sdp);
      expect(answer).toContain('a=candidate:');
      expect(answer).not.toContain('typ srflx');
      await offerer.setRemoteDescription({ type: 'answer', sdp: answer });
      // The receiver track from before the answer is not the one that plays audio.
      offerer
        .getTransceivers()[0]
        ?.receiver.track.onReceiveRtp.subscribe((packet) => {
          if (packet.payload.length > 0)
            heard.push(Buffer.from(packet.payload));
        });
      await connected(offerer);

      microphone.writeRtp(
        new RtpPacket(
          new RtpHeader({
            payloadType: 111,
            sequenceNumber: 1,
            timestamp: 0,
            ssrc: 7,
          }),
          Buffer.from([9, 8, 7]),
        ),
      );
      await waitFor(() => fromApp.some(includesNine));

      answerer.send(Buffer.from([4, 5, 6]));
      await waitFor(() => heard.some(includesFour));
    } finally {
      answerer.close();
      microphone.stop();
      await offerer.close();
    }
  });
});
