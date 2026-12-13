import {
  grokVoiceChannel,
  NativeConversationDiagnostic,
  type AppDiagnostic,
} from '@repo/contracts';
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
import { z } from 'zod';
import { conversationPartOff } from '../../../lib/conversation-isolate';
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
  peerStateWatchers,
} from './peer-media';
import {
  configureConversationAudio,
  ConversationAudioHold,
  deactivateConversationAudio,
  openPhoneCapture,
  recoverPhoneAudioAfterInterruption,
} from './phone-conversation-audio';
import { playPhoneCue, releasePhoneCues } from './phone-cue';
import { countAudioPackets, recordNativeDiagnostic } from './phone-diagnostics';
import {
  PhonePcmCall,
  PhonePcmMicrophone,
  phonePcmRate,
  type PcmVoiceNative,
} from './phone-pcm-voice';
import { PhoneSamplePlayback } from './phone-sample';
import { requestPhoneSpeakerRoute } from './phone-speaker-route';
import { voicePlaybackGain } from './voice-loudness';

interface LevelsNative {
  addListener: (
    event: 'conversationDiagnostic',
    listener: (event: z.input<typeof NativeConversationDiagnostic>) => void,
  ) => { remove: () => void };
  start: (peerConnectionId: number, microphoneMuted: boolean) => void;
  startWithBands?: (
    peerConnectionId: number,
    microphoneMuted: boolean,
    publish: typeof onLevels,
  ) => void;
  setMicrophoneMuted: (peerConnectionId: number, muted: boolean) => void;
  // Missing from native builds made before it; their glow reads the voice after its volume.
  setVoiceVolume?: (peerConnectionId: number, volume: number) => void;
  stop: (peerConnectionId: number) => void;
  supportsDiagnostics?: () => boolean;
  // Missing from native builds made before it; their calls play no haptics while recording.
  allowHapticsDuringRecording?: () => void;
  // Missing from native builds made before it; reactivates AVAudioSession after an iOS interruption ends.
  reactivateAudioSession?: () => void;
  // Missing from native builds made before it; deactivates AVAudioSession and RTCAudioSession once a call ends.
  deactivateAudioSession?: () => void;
  // Configures WebRTC + platform audio session for loudspeaker routing (when no headphones are connected) and haptics.
  configureConversationAudioSession?: () => void;
  // Missing from native builds made before it; the microphone's latest level, then the voice's.
  latestLevels?: () => [number, number];
  // Missing from native builds made before it; their levels rest while the App is in the background.
  setReadsInBackground?: (reads: boolean) => void;
}

const levels = requireOptionalNativeModule<LevelsNative>(
  'ArgoConversationLevels',
);

const pcmVoice = requireOptionalNativeModule<PcmVoiceNative>('ArgoPcmVoice');

const configureNativeAudioSession = (): void => {
  if (levels?.configureConversationAudioSession) {
    levels.configureConversationAudioSession();

    return;
  }

  levels?.allowHapticsDuringRecording?.();
};

const reactivateAudioSession = (): void => levels?.reactivateAudioSession?.();

const deactivateAudioSession = (): void => levels?.deactivateAudioSession?.();

const phoneAudioHold = new ConversationAudioHold((isCurrent) => {
  releasePhoneCues();

  if (Platform.OS === 'ios') {
    void deactivateConversationAudio(
      setAudioModeAsync,
      deactivateAudioSession,
      isCurrent,
    );
  }
});

// The louder of the call's two voices right now, from 0 to 1, as the Live Activity's wave reads it.
export const phoneVoiceLevel = (): number =>
  Math.max(0, ...(levels?.latestLevels?.() ?? []));

// The Live Activity is drawn outside the App, so its wave needs the levels read while the App is in the background.
export const readPhoneLevelsInBackground = (reads: boolean): void => {
  levels?.setReadsInBackground?.(reads);
};

const silentBands: VoiceBands = { user: [0], agent: [0] };

const bands = makeMutable(silentBands);

