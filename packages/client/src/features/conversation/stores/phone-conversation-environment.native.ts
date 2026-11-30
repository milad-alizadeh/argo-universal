import { setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import {
  mediaDevices,
  RTCPeerConnection,
  RTCSessionDescription,
  type MediaStream as PhoneStream,
} from 'react-native-webrtc';
import type {
  ConversationEnvironment,
  Microphone,
  VoicePeer,
  VoicePlayback,
} from '../types/conversation-environment';
import {
  firstVoiceStream,
  microphoneReplacer,
  offerWithCandidates,
  watchPeerFailure,
} from './peer-media';
import {
  configureConversationAudio,
  openPhoneCapture,
} from './phone-conversation-audio';
import { PhoneLevelSampler } from './phone-level-sampler';
import { requestPhoneSpeakerRoute } from './phone-speaker-route';

// The levels the peer's stats gave last. A phone has no AnalyserNode, so the band is moved by these.
const levels = { input: 0, output: 0 };

// A stats level is linear and speech sits low in it; the band expects speech to reach most of its height.
const bandLevelGain = 1.5;

const bandLevelOf = (level: number): number =>
  Math.min(1, Math.sqrt(level) * bandLevelGain);

class PhoneMicrophone implements Microphone {
  private muted = false;

  public constructor(public readonly stream: PhoneStream) {}

  public stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.stream.release();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;

    for (const track of this.stream.getAudioTracks()) track.enabled = !muted;
  }

  // The microphone is sent as the phone gives it.
  public setGain(): void {}

  public level(): number {
    return this.muted ? 0 : bandLevelOf(levels.input);
  }

  public spectrum(into: Float32Array): void {
    into.fill(this.level());
  }
}

const streamOf = (microphone: Microphone): PhoneStream => {
  if (!(microphone instanceof PhoneMicrophone))
    throw new Error('Not a phone microphone.');

  return microphone.stream;
};

class PhonePeer implements VoicePeer<PhoneStream> {
  private readonly connection = new RTCPeerConnection();
  private readonly levelSampler = new PhoneLevelSampler(
    () => this.connection.getStats(),
    levels,
  );

  public async offer(microphone: Microphone): Promise<string> {
    const stream = streamOf(microphone);

    for (const track of stream.getTracks())
      this.connection.addTrack(track, stream);

    const offer = await offerWithCandidates(this.connection);

    this.levelSampler.start();

    return offer;
  }

  public replaceMicrophone = microphoneReplacer(this.connection, streamOf);

  public async accept(answer: string): Promise<void> {
    await this.connection.setRemoteDescription(
      new RTCSessionDescription({ type: 'answer', sdp: answer }),
    );
  }

  public onFailure(listener: () => void): void {
    watchPeerFailure(this.connection, listener);
  }

  public onVoice(listener: (stream: PhoneStream) => void): void {
    this.connection.addEventListener('track', firstVoiceStream(listener));
  }

  public close(): void {
    this.levelSampler.stop();
    this.connection.close();
  }
}

/*
 * The voice on a phone plays by itself once its track arrives. Set the route once:
 * reapplying the audio session category during playback stalls jitter-buffer output.
 */
class PhonePlayback implements VoicePlayback {
  private readonly cancelSpeakerRoute =
    Platform.OS === 'ios'
      ? requestPhoneSpeakerRoute(
          () => void configureConversationAudio(setAudioModeAsync),
        )
      : undefined;

  public constructor(private readonly stream: PhoneStream) {}

  public setVolume(volume: number): void {
    for (const track of this.stream.getAudioTracks()) track._setVolume(volume);
  }

  // The phone's own route decides.
  public setSpeaker(): void {}

  public level(): number {
    return bandLevelOf(levels.output);
  }

  public spectrum(into: Float32Array): void {
    into.fill(this.level());
  }

  public stop(): void {
    this.cancelSpeakerRoute?.();
  }
}

// The phone does not play stored greetings yet.
const noPlayback: VoicePlayback = {
  stop: () => {},
  setVolume: () => {},
  setSpeaker: () => {},
  level: () => 0,
  spectrum: (into) => void into.fill(0),
};

const capturePhoneMicrophone = (): Promise<PhoneStream> =>
  mediaDevices.getUserMedia({ audio: true });

const environment: ConversationEnvironment<PhoneStream> = {
  openMicrophone: async () => {
    const stream = await (Platform.OS === 'ios'
      ? openPhoneCapture(setAudioModeAsync, capturePhoneMicrophone)
      : capturePhoneMicrophone());

    return new PhoneMicrophone(stream);
  },
  openSilence: () => {
    throw new Error('A phone plays no voice preview yet.');
  },
  createPeer: () => new PhonePeer(),
  playVoice: (stream) => new PhonePlayback(stream),
  recordVoice: () => null,
  playClip: () => noPlayback,
};

export const phoneConversationEnvironment: ConversationEnvironment<PhoneStream> | null =
  Platform.OS === 'ios' || (__DEV__ && Platform.OS === 'android')
    ? environment
    : null;
