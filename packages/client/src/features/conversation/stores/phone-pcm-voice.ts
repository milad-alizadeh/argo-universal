import {
  pcmAppendType,
  pcmDeltaType,
  pcmReadyType,
  pcmSpeechStartedType,
} from '@repo/contracts';
import type {
  Microphone,
  VoicePlayback,
} from '../types/conversation-environment';
import { readMessage } from './pcm-voice';

// `modules/argo-pcm-voice`: the phone's microphone and voice as PCM16 base64, captured and played natively.
export interface PcmVoiceNative {
  open: (sampleRate: number) => Promise<void>;
  // Queues a delta and returns how loud it is, from 0 to 1.
  play: (audio: string) => number;
  clear: () => void;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  stop: () => void;
  addListener: (
    event: 'pcmChunk',
    listener: (chunk: { audio: string; level: number }) => void,
  ) => { remove: () => void };
}

// The call's data channel, as react-native-webrtc's RTCDataChannel offers it.
export interface PcmChannel {
  readonly readyState: string;
  send: (data: string) => void;
  close: () => void;
  addEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void,
  ) => void;
}

// One of xAI's documented rates, and the one voice processing runs at on an iPhone.
export const phonePcmRate = 24000;

const msPerSecond = 1000;

const pcmBytesPerSample = 2;

// Base64 writes three bytes as four characters.
const base64Bytes = 3;

const base64Chars = 4;

type Capture = {
  send: (audio: string) => void;
  level: (level: number) => void;
};

/*
 * The phone's microphone for a Grok voice call: open from the moment it is made, sending nothing until the voice is
 * ready. Muted, it sends silence of the same length, as a browser's disabled track does.
 */
export class PhonePcmMicrophone implements Microphone {
  private capture: Capture | undefined;
  private lastLevel = 0;
  private readonly subscription: { remove: () => void };

  private constructor(private readonly native: PcmVoiceNative) {
    this.subscription = native.addListener('pcmChunk', (chunk) => {
      this.lastLevel = chunk.level;
      this.capture?.level(chunk.level);
      this.capture?.send(chunk.audio);
    });
  }

  public static async open(
    native: PcmVoiceNative,
    sampleRate: number,
  ): Promise<PhonePcmMicrophone> {
    await native.open(sampleRate);

    return new PhonePcmMicrophone(native);
  }

  public captureTo(capture: Capture): void {
    this.capture = capture;
  }

  // The voice has ended; the microphone sends nothing more.
  public release(): void {
    this.capture = undefined;
  }

  public setMuted(muted: boolean): void {
    this.native.setMuted(muted);
  }

  // The voice processing unit sets its own gain.
  public setGain(): void {}

  public level(): number {
    return this.lastLevel;
  }

  public stop(): void {
    this.capture = undefined;
    this.subscription.remove();
    this.native.stop();
  }
}

type PhonePcmVoiceInput = {
  native: PcmVoiceNative;
  channel: PcmChannel;
  microphone: PhonePcmMicrophone;
  announce: (playback: VoicePlayback) => void;
  // The glow's levels, from 0 to 1; a phone draws them from the native side, not from level().
  onLevels: (input: number, output: number) => void;
};

// How long a delta plays, read from its base64 length.
const deltaMs = (base64: string): number =>
  ((((base64.length / base64Chars) * base64Bytes) / pcmBytesPerSample) *
    msPerSecond) /
  phonePcmRate;

/*
 * Grok voice on a phone, as `PcmVoice` is on a browser: the microphone goes up once the voice is ready, the voice's
 * deltas play as they come, and the person speaking over it drops what is queued.
 */
export class PhonePcmVoice implements VoicePlayback {
  private outputLevel = 0;
  private inputLevel = 0;
  private playingUntil = 0;
  private stopped = false;

  public constructor(private readonly input: PhonePcmVoiceInput) {
    input.channel.addEventListener('message', (event) => {
      if (typeof event.data === 'string') this.message(event.data);
    });
    input.announce(this);
  }

  public setVolume(volume: number): void {
    this.input.native.setVolume(volume);
  }

  // The phone's own route decides.
  public setSpeaker(): void {}

  public level(): number {
    return Date.now() < this.playingUntil ? this.outputLevel : 0;
  }

  public stop(): void {
    this.stopped = true;
    this.input.microphone.release();
    this.input.onLevels(0, 0);
    this.input.channel.close();
  }

  private message(text: string): void {
    const message = readMessage(text);

    if (!message || this.stopped) return;

    if (message.type === pcmReadyType) this.start();

    if (message.type === pcmDeltaType && typeof message.delta === 'string')
      this.play(message.delta);

    if (message.type === pcmSpeechStartedType) this.interrupt();
  }

  private start(): void {
    const { channel } = this.input;

    this.input.microphone.captureTo({
      send: (audio) => {
        if (channel.readyState === 'open')
          channel.send(JSON.stringify({ type: pcmAppendType, audio }));
      },
      level: (level) => {
        this.inputLevel = level;
        this.input.onLevels(level, this.level());
      },
    });
  }

  private play(delta: string): void {
    this.outputLevel = this.input.native.play(delta);
    this.playingUntil =
      Math.max(Date.now(), this.playingUntil) + deltaMs(delta);
    this.input.onLevels(this.inputLevel, this.outputLevel);
  }

  private interrupt(): void {
    this.input.native.clear();
    this.playingUntil = 0;
    this.input.onLevels(this.inputLevel, 0);
  }
}