if (levels?.startWithBands) installOnUIRuntime(getUIRuntimeHolder());

const onLevels = createSerializable((input: number, output: number): void => {
  'worklet';

  bands.set({ user: [input], agent: [output] });
});

class PhoneMicrophone implements Microphone {
  public constructor(
    public readonly stream: PhoneStream,
    private readonly releaseAudio: () => void,
  ) {}

  public stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.stream.release();
    this.releaseAudio();
  }

  public setMuted(muted: boolean): void {
    for (const track of this.stream.getAudioTracks()) track.enabled = !muted;
  }

  // The microphone is sent as the phone gives it.
  public setGain(): void {}
}

const streamOf = (microphone: Microphone): PhoneStream => {
  if (!(microphone instanceof PhoneMicrophone))
    throw new Error('Not a phone microphone.');

  return microphone.stream;
};

class PhonePeer implements VoicePeer<PhoneStream> {
  private readonly connection = new RTCPeerConnection();
  private readonly releaseAudio = phoneAudioHold.acquire();
  private closed = false;
  private microphoneMuted = false;
  private readonly pcm = new PhonePcmCall((input, output) => {
    if (!conversationPartOff('levels'))
      bands.set({ user: [input], agent: [output] });
  });

  // The microphone opened at the clock's rate is the PCM one, so the offer reads which call this is from it.
  public usePcm(): void {}

  public onPlayback(listener: (playback: VoicePlayback) => void): void {
    this.pcm.onPlayback(listener);
  }

  public observeDiagnostics(
    record: (event: AppDiagnostic, at?: number) => void,
  ): () => void {
    const { connection } = this;

    const peer = (): void =>
      record({ kind: 'peer', state: connection.connectionState });

    const ice = (): void =>
      record({ kind: 'ice', state: connection.iceConnectionState });

    connection.addEventListener('connectionstatechange', peer);
    connection.addEventListener('iceconnectionstatechange', ice);
    peer();
    ice();

    const native = levels?.supportsDiagnostics?.()
      ? levels.addListener('conversationDiagnostic', (event) => {
          recordNativeDiagnostic(event, (diagnostic, at) => {
            record(diagnostic, at);

            if (
              Platform.OS === 'ios' &&
              diagnostic.kind === 'audio-interruption'
            ) {
              void recoverPhoneAudioAfterInterruption(
                diagnostic.state,
                setAudioModeAsync,
                {
                  reactivate: reactivateAudioSession,
                  allowHaptics: configureNativeAudioSession,
                },
              );
            }
          });
        })
      : undefined;

    return () => {
      connection.removeEventListener('connectionstatechange', peer);
      connection.removeEventListener('iceconnectionstatechange', ice);
      native?.remove();
    };
  }

  public async packetCounts(): Promise<
    Extract<AppDiagnostic, { kind: 'rtp' }> | undefined
  > {
    return countAudioPackets((await this.connection.getStats()).values());
  }

  public async offer(microphone: Microphone): Promise<string> {
    if (microphone instanceof PhonePcmMicrophone && pcmVoice)
      return this.offerPcm(microphone, pcmVoice);

    const stream = streamOf(microphone);

    for (const track of stream.getTracks())
      this.connection.addTrack(track, stream);

    const offer = await offerWithCandidates(this.connection);

    /*
     * `_pcId` is the id react-native-webrtc keeps this connection under. A closed peer must not start a reading.
     * Levels feed the glow and the row. With them isolated, nothing polls the peer connection.
     */
    if (!this.closed && !conversationPartOff('levels')) {
      bands.set(silentBands);

      if (levels?.startWithBands) {
        levels.startWithBands(
          this.connection._pcId,
          this.microphoneMuted,
          onLevels,
        );
      } else {
        levels?.start(this.connection._pcId, this.microphoneMuted);
      }
    }

    return offer;
  }

