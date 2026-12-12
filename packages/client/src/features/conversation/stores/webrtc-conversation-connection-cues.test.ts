import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

async function connected(): Promise<{
  environment: FakeEnvironment;
  connection: ReturnType<typeof createWebRtcConversationConnection>;
}> {
  const environment = new FakeEnvironment();
  const connection = createWebRtcConversationConnection(environment);
  await connection.createOffer();
  await connection.accept('v=0 answer', 'conversation-1');

  return { environment, connection };
}

const cuesOf = (environment: FakeEnvironment): string[] =>
  environment.cues.map(({ cue }) => cue);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a call's cues", () => {
  it('plays start once as the call connects, on the chosen speaker at the chosen volume', async () => {
    const { environment, connection } = await connected();
    await connection.chooseDevices({ microphone: null, speaker: 'headset' });
    connection.setSound({ volume: 40, microphoneGain: 100 });

    connection.cueConnected();
    connection.cueConnected();

    expect(environment.cues).toEqual([
      { cue: 'start', speaker: 'headset', volume: 0.4, microphoneOpen: false },
    ]);
  });

  it('sends silence while the start cue rings, then the microphone, without showing a mute', async () => {
    const { environment, connection } = await connected();

    connection.cueConnected();
    expect(environment.microphone.muted).toBe(true);
    expect(connection.mutes().microphone).toBe(false);

    vi.advanceTimersByTime(950);
    expect(environment.microphone.muted).toBe(false);
  });

  it('closes the microphone before the mute cue, and opens it only once the unmute cue has rung out', async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();
    vi.advanceTimersByTime(950);

    connection.setMicrophoneMuted(true);
    connection.setMicrophoneMuted(false);

    expect(environment.cues.slice(1)).toMatchObject([
      { cue: 'mute', microphoneOpen: false },
      { cue: 'unmute', microphoneOpen: false },
    ]);
    expect(connection.mutes().microphone).toBe(false);
    vi.advanceTimersByTime(849);
    expect(environment.microphone.muted).toBe(true);
    vi.advanceTimersByTime(1);
    expect(environment.microphone.muted).toBe(false);
  });

  it('keeps the microphone muted after a cue rings out when the person muted it meanwhile', async () => {
    const { environment, connection } = await connected();

    connection.cueConnected();
    connection.setMicrophoneMuted(true);
    vi.advanceTimersByTime(950);

    expect(environment.microphone.muted).toBe(true);
  });

  it('plays no cue for a mute that changes nothing', async () => {
    const { environment, connection } = await connected();

    connection.setMicrophoneMuted(false);

    expect(cuesOf(environment)).toEqual([]);
  });

  it('plays ended after the microphone is let go, only for a call that connected', async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();

    connection.close();
    connection.close();

    expect(environment.cues.at(-1)).toMatchObject({
      cue: 'ended',
      microphoneOpen: false,
    });
    expect(cuesOf(environment)).toEqual(['start', 'ended']);
  });

  it('keeps the call audio until the ended cue has played, including when close runs again', async () => {
    const { environment, connection } = await connected();
    environment.peer.voiceArrives();
    connection.cueConnected();

    connection.close();
    connection.close();

    expect(environment.playback.volume).toBe(0);
    expect(environment.microphone.stopped).toBe(false);
    expect(environment.peer.closed).toBe(false);
    vi.advanceTimersByTime(1_099);
    expect(environment.peer.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(environment.microphone.stopped).toBe(true);
    expect(environment.peer.closed).toBe(true);
    expect(cuesOf(environment)).toEqual(['start', 'ended']);
  });

  it('lets a new call start only after the ended cue has played, so a dropped connection still sounds', async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();
    connection.close();

    let replaced = false;

    const replacing = connection.createOffer().then(() => {
      replaced = true;
    });

    await vi.advanceTimersByTimeAsync(1_099);
    expect(replaced).toBe(false);
    expect(environment.peer.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await replacing;
    expect(environment.peers[0]?.closed).toBe(true);
    expect(environment.peer.closed).toBe(false);
    expect(cuesOf(environment)).toEqual(['start', 'ended']);
  });

  it('ends a call silently when a new one replaces it, so no cue rings into the new microphone', async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();

    await connection.createOffer();

    expect(cuesOf(environment)).toEqual(['start']);
  });

  it('plays start at the press, before the microphone opens, and not again as the call connects', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);

    connection.cueStarting();
    expect(cuesOf(environment)).toEqual(['start']);

    await connection.createOffer();
    await connection.accept('v=0 answer', 'conversation-1');
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start']);
  });

  it('sends silence from a microphone opened while the press cue still rings, until it has rung out', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);

    connection.cueStarting();
    vi.advanceTimersByTime(400);
    await connection.createOffer();

    expect(environment.microphone.muted).toBe(true);
    vi.advanceTimersByTime(549);
    expect(environment.microphone.muted).toBe(true);
    vi.advanceTimersByTime(1);
    expect(environment.microphone.muted).toBe(false);
  });

  it('plays ended when a call started by a press closes after connecting', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);
    connection.cueStarting();
    await connection.createOffer();
    await connection.accept('v=0 answer', 'conversation-1');
    connection.cueConnected();

    connection.close();

    expect(cuesOf(environment)).toEqual(['start', 'ended']);
  });

  it('plays start on connect again for a later call nobody pressed for', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);
    connection.cueStarting();
    await connection.createOffer();
    await connection.accept('v=0 answer', 'conversation-1');
    connection.cueConnected();
    connection.close();
    await vi.advanceTimersByTimeAsync(1_100);

    await connection.createOffer();
    await connection.accept('v=0 answer', 'conversation-2');
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });

  it('plays start once for a second tap on the same press', () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);

    connection.cueStarting();
    connection.cueStarting();

    expect(cuesOf(environment)).toEqual(['start']);
  });

  it('plays ended when a pressed call closes before it connects, and forgets the press', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);
    connection.cueStarting();

    connection.close();
    await connection.createOffer();
    await connection.accept('v=0 answer', 'conversation-1');
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });

  it('waits for the last call\'s ended cue before playing the next press\'s start cue', async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();
    connection.close();

    connection.cueStarting();
    expect(cuesOf(environment)).toEqual(['start', 'ended']);
    vi.advanceTimersByTime(1_100);

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });

  it('plays nothing when a call that never connected closes', async () => {
    const { environment, connection } = await connected();

    connection.close();

    expect(cuesOf(environment)).toEqual([]);
  });
});
