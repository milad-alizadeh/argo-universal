import {
  grokVoiceChannel,
  pcmAppendType,
  pcmDeltaType,
  pcmReadyType,
  pcmSpeechStartedType,
} from '@repo/contracts';
import type { VoicePlayback } from '../types/conversation-environment';
import { base64Pcm16ToFloat32, float32ToBase64Pcm16 } from './pcm-audio';
import {
  connectWithLimiter,
  type LimiterNode,
  voicePlaybackGain,
} from './voice-loudness';

// The WebRTC guide's capture size: about 100 ms, read through a 4096-sample processor.
const chunkMs = 100;

const msPerSecond = 1000;

const processorSize = 4096;

const systemSpeaker = '';

type SpeakerSink = {
  setSinkId: (sinkId: string) => Promise<void>;
};

const hasSpeakerSink = (
  context: AudioContext,
): context is AudioContext & SpeakerSink =>
  'setSinkId' in context && typeof context.setSinkId === 'function';

type PcmMessage = { type: string; delta?: unknown };

type WiredCapture = {
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
};

type PcmVoiceInput = {
  context: AudioContext;
  stream: MediaStream;
  channel: RTCDataChannel;
  announce: (playback: VoicePlayback) => void;
};

const readMessage = (text: string): PcmMessage | undefined => {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (typeof value !== 'object' || value === null || !('type' in value))
    return undefined;

  if (typeof value.type !== 'string') return undefined;

  if (!('delta' in value)) return { type: value.type };

  return { type: value.type, delta: value.delta };
};

type PcmVoiceEvents = {
  ready: () => void;
  delta: (delta: string) => void;
  speechStarted: () => void;
};

// What the Engine sends down the xai-voice channel, on a browser and on a phone alike.
export const routePcmMessage = (text: string, on: PcmVoiceEvents): void => {
  const message = readMessage(text);

  if (!message) return;

  if (message.type === pcmReadyType) on.ready();

  if (message.type === pcmDeltaType && typeof message.delta === 'string')
    on.delta(message.delta);

  if (message.type === pcmSpeechStartedType) on.speechStarted();
};

const copyInto = (
  chunk: Float32Array,
  offset: number,
  buffers: Float32Array[],
): number => {
  const buffer = buffers[0];

  if (!buffer) return offset;

  const needed = chunk.length - offset;

  if (buffer.length <= needed) {
    chunk.set(buffer, offset);
    buffers.shift();

    return offset + buffer.length;
  }

  chunk.set(buffer.subarray(0, needed), offset);
  buffers[0] = buffer.subarray(needed);

  return offset + needed;
};

const takeSamples = (buffers: Float32Array[], count: number): Float32Array => {
  const chunk = new Float32Array(count);
  let offset = 0;

  while (offset < count && buffers.length > 0)
    offset = copyInto(chunk, offset, buffers);

  return chunk;
};

const rms = (samples: Float32Array): number => {
  let sum = 0;

  for (const sample of samples) sum += sample * sample;

  return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length);
};

// One AudioContext captures and plays, at its own sampleRate, which is the session rate.
export class PcmVoice implements VoicePlayback {
  private readonly context: AudioContext;
  private readonly channel: RTCDataChannel;
  private readonly output: GainNode;
  private readonly limiter: LimiterNode | null;
  private stream: MediaStream;
  private processor: ScriptProcessorNode | undefined;
  private source: MediaStreamAudioSourceNode | undefined;
  private readonly scheduled: AudioBufferSourceNode[] = [];
  private nextAt = 0;
  private capture: Float32Array[] = [];
  private captured = 0;
  private levelValue = 0;
  private closed = false;

  public constructor(input: PcmVoiceInput) {
    this.context = input.context;
    this.stream = input.stream;
    this.channel = input.channel;
    this.output = input.context.createGain();
    this.output.gain.value = voicePlaybackGain;

    // The context clock plays each chunk. A media element restarts that clock between turns.
    this.limiter = connectWithLimiter(
      this.output,
      input.context.destination,
      input.context,
    );
    this.channel.onmessage = (event): void => {
      if (typeof event.data === 'string') this.message(event.data);
    };

    input.announce(this);
  }

  public replace(stream: MediaStream): void {
    this.stream = stream;

    if (this.processor) this.connect(stream);
  }

