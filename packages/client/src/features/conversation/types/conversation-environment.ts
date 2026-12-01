import type { VoicePreviewClip } from '@repo/contracts';
import type { SharedValue } from 'react-native-reanimated';
import type { VoiceBands } from './conversation-connection';

// The microphone as the connection uses it: something to let go of. The browser's own carries the sound.
export interface Microphone {
  stop: () => void;
  setMuted: (muted: boolean) => void;
  // Raises or lowers the sound before it is sent; 1 sends it exactly as the microphone gives it.
  setGain: (gain: number) => void;
  // How loud it is now, from 0 to 1.
  level: () => number;
  // Writes how loud each band of speech is now into `into`, low to high, each from 0 to 1.
  spectrum: (into: Float32Array) => void;
}

// The voice as it plays: something to silence, to move to another speaker, and to let go of.
export interface VoicePlayback {
  stop: () => void;
  // 0 is silent and 1 is full.
  setVolume: (volume: number) => void;
  // null is the system's speaker.
  setSpeaker: (speaker: string | null) => void;
  level: () => number;
  spectrum: (into: Float32Array) => void;
}

// The voice being recorded, to keep as a preview's greeting (ADR-0064).
export interface VoiceRecording {
  // Stops recording and returns what was heard as a clip; null when nothing could be recorded.
  finish: () => Promise<VoicePreviewClip | null>;
  // Stops recording and throws what was heard away.
  cancel: () => void;
}

// A peer connection reduced to what a call needs.
export interface VoicePeer<Stream = MediaStream> {
  // Sends the microphone up and opens the channel the provider expects; returns the complete offer.
  offer: (microphone: Microphone) => Promise<string>;
  // Sends another microphone's sound up in place of the one sending now, without a new offer.
  replaceMicrophone: (microphone: Microphone) => Promise<void>;
  accept: (answer: string) => Promise<void>;
  // Calls the listener with the voice's sound when it arrives.
  onVoice: (listener: (stream: Stream) => void) => void;
  // Reports terminal loss of media. A transient disconnection can recover on the existing peer.
  onFailure?: (listener: () => void) => void;
  close: () => void;
}

// What the connection needs from the browser, so a test can stand in for it.
export interface ConversationEnvironment<Stream = MediaStream> {
  // Opens this microphone, or the system's for null; fails when it is refused or gone.
  openMicrophone: (device: string | null) => Promise<Microphone>;
  // Silence to send in place of the microphone, for a connection that only listens.
  openSilence: () => Microphone;
  createPeer: () => VoicePeer<Stream>;
  playVoice: (stream: Stream, speaker: string | null) => VoicePlayback;
  // Records the voice as it arrives; null where the page cannot record.
  recordVoice: (stream: Stream) => VoiceRecording | null;
  // Plays a stored greeting on this speaker, or the system's for null.
  playClip: (clip: VoicePreviewClip, speaker: string | null) => VoicePlayback;
  // Where native code writes both voices' bands on the UI thread; only a phone has it.
  bands?: SharedValue<VoiceBands>;
}

// The microphone was refused or is missing; the call cannot start.
export class MicrophoneUnavailable extends Error {
  public constructor() {
    super('Microphone access is needed to talk.');
  }
}
