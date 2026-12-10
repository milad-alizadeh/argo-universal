import type { AppDiagnostic } from '@repo/contracts';
import type { SharedValue } from 'react-native-reanimated';
import type { VoiceBands } from './conversation-connection';

// The microphone as the connection uses it: something to let go of. The browser's own carries the sound.
export interface Microphone {
  stop: () => void;
  setMuted: (muted: boolean) => void;
  // Raises or lowers the sound before it is sent; 1 sends it exactly as the microphone gives it.
  setGain: (gain: number) => void;
  // Web's analyser level, from 0 to 1. A phone reads the peer's native stats instead.
  level?: () => number;
  spectrum?: (into: Float32Array) => void;
}

// The voice as it plays: something to silence, to move to another speaker, and to let go of.
export interface VoicePlayback {
  stop: () => void;
  // 0 is silent and 1 is full.
  setVolume: (volume: number) => void;
  // null is the system's speaker.
  setSpeaker: (speaker: string | null) => void;
  level?: () => number;
  spectrum?: (into: Float32Array) => void;
}

/*
 * The short sounds that mark a call's moments: it connected, it ended, and the microphone was muted or unmuted
 * (docs/research/conversation-call-feedback.md). Each plays where the voice plays, so it follows the chosen speaker.
 */
export type ConversationCue = 'start' | 'ended' | 'mute' | 'unmute';

// Where a PCM call's audio keeps time: capture and playback both run at its sampleRate. A browser's is its AudioContext.
export interface PcmClock {
  readonly sampleRate: number;
  close: () => Promise<void> | void;
}

// A peer connection reduced to what a call needs.
export interface VoicePeer<Stream = MediaStream> {
  observeDiagnostics?: (
    record: (event: AppDiagnostic, at?: number) => void,
  ) => () => void;
  packetCounts?: () => Promise<
    Extract<AppDiagnostic, { kind: 'rtp' }> | undefined
  >;
  // Sends the microphone up and opens the channel the provider expects; returns the complete offer.
  offer: (microphone: Microphone) => Promise<string>;
  // Grok voice captures and plays PCM16 on this clock, at its sampleRate. Absent for a media-track provider.
  usePcm?: (clock: PcmClock) => void;
  // Playback that is not a remote media track, such as PCM queued on a data channel.
  onPlayback?: (listener: (playback: VoicePlayback) => void) => void;
  // Sends another microphone's sound up in place of the one sending now, without a new offer.
  replaceMicrophone: (microphone: Microphone) => Promise<void>;
  // A muted track can still report input in native peer stats. Keep those levels silent until it is unmuted.
  setMicrophoneMuted?: (muted: boolean) => void;
  accept: (answer: string) => Promise<void>;
  // Calls the listener with the voice's sound when it arrives.
  onVoice: (listener: (stream: Stream) => void) => void;
  // Reports terminal loss of media. A transient disconnection can recover on the existing peer.
  onFailure?: (listener: () => void) => void;
  // Reports the first time media connects to the provider.
  onConnected: (listener: () => void) => void;
  close: () => void;
}

// What the connection needs from the browser, so a test can stand in for it.
export interface ConversationEnvironment<Stream = MediaStream> {
  /*
   * Opens this microphone, or the system's for null; fails when it is refused or gone.
   * sampleRate is the WebRTC guide's capture rate: mono, with echo cancellation, at that rate.
   */
  openMicrophone: (
    device: string | null,
    sampleRate?: number,
  ) => Promise<Microphone>;
  createPeer: () => VoicePeer<Stream>;
  // Absent where this App cannot carry a PCM call. Made before the microphone opens, which captures at its rate.
  openPcm?: () => PcmClock;
  playVoice: (stream: Stream, speaker: string | null) => VoicePlayback;
  // Plays a voice's sample from its address on this speaker, or the system's for null.
  playSample: (url: string, speaker: string | null) => VoicePlayback;
  // Plays a call's cue once on this speaker, or the system's for null, at a volume from 0 to 1. Absent where none plays.
  playCue?: (
    cue: ConversationCue,
    speaker: string | null,
    volume: number,
  ) => void;
  bands?: SharedValue<VoiceBands>;
}

// The microphone was refused or is missing; the call cannot start.
export class MicrophoneUnavailable extends Error {
  public constructor() {
    super('Microphone access is needed to talk.');
  }
}