  // The glow reads the PCM.
  private offerPcm(
    microphone: PhonePcmMicrophone,
    native: PcmVoiceNative,
  ): Promise<string> {
    this.pcm.open(this.connection, microphone, native);
    bands.set(silentBands);

    return offerWithCandidates(this.connection, {
      label: grokVoiceChannel,
      ordered: true,
      opened: true,
    });
  }

  private readonly replaceTrack = microphoneReplacer(this.connection, streamOf);

  public replaceMicrophone = async (microphone: Microphone): Promise<void> => {
    if (!this.pcm.keeps(microphone)) return this.replaceTrack(microphone);
  };

  public setMicrophoneMuted(muted: boolean): void {
    this.microphoneMuted = muted;
    levels?.setMicrophoneMuted(this.connection._pcId, muted);
  }

  public async accept(answer: string): Promise<void> {
    await this.connection.setRemoteDescription(
      new RTCSessionDescription({ type: 'answer', sdp: answer }),
    );
  }

  private readonly watchers = peerStateWatchers(this.connection);
  public onFailure = this.watchers.onFailure;
  public onConnected = this.watchers.onConnected;

  public onVoice(listener: (stream: PhoneStream) => void): void {
    this.connection.addEventListener('track', firstVoiceStream(listener));
  }

  public close(): void {
    this.closed = true;
    this.pcm.stop();
    levels?.stop(this.connection._pcId);
    this.connection.close();
    this.releaseAudio();
  }
}

/*
 * The voice on a phone plays by itself once its track arrives. Set the route once:
 * reapplying the audio session category during playback stalls jitter-buffer output.
 */
class PhonePlayback implements VoicePlayback {
  private readonly cancelSpeakerRoute = requestPhoneSpeakerRoute(
    () =>
      void configureConversationAudio(
        setAudioModeAsync,
        configureNativeAudioSession,
      ),
  );

  public constructor(private readonly stream: PhoneStream) {}

  // The levels undo this volume, so the glow follows the voice as it arrives.
  public setVolume(volume: number): void {
    const applied = volume * voicePlaybackGain;

    for (const track of this.stream.getAudioTracks()) {
      track._setVolume(applied);
      levels?.setVoiceVolume?.(track._peerConnectionId, applied);
    }
  }

  // The phone's own route decides.
  public setSpeaker(): void {}

  public stop(): void {
    this.cancelSpeakerRoute?.();
  }
}

const capturePhoneMicrophone = (): Promise<PhoneStream> =>
  mediaDevices.getUserMedia({ audio: true });

const openPhoneMicrophone = async (
  sampleRate: number | undefined,
): Promise<Microphone> => {
  const releaseAudio = phoneAudioHold.acquire();

  try {
    if (sampleRate !== undefined && pcmVoice)
      return await PhonePcmMicrophone.open(pcmVoice, sampleRate, releaseAudio);

    const stream = await openPhoneCapture(
      setAudioModeAsync,
      capturePhoneMicrophone,
      configureNativeAudioSession,
    );

    return new PhoneMicrophone(stream, releaseAudio);
  } catch (cause) {
    releaseAudio();

    throw cause;
  }
};

// A phone has one route, so the device is the system's whichever is asked for.
const environment: ConversationEnvironment<PhoneStream> = {
  openMicrophone: (_device, sampleRate) => openPhoneMicrophone(sampleRate),
  createPeer: () => new PhonePeer(),
  // A build made before `argo-pcm-voice` cannot carry Grok voice.
  ...(pcmVoice && {
    openPcm: () => ({ sampleRate: phonePcmRate, close: () => {} }),
  }),
  playVoice: (stream) => new PhonePlayback(stream),
  playSample: (url) =>
    new PhoneSamplePlayback(url, configureNativeAudioSession),
  // The phone's own route decides the speaker, as it does for the voice.
  playCue: (cue, _speaker, volume) => playPhoneCue(cue, volume),
  bands,
};

export const phoneConversationEnvironment: ConversationEnvironment<PhoneStream> | null =
  Platform.OS === 'ios' || (__DEV__ && Platform.OS === 'android')
    ? environment
    : null;