  public setVolume(volume: number): void {
    this.output.gain.value = volume * voicePlaybackGain;
  }

  public setSpeaker(speaker: string | null): void {
    if (!hasSpeakerSink(this.context)) return;

    const sink = this.context;

    void sink.setSinkId(speaker ?? systemSpeaker).catch(() => {
      void sink.setSinkId(systemSpeaker);
    });
  }

  public level(): number {
    return this.levelValue;
  }

  public stop(): void {
    this.closed = true;
    this.stopPlayback();
    this.processor?.disconnect();
    this.source?.disconnect();
    this.output.disconnect();
    this.limiter?.disconnect();
    this.processor = undefined;
    this.source = undefined;
    this.channel.close();
    void this.context.close();
  }

  private message(text: string): void {
    routePcmMessage(text, {
      ready: () => this.start(),
      delta: (delta) => this.play(delta),
      speechStarted: () => this.stopPlayback(),
    });
  }

  private start(): void {
    if (this.closed || this.processor) return;

    void this.context.resume();
    this.connect(this.stream);
  }

  private connect(stream: MediaStream): void {
    this.source?.disconnect();
    this.processor?.disconnect();
    const wired = this.wire(stream);

    this.source = wired.source;
    this.processor = wired.processor;
  }

  private wire(stream: MediaStream): WiredCapture {
    const source = this.context.createMediaStreamSource(stream);
    const processor = this.context.createScriptProcessor(processorSize, 1, 1);

    this.keepAlive(source, processor);

    return { source, processor };
  }

  private keepAlive(
    source: MediaStreamAudioSourceNode,
    processor: ScriptProcessorNode,
  ): void {
    const mute = this.context.createGain();

    mute.gain.value = 0;
    processor.onaudioprocess = (event): void => {
      this.captureChunk(event.inputBuffer.getChannelData(0));
    };

    source.connect(processor);
    processor.connect(mute);
    mute.connect(this.context.destination);
  }

  private captureChunk(input: Float32Array): void {
    if (this.channel.readyState !== 'open') return;

    this.capture.push(new Float32Array(input));
    this.captured += input.length;
    const chunkSamples = (this.context.sampleRate * chunkMs) / msPerSecond;

    while (this.captured >= chunkSamples) {
      const chunk = takeSamples(this.capture, chunkSamples);

      this.captured -= chunkSamples;
      this.channel.send(
        JSON.stringify({
          type: pcmAppendType,
          audio: float32ToBase64Pcm16(chunk),
        }),
      );
    }
  }

  private play(base64: string): void {
    let samples: Float32Array;

    try {
      samples = base64Pcm16ToFloat32(base64);
    } catch {
      return;
    }

    this.levelValue = rms(samples);
    this.schedule(samples);
  }

  // Chunks join on the context clock. Waiting for onended leaves a gap that clicks and shifts the pitch.
  private schedule(chunk: Float32Array): void {
    const source = this.sourceFor(chunk);
    const startAt = Math.max(this.context.currentTime, this.nextAt);

    this.nextAt = startAt + chunk.length / this.context.sampleRate;
    this.scheduled.push(source);
    source.onended = (): void => {
      const index = this.scheduled.indexOf(source);

      if (index >= 0) this.scheduled.splice(index, 1);

      if (this.scheduled.length === 0) {
        this.levelValue = 0;
        this.nextAt = 0;
      }
    };

    source.start(startAt);
  }

  private sourceFor(chunk: Float32Array): AudioBufferSourceNode {
    const buffer = this.context.createBuffer(
      1,
      chunk.length,
      this.context.sampleRate,
    );

    buffer.getChannelData(0).set(chunk);
    const source = this.context.createBufferSource();

    source.buffer = buffer;
    source.connect(this.output);

    return source;
  }

  private stopPlayback(): void {
    const playing = this.scheduled.splice(0);

    this.nextAt = 0;
    this.levelValue = 0;

    for (const source of playing) {
      source.onended = null;

      try {
        source.stop();
      } catch {
        // The source already ended.
      }
    }
  }
}

export const openVoiceChannel = (peer: RTCPeerConnection): RTCDataChannel =>
  peer.createDataChannel(grokVoiceChannel, { ordered: true });
