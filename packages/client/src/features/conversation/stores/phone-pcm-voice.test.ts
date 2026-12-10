import {
  pcmAppendType,
  pcmDeltaType,
  pcmReadyType,
  pcmSpeechStartedType,
} from '@repo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VoicePlayback } from '../types/conversation-environment';
import {
  PhonePcmMicrophone,
  PhonePcmVoice,
  type PcmChannel,
  type PcmVoiceNative,
} from './phone-pcm-voice';

type Chunk = { audio: string; level: number };

// What the Engine sends down the xai-voice channel.
type VoiceMessage = { type: string; delta?: string };

class FakeNative implements PcmVoiceNative {
  public opened: number[] = [];
  public played: string[] = [];
  public cleared = 0;
  public muted: boolean[] = [];
  public volumes: number[] = [];
  public stopped = 0;
  public listeners = new Set<(chunk: Chunk) => void>();

  public open = async (sampleRate: number): Promise<void> => {
    this.opened.push(sampleRate);
  };

  public play = (audio: string): number => {
    this.played.push(audio);

    return 0.5;
  };

  public clear = (): void => {
    this.cleared += 1;
  };

  public setMuted = (muted: boolean): void => {
    this.muted.push(muted);
  };

  public setVolume = (volume: number): void => {
    this.volumes.push(volume);
  };

  public stop = (): void => {
    this.stopped += 1;
  };

  public addListener: PcmVoiceNative['addListener'] = (_event, listener) => {
    this.listeners.add(listener);

    return { remove: () => this.listeners.delete(listener) };
  };

  public capture(chunk: Chunk): void {
    for (const listener of this.listeners) listener(chunk);
  }
}

class FakeChannel implements PcmChannel {
  public readyState = 'open';
  public sent: unknown[] = [];
  public closed = false;
  private listener: ((event: { data: unknown }) => void) | undefined;

  public send = (data: string): void => {
    this.sent.push(JSON.parse(data));
  };

  public close = (): void => {
    this.closed = true;
  };

  public addEventListener = (
    _type: 'message',
    listener: (event: { data: unknown }) => void,
  ): void => {
    this.listener = listener;
  };

  public receive(message: VoiceMessage): void {
    this.listener?.({ data: JSON.stringify(message) });
  }
}

// Two seconds of PCM16 at 24 kHz, in base64: 96,000 bytes.
const twoSeconds = 'A'.repeat(128_000);

async function call(): Promise<{
  native: FakeNative;
  channel: FakeChannel;
  microphone: PhonePcmMicrophone;
  voice: PhonePcmVoice;
  announced: VoicePlayback[];
  levels: [number, number][];
}> {
  const native = new FakeNative();
  const channel = new FakeChannel();
  const microphone = await PhonePcmMicrophone.open(native, 24000);
  const announced: VoicePlayback[] = [];
  const levels: [number, number][] = [];

  const voice = new PhonePcmVoice({
    native,
    channel,
    microphone,
    announce: (playback): void => {
      announced.push(playback);
    },
    onLevels: (input, output): void => {
      levels.push([input, output]);
    },
  });

  return { native, channel, microphone, voice, announced, levels };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Grok voice on a phone', () => {
  it('opens the native microphone at the call rate and announces its playback', async () => {
    const { native, voice, announced } = await call();

    expect(native.opened).toEqual([24000]);
    expect(announced).toEqual([voice]);
  });

  it('sends nothing until the voice is ready, then every chunk the microphone captures', async () => {
    const { native, channel } = await call();

    native.capture({ audio: 'early', level: 0.1 });
    expect(channel.sent).toEqual([]);

    channel.receive({ type: pcmReadyType });
    native.capture({ audio: 'chunk', level: 0.2 });

    expect(channel.sent).toEqual([{ type: pcmAppendType, audio: 'chunk' }]);
  });

  it('sends nothing on a channel that is not open', async () => {
    const { native, channel } = await call();

    channel.receive({ type: pcmReadyType });
    channel.readyState = 'closing';
    native.capture({ audio: 'chunk', level: 0.2 });

    expect(channel.sent).toEqual([]);
  });

  it('plays the voice, and drops what is queued when the person speaks over it', async () => {
    const { native, channel } = await call();

    channel.receive({ type: pcmDeltaType, delta: 'voice' });
    channel.receive({ type: pcmSpeechStartedType });

    expect(native.played).toEqual(['voice']);
    expect(native.cleared).toBe(1);
  });

  it("reads the voice's level while its audio plays, and none once it has", async () => {
    vi.useFakeTimers();
    const { channel, voice } = await call();

    channel.receive({ type: pcmDeltaType, delta: twoSeconds });
    expect(voice.level()).toBe(0.5);

    vi.advanceTimersByTime(2_001);
    expect(voice.level()).toBe(0);
  });

  it('gives the glow both levels', async () => {
    const { native, channel, levels } = await call();

    channel.receive({ type: pcmReadyType });
    native.capture({ audio: 'chunk', level: 0.2 });
    channel.receive({ type: pcmDeltaType, delta: twoSeconds });
    channel.receive({ type: pcmSpeechStartedType });

    expect(levels).toEqual([
      [0.2, 0],
      [0.2, 0.5],
      [0.2, 0],
    ]);
  });

  it('mutes and sets the volume natively', async () => {
    const { native, microphone, voice } = await call();

    microphone.setMuted(true);
    voice.setVolume(0.25);

    expect(native.muted).toEqual([true]);
    expect(native.volumes).toEqual([0.25]);
  });

  it('lets the channel and the microphone go when the call ends', async () => {
    const { native, channel, microphone, voice, levels } = await call();

    channel.receive({ type: pcmReadyType });
    voice.stop();
    microphone.stop();
    native.capture({ audio: 'late', level: 0.3 });
    channel.receive({ type: pcmDeltaType, delta: 'late' });

    expect(channel.closed).toBe(true);
    expect(channel.sent).toEqual([]);
    expect(native.played).toEqual([]);
    expect(native.stopped).toBe(1);
    expect(levels.at(-1)).toEqual([0, 0]);
  });
});
