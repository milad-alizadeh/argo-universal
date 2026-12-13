import type { SharedValue } from 'react-native-reanimated';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import {
  spectrumBands,
  type VoiceBands,
} from '../types/conversation-connection';
import { MicrophoneUnavailable } from '../types/conversation-environment';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

// Float32 bands, rounded so a test reads them as the decimals the fakes set.
const bandsOf = (bands: Float32Array | undefined): number[] | undefined =>
  bands && [...bands].map((band) => Math.round(band * 10) / 10);

const allAt = (level: number): number[] => Array(spectrumBands).fill(level);

// Stands in for the shared value a phone's levels land in.
function sharedBands(): SharedValue<VoiceBands> {
  const value: VoiceBands = { user: [0], agent: [0] };

  return {
    value,
    get: () => value,
    set: () => {},
    addListener: () => {},
    removeListener: () => {},
    modify: () => {},
  };
}

async function started(refuse = false): Promise<{
  environment: FakeEnvironment;
  connection: ReturnType<typeof createWebRtcConversationConnection>;
}> {
  const environment = new FakeEnvironment(refuse);
  const connection = createWebRtcConversationConnection(environment);
  await connection.createOffer();

  return { environment, connection };
}

describe('WebRTC voice connection', () => {
  it('hands the Band the bands a phone writes on the UI thread, and none on a page', () => {
    const bands = sharedBands();
    const phone = Object.assign(new FakeEnvironment(), { bands });

    expect(createWebRtcConversationConnection(phone).bands).toBe(bands);
    expect(
      createWebRtcConversationConnection(new FakeEnvironment()).bands,
    ).toBeUndefined();
  });

  it("opens an armed call's microphone at its PCM clock's rate, and tells the Server that rate", async () => {
    const clock = { sampleRate: 24000, close: vi.fn<() => void>() };

    const environment = Object.assign(new FakeEnvironment(), {
      openPcm: () => clock,
    });

    const connection = createWebRtcConversationConnection(environment);

    connection.armPcm?.();
    await connection.createOffer();

    expect(environment.microphoneRate).toBe(24000);
    expect(environment.peer.pcm).toBe(clock);
    expect(connection.sampleRate?.()).toBe(24000);

    await connection.createOffer();
    expect(environment.microphoneRate).toBeUndefined();
    expect(connection.sampleRate?.()).toBeUndefined();
  });

  it('cannot be armed, and carries no rate, where the App cannot carry a PCM call', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);

    expect(connection.armPcm).toBeUndefined();
    await connection.createOffer();

    expect(environment.microphoneRate).toBeUndefined();
    expect(connection.sampleRate?.()).toBeUndefined();
  });

  it('offers the microphone, completes with the answer, and releases everything on close', async () => {
    const { environment, connection } = await started();

    await connection.accept('v=0 answer');
    expect(environment.peer.answered).toBe('v=0 answer');
    connection.close();
    expect(environment.microphone.stopped).toBe(true);
    expect(environment.peer.closed).toBe(true);
  });

  it('cannot start a call when the microphone is refused', async () => {
    await expect(started(true)).rejects.toBeInstanceOf(MicrophoneUnavailable);
  });

  it('notifies listeners when this App answers and releases a Conversation', async () => {
    const { connection } = await started();
    const conversations: (string | undefined)[] = [];
    connection.subscribe(() => conversations.push(connection.conversationId()));

    await connection.accept('v=0 own answer', 'conversation-1');
    connection.close();

    expect(conversations).toEqual(['conversation-1', undefined]);
  });

  it('mutes the microphone without ending the call', async () => {
    const { environment, connection } = await started();

    connection.setMicrophoneMuted(true);
    expect(environment.microphone.muted).toBe(true);
    expect(environment.peer.microphoneMuted).toBe(true);
    expect(environment.peer.closed).toBe(false);
    vi.useFakeTimers();
    connection.setMicrophoneMuted(false);
    // The microphone opens once the unmute cue has rung out.
    vi.runAllTimers();
    vi.useRealTimers();
    expect(environment.microphone.muted).toBe(false);
    expect(environment.peer.microphoneMuted).toBe(false);
  });

  it('silences the voice by setting its volume to zero, without ending the call', async () => {
    const { environment, connection } = await started();
    environment.peer.voiceArrives();

    connection.setSpeakerMuted(true);
    expect(environment.playback.volume).toBe(0);
    expect(environment.playback.stopped).toBe(false);
    expect(environment.peer.closed).toBe(false);
    connection.setSpeakerMuted(false);
    expect(environment.playback.volume).toBe(1);
  });

  it('keeps the voice silent when it arrives after the speaker was muted', async () => {
    const { environment, connection } = await started();

    connection.setSpeakerMuted(true);
    environment.peer.voiceArrives();
    expect(environment.playback.volume).toBe(0);
  });

  it('reads the microphone and voice levels, and none once closed', async () => {
    const { environment, connection } = await started();
    expect(connection.levels()).toEqual({ input: 0.4, output: 0 });
    environment.peer.voiceArrives();
    expect(connection.levels()).toEqual({ input: 0.4, output: 0.7 });
    connection.setMicrophoneMuted(true);
    expect(connection.levels()).toEqual({ input: 0, output: 0.7 });
    connection.close();
    expect(connection.levels()).toEqual({ input: 0, output: 0 });
  });

  it('reads the microphone and voice bands, silent while the microphone is muted and once closed', async () => {
    const { environment, connection } = await started();
    expect(bandsOf(connection.spectrum?.().input)).toEqual(allAt(0.4));
    expect(bandsOf(connection.spectrum?.().output)).toEqual(allAt(0));
    environment.peer.voiceArrives();
    expect(bandsOf(connection.spectrum?.().output)).toEqual(allAt(0.7));
    connection.setMicrophoneMuted(true);
    expect(bandsOf(connection.spectrum?.().input)).toEqual(allAt(0));
    connection.close();
    expect(bandsOf(connection.spectrum?.().output)).toEqual(allAt(0));
  });

  it('holds the mutes itself, and tells whoever listens when they change', async () => {
    const { connection } = await started();
    const heard: boolean[] = [];
    connection.subscribe(() => heard.push(connection.mutes().microphone));

    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });
    connection.setMicrophoneMuted(true);
    connection.setSpeakerMuted(true);
    expect(connection.mutes()).toEqual({ microphone: true, speaker: true });
    expect(heard).toEqual([true, true]);
  });

  it('keeps the same mutes object until something changes, for a store to read', async () => {
    const { connection } = await started();
    const before = connection.mutes();
    connection.setMicrophoneMuted(false);

    expect(connection.mutes()).toBe(before);
  });

  it('stops telling a listener that unsubscribed', async () => {
    const { connection } = await started();
    const heard: number[] = [];
    const stop = connection.subscribe(() => heard.push(1));
    stop();
    connection.setMicrophoneMuted(true);

    expect(heard).toEqual([]);
  });

  it('starts every call unmuted, because a new call is a new connection', async () => {
    const { environment, connection } = await started();
    connection.setMicrophoneMuted(true);
    connection.setSpeakerMuted(true);

    await connection.createOffer();
    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });
    expect(environment.microphone.muted).toBe(false);
  });

  it('is unmuted once the call is over', async () => {
    const { connection } = await started();
    connection.setMicrophoneMuted(true);
    connection.close();

    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });
  });

  it('ignores a mute before there is a call, and the call still starts unmuted', async () => {
    const environment = new FakeEnvironment();
    const connection = createWebRtcConversationConnection(environment);
    connection.setMicrophoneMuted(true);
    connection.setSpeakerMuted(true);
    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });

    await connection.createOffer();
    expect(environment.microphone.muted).toBe(false);
    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });
  });
});

