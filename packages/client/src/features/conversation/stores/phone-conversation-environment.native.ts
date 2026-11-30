import { installOnUIRuntime, requireOptionalNativeModule } from 'expo';
import { setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import {
  mediaDevices,
  RTCPeerConnection,
  RTCSessionDescription,
  type MediaStream as PhoneStream,
} from 'react-native-webrtc';
import { createSerializable, getUIRuntimeHolder } from 'react-native-worklets';
import type { VoiceBands } from '../types/conversation-connection';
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
} from './peer-media';
import { phoneBandsOf, PhoneLevels, type LevelsNative } from './phone-levels';
import { requestPhoneSpeakerRoute } from './phone-speaker-route';

function configureConversationAudio(): void {
  void setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: true,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
    allowsBackgroundRecording: true,
  }).catch((cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);

    console.error('Could not configure iPhone Conversation audio', message);
  });
}

// Reads the peer's levels natively; null on Android and on a build made before the module.
const native = requireOptionalNativeModule<LevelsNative>(
  'ArgoConversationLevels',
);

const silent: VoiceBands = { user: [0], agent: [0] };

/*
 * Both voices' bands, written on the UI thread by `onLevels` and read there by the Band's step. A phone has no
 * AnalyserNode, so the band is moved by these, and the JS thread takes no part in a reading.
 */
const bands = makeMutable(silent);

// The peer's stats still carry a muted microphone's level, so `onLevels` silences it.
const microphoneMuted = makeMutable(false);

// Expo calls a worklet on the UI runtime once it is installed there.
if (native) installOnUIRuntime(getUIRuntimeHolder());

// What `ArgoConversationLevels` calls on the UI runtime with each reading.
const onLevels = createSerializable((input: number, output: number): void => {
  'worklet';

  bands.set(phoneBandsOf({ input, output }, microphoneMuted.get()));
});

class PhoneMicrophone implements Microphone {
  public constructor(public readonly stream: PhoneStream) {
    microphoneMuted.set(false);
  }

  public stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.stream.release();
  }

  public setMuted(muted: boolean): void {
    microphoneMuted.set(muted);

    for (const track of this.stream.getAudioTracks()) track.enabled = !muted;
  }

  // The microphone is sent as the phone gives it.
  public setGain(): void {}

  public level(): number {
    return bands.get().user[0] ?? 0;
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
  private readonly levels = new PhoneLevels(native, onLevels);

  public async offer(microphone: Microphone): Promise<string> {
    const stream = streamOf(microphone);

    for (const track of stream.getTracks())
      this.connection.addTrack(track, stream);

    const offer = await offerWithCandidates(this.connection);

    // The id react-native-webrtc keeps this connection under, which the native module finds it by.
    this.levels.start(this.connection._pcId);

    return offer;
  }

  public replaceMicrophone = microphoneReplacer(this.connection, streamOf);

  public async accept(answer: string): Promise<void> {
    await this.connection.setRemoteDescription(
      new RTCSessionDescription({ type: 'answer', sdp: answer }),
    );
  }

  public onVoice(listener: (stream: PhoneStream) => void): void {
    this.connection.addEventListener('track', firstVoiceStream(listener));
  }

  public close(): void {
    this.levels.stop();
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
      ? requestPhoneSpeakerRoute(configureConversationAudio)
      : undefined;

  public constructor(private readonly stream: PhoneStream) {}

  public setVolume(volume: number): void {
    for (const track of this.stream.getAudioTracks()) track._setVolume(volume);
  }

  // The phone's own route decides.
  public setSpeaker(): void {}

  public level(): number {
    return bands.get().agent[0] ?? 0;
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

const environment: ConversationEnvironment<PhoneStream> = {
  openMicrophone: async () =>
    new PhoneMicrophone(await mediaDevices.getUserMedia({ audio: true })),
  openSilence: () => {
    throw new Error('A phone plays no voice preview yet.');
  },
  createPeer: () => new PhonePeer(),
  playVoice: (stream) => new PhonePlayback(stream),
  recordVoice: () => null,
  playClip: () => noPlayback,
  bands,
};

export const phoneConversationEnvironment: ConversationEnvironment<PhoneStream> | null =
  Platform.OS === 'ios' || (__DEV__ && Platform.OS === 'android')
    ? environment
    : null;
