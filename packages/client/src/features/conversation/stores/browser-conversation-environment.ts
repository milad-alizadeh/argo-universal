import { grokVoiceChannel } from '@repo/contracts';
import type {
  Microphone,
  ConversationEnvironment,
  PcmClock,
  VoicePeer,
  VoicePlayback,
} from '../types/conversation-environment';
import { playBrowserCue } from './browser-cue';
import { BrowserMicrophone } from './browser-microphone';
import { BrowserSamplePlayback } from './browser-sample';
import { LevelMeter } from './level-meter';
import { openVoiceChannel, PcmVoice } from './pcm-voice';
import {
  firstVoiceStream,
  microphoneReplacer,
  offerWithCandidates,
  peerStateWatchers,
} from './peer-media';
import { AudioElementPlayback } from './speaker-sink';
import { connectWithLimiter, voicePlaybackGain } from './voice-loudness';

function streamOf(microphone: Microphone): MediaStream {
  if (!(microphone instanceof BrowserMicrophone))
    throw new Error('Not a browser microphone.');

  return microphone.stream;
}

class BrowserPeer implements VoicePeer {
  private readonly connection = new RTCPeerConnection();
  private pcm: PcmVoice | undefined;
  private pcmContext: AudioContext | undefined;
  private playbackListener: ((playback: VoicePlayback) => void) | undefined;

  public usePcm(clock: PcmClock): void {
    if (clock instanceof AudioContext) this.pcmContext = clock;
  }

  public onPlayback(listener: (playback: VoicePlayback) => void): void {
    this.playbackListener = listener;
  }

  public async offer(microphone: Microphone): Promise<string> {
    if (this.pcmContext) return this.offerPcm(microphone);

    this.sendUp(streamOf(microphone));

    return offerWithCandidates(this.connection);
  }

  private async offerPcm(microphone: Microphone): Promise<string> {
    const context = this.pcmContext;

    if (!context) return offerWithCandidates(this.connection);

    const channel = openVoiceChannel(this.connection);

    this.pcm = new PcmVoice({
      context,
      stream: streamOf(microphone),
      channel,
      announce: (playback): void => {
        this.playbackListener?.(playback);
      },
    });

    return offerWithCandidates(this.connection, {
      label: grokVoiceChannel,
      ordered: true,
      opened: true,
    });
  }

  private sendUp(stream: MediaStream): void {
    for (const track of stream.getTracks())
      this.connection.addTrack(track, stream);
  }

  // The sender keeps its place in the offer, so the provider hears the new microphone with no renegotiation.
  public replaceMicrophone = async (microphone: Microphone): Promise<void> => {
    if (this.pcm) {
      this.pcm.replace(streamOf(microphone));

      return;
    }

    await microphoneReplacer(this.connection, streamOf)(microphone);
  };

  public async accept(answer: string): Promise<void> {
    await this.connection.setRemoteDescription({ type: 'answer', sdp: answer });
  }

  private readonly watchers = peerStateWatchers(this.connection);
  public onFailure = this.watchers.onFailure;
  public onConnected = this.watchers.onConnected;

  public onVoice(listener: (stream: MediaStream) => void): void {
    this.connection.addEventListener('track', firstVoiceStream(listener));
  }

  public close(): void {
    this.pcm?.stop();
    this.pcm = undefined;
    this.connection.close();
  }
}

// Exactly the chosen microphone, so a missing one fails here and the connection can fall back to the system's.
const audioOf = (device: string | null): MediaTrackConstraints | true =>
  device === null ? true : { deviceId: { exact: device } };

// useAudioStream.ts in the WebRTC guide: the mic runs at the AudioContext rate, one channel, with the browser's echo controls.
const pcmCapture = (
  device: string | null,
  sampleRate: number,
): MediaTrackConstraints => {
  const audio: MediaTrackConstraints = {
    sampleRate,
    channelCount: 1,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  if (device !== null) audio.deviceId = { exact: device };

  return audio;
};

async function openMicrophone(
  device: string | null,
  sampleRate?: number,
): Promise<Microphone> {
  const audio =
    sampleRate === undefined ? audioOf(device) : pcmCapture(device, sampleRate);

  return new BrowserMicrophone(
    await navigator.mediaDevices.getUserMedia({ audio }),
  );
}

interface BoostedPlayback {
  anchor: HTMLAudioElement;
  context: AudioContext;
  gain: GainNode;
  stream: MediaStream;
}

// Chromium only pulls remote WebRTC audio into Web Audio while the stream is attached to a muted element.
function createMutedAnchor(stream: MediaStream): HTMLAudioElement {
  const anchor = new Audio();
  anchor.srcObject = stream;
  anchor.muted = true;
  void anchor.play().catch(() => {});

  return anchor;
}

function createBoostedPlayback(stream: MediaStream): BoostedPlayback {
  const anchor = createMutedAnchor(stream);
  const context = new AudioContext();
  const gain = context.createGain();
  const destination = context.createMediaStreamDestination();

  gain.gain.value = voicePlaybackGain;
  context.createMediaStreamSource(stream).connect(gain);
  connectWithLimiter(gain, destination, context);
  void context.resume().catch(() => {});

  return { anchor, context, gain, stream: destination.stream };
}

class BrowserPlayback extends AudioElementPlayback implements VoicePlayback {
  private readonly meter: LevelMeter;
  private readonly boosted: BoostedPlayback | undefined;

  public constructor(stream: MediaStream, speaker: string | null) {
    super(new Audio());
    this.meter = new LevelMeter(stream);

    if (typeof AudioContext === 'undefined') {
      this.audio.srcObject = stream;
    } else {
      this.boosted = createBoostedPlayback(stream);
      this.audio.srcObject = this.boosted.stream;
    }

    this.setSpeaker(speaker);
    void this.audio.play();
  }

  public override setVolume(volume: number): void {
    if (this.boosted) {
      this.boosted.gain.gain.value = volume * voicePlaybackGain;

      return;
    }

    super.setVolume(volume);
  }

  // The meter reads the stream before the volume, so a silenced voice still moves the glow.
  public level(): number {
    return this.meter.level();
  }

  public spectrum(into: Float32Array): void {
    this.meter.spectrum(into);
  }

  public stop(): void {
    this.meter.close();
    this.audio.pause();
    this.audio.srcObject = null;

    if (this.boosted) {
      this.boosted.anchor.pause();
      this.boosted.anchor.srcObject = null;
      void this.boosted.context.close();
    }
  }
}

const playVoice = (
  stream: MediaStream,
  speaker: string | null,
): VoicePlayback => new BrowserPlayback(stream, speaker);

// The page's own pieces: the system microphone, a peer connection, and an audio element for the voice.
export const browserConversationEnvironment: ConversationEnvironment = {
  openMicrophone,
  createPeer: () => new BrowserPeer(),
  ...(typeof AudioContext !== 'undefined' && {
    openPcm: () => new AudioContext(),
  }),
  playVoice,
  playSample: (url, speaker) => new BrowserSamplePlayback(url, speaker),
  playCue: playBrowserCue,
};

// Whether this page can carry a call: it has a microphone to ask for and a peer connection to make.
export const browserCarriesAudio = (): boolean =>
  typeof RTCPeerConnection !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  navigator.mediaDevices !== undefined;
