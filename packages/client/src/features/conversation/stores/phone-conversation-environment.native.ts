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
  openPhoneCapture,
} from './phone-conversation-audio';
import { playPhoneCue } from './phone-cue';
import {
  PhonePcmMicrophone,
  PhonePcmVoice,
  phonePcmRate,
  type PcmVoiceNative,
} from './phone-pcm-voice';
import { PhoneSamplePlayback } from './phone-sample';
import { requestPhoneSpeakerRoute } from './phone-speaker-route';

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
}

const levels = requireOptionalNativeModule<LevelsNative>(
  'ArgoConversationLevels',
);

const pcmVoice = requireOptionalNativeModule<PcmVoiceNative>('ArgoPcmVoice');

const RtpReport = z.object({
  type: z.enum(['outbound-rtp', 'inbound-rtp']),
  kind: z.string().optional(),
  mediaType: z.string().optional(),
  packetsSent: z.number().int().nonnegative().optional(),
  packetsReceived: z.number().int().nonnegative().optional(),
});

function recordNativeDiagnostic(
  event: z.input<typeof NativeConversationDiagnostic>,
  record: (event: AppDiagnostic, at: number) => void,
): void {
  const parsed = NativeConversationDiagnostic.safeParse(event);

  if (!parsed.success) {
    console.error('Ignored an invalid native Conversation diagnostic');

    return;
  }

  const { kind, state, at } = parsed.data;
  record({ kind, state }, at);
}

const allowHapticsDuringRecording = (): void =>
  levels?.allowHapticsDuringRecording?.();

const silentBands: VoiceBands = { user: [0], agent: [0] };

const bands = makeMutable(silentBands);

if (levels?.startWithBands) installOnUIRuntime(getUIRuntimeHolder());

const onLevels = createSerializable((input: number, output: number): void => {
  'worklet';

  bands.set({ user: [input], agent: [output] });
});

class PhoneMicrophone implements Microphone {
  public constructor(public readonly stream: PhoneStream) {}

  public stop(): void {
    for (const track of this.stream.getTracks()) track.stop();
    this.stream.release();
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
  private closed = false;
  private microphoneMuted = false;
  private pcm:
    | { voice: PhonePcmVoice; microphone: PhonePcmMicrophone }
    | undefined;
  private playbackListener: ((playback: VoicePlayback) => void) | undefined;

  // The microphone opened at the clock's rate is the PCM one, so the offer reads which call this is from it.
  public usePcm(): void {}

  public onPlayback(listener: (playback: VoicePlayback) => void): void {
    this.playbackListener = listener;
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
      ? levels.addListener('conversationDiagnostic', (event) =>
          recordNativeDiagnostic(event, record),
        )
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

  // Grok voice: PCM16 on the xai-voice data channel, as a browser sends it, and no media track. The glow reads the PCM.
  private offerPcm(
    microphone: PhonePcmMicrophone,
    native: PcmVoiceNative,
  ): Promise<string> {
    const channel = this.connection.createDataChannel(grokVoiceChannel, {
      ordered: true,
    });

    bands.set(silentBands);

    const voice = new PhonePcmVoice({
      native,
      channel,
      microphone,
      announce: (playback): void => this.playbackListener?.(playback),
      onLevels: (input, output): void => {
        if (!conversationPartOff('levels'))
          bands.set({ user: [input], agent: [output] });
      },
    });

    this.pcm = { voice, microphone };

    return offerWithCandidates(this.connection, {
      label: grokVoiceChannel,
      ordered: true,
      opened: true,
    });
  }

  private readonly replaceTrack = microphoneReplacer(this.connection, streamOf);

  // A PCM call keeps the microphone it opened with: its audio is not a track another microphone can take over.
  public replaceMicrophone = async (microphone: Microphone): Promise<void> => {
    if (!this.pcm) return this.replaceTrack(microphone);

    if (microphone !== this.pcm.microphone)
      throw new Error('A Grok voice call keeps its microphone.');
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
    this.pcm?.voice.stop();
    this.pcm = undefined;
    levels?.stop(this.connection._pcId);
    this.connection.close();
  }
}

function countAudioPackets(
  reports: Iterable<z.input<typeof RtpReport>>,
): Extract<AppDiagnostic, { kind: 'rtp' }> | undefined {
  const counts = { kind: 'rtp' as const, sent: 0, received: 0 };
  let found = false;

  for (const value of reports) {
    const parsed = RtpReport.safeParse(value);

    if (!parsed.success || !isAudioRtp(parsed.data)) continue;
    const { type, packetsSent, packetsReceived } = parsed.data;
    counts.sent += type === 'outbound-rtp' ? (packetsSent ?? 0) : 0;
    counts.received += type === 'inbound-rtp' ? (packetsReceived ?? 0) : 0;
    found ||= packetsSent !== undefined || packetsReceived !== undefined;
  }

  return found ? counts : undefined;
}

function isAudioRtp({ kind, mediaType }: z.infer<typeof RtpReport>): boolean {
  return kind === 'audio' || mediaType === 'audio';
}

/*
 * The voice on a phone plays by itself once its track arrives. Set the route once:
 * reapplying the audio session category during playback stalls jitter-buffer output.
 */
class PhonePlayback implements VoicePlayback {
  private readonly cancelSpeakerRoute =
    Platform.OS === 'ios'
      ? requestPhoneSpeakerRoute(
          () =>
            void configureConversationAudio(
              setAudioModeAsync,
              allowHapticsDuringRecording,
            ),
        )
      : undefined;

  public constructor(private readonly stream: PhoneStream) {}

  // The levels undo this volume, so the glow follows the voice as it arrives.
  public setVolume(volume: number): void {
    for (const track of this.stream.getAudioTracks()) {
      track._setVolume(volume);
      levels?.setVoiceVolume?.(track._peerConnectionId, volume);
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
  if (sampleRate !== undefined && pcmVoice)
    return PhonePcmMicrophone.open(pcmVoice, sampleRate);

  const stream = await (Platform.OS === 'ios'
    ? openPhoneCapture(
        setAudioModeAsync,
        capturePhoneMicrophone,
        allowHapticsDuringRecording,
      )
    : capturePhoneMicrophone());

  return new PhoneMicrophone(stream);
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
  playSample: (url) => new PhoneSamplePlayback(url),
  // The phone's own route decides the speaker, as it does for the voice.
  playCue: (cue, _speaker, volume) => playPhoneCue(cue, volume),
  bands,
};

export const phoneConversationEnvironment: ConversationEnvironment<PhoneStream> | null =
  Platform.OS === 'ios' || (__DEV__ && Platform.OS === 'android')
    ? environment
    : null;