describe('a voice that never connects', () => {
  const limitMs = 1000;

  async function answered(): Promise<{
    environment: FakeEnvironment;
    connection: ReturnType<typeof createWebRtcConversationConnection>;
    changes: () => number;
  }> {
    vi.useFakeTimers();
    const environment = new FakeEnvironment(false);
    const connection = createWebRtcConversationConnection(environment, limitMs);
    let count = 0;
    connection.subscribe(() => {
      count += 1;
    });
    await connection.createOffer();
    await connection.accept('answer', 'c1');

    return { environment, connection, changes: () => count };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports the call unreached once the limit passes without media', async () => {
    const { connection, changes } = await answered();
    const before = changes();

    vi.advanceTimersByTime(limitMs - 1);
    expect(connection.unreachedConversationId()).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(connection.unreachedConversationId()).toBe('c1');
    expect(connection.failedConversationId()).toBeUndefined();
    expect(changes()).toBeGreaterThan(before);
  });

  it('holds a call whose media connected to no limit', async () => {
    const { environment, connection } = await answered();

    environment.peer.connect();
    vi.advanceTimersByTime(limitMs * 2);

    expect(connection.unreachedConversationId()).toBeUndefined();
  });

  it('reports a peer that fails before connecting as unreached, not for a new offer', async () => {
    const { environment, connection } = await answered();

    environment.peer.fail();

    expect(connection.unreachedConversationId()).toBe('c1');
    expect(connection.failedConversationId()).toBeUndefined();
  });

  it('reports a peer that fails after connecting as failed, for a new offer', async () => {
    const { environment, connection } = await answered();

    environment.peer.connect();
    environment.peer.fail();

    expect(connection.failedConversationId()).toBe('c1');
    expect(connection.unreachedConversationId()).toBeUndefined();
  });

  it('forgets the limit once closed', async () => {
    const { connection } = await answered();

    connection.close();
    vi.advanceTimersByTime(limitMs);

    expect(connection.unreachedConversationId()).toBeUndefined();
  });
});
