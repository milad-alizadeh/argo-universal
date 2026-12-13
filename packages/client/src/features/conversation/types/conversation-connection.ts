import type { AppDiagnostic, ConversationStatus } from '@repo/contracts';
import type { SharedValue } from 'react-native-reanimated';
import type { ConversationDeviceChoice } from '../stores/conversation-device-choice';

/*
 * The App's side of a Conversation: the microphone, the speaker and the peer connection to the Conversation provider (ADR-0064).
 * The Server only relays the offer and the answer, so this is all the audio the App needs.
 */
export interface ConversationConnection {
  observeDiagnostics?: (
    record: (event: AppDiagnostic, at?: number) => void,
  ) => (() => void) | undefined;
  packetCounts?: () => Promise<
    Extract<AppDiagnostic, { kind: 'rtp' }> | undefined
  >;
  // Opens the connection and returns the offer the Conversation provider answers.
  createOffer: () => Promise<string>;
  // The next offer captures PCM at the environment's PCM clock rate. Absent where this App cannot carry a PCM call.
  armPcm?: () => void;
  // That rate, once the offer has opened the clock. Undefined for a media-track call.
  sampleRate?: () => number | undefined;
  // Completes the connection with the provider's answer.
  accept: (answer: string, conversationId?: string) => Promise<void>;
  // The Server's Conversation this App has answered with its own media peer.
  conversationId: () => string | undefined;
  failedConversationId: () => string | undefined;
  // The answered Conversation whose voice never connected: no route to the provider from this network.
  unreachedConversationId: () => string | undefined;
  // Plays the start cue the moment the person asks for a call, before the microphone opens; `cueConnected` then stays quiet.
  cueStarting: () => void;
  // Marks the answered call as connected with its cue, once, unless `cueStarting` already played it; `close` then plays the ended cue.
  cueConnected: () => void;
  // Stops the microphone sending sound without ending the call. A connection with no call running ignores it.
  setMicrophoneMuted: (muted: boolean) => void;
  // Sets the voice's output volume to zero, or back, without ending the call. A connection with no call running ignores it.
  setSpeakerMuted: (muted: boolean) => void;
  // What is muted now. The connection is the only owner of this: every call starts unmuted, and so does the time after one.
  mutes: () => ConversationMutes;
  // Calls the listener when the answered Conversation, mutes, or media peer state changes.
  subscribe: (listener: () => void) => () => void;
  // Uses this microphone and speaker from the next call on, and moves a running call to them; null follows the system.
  chooseDevices: (choice: ConversationDeviceChoice) => Promise<void>;
  // Plays the voice at this volume and sends the microphone at this gain, from the next call on and in a running one at once.
  setSound: (sound: VoiceSound) => void;
  // How loud the microphone and the voice are right now, from 0 to 1. Levels stay in the App and never reach the Server.
  levels: () => VoiceLevels;
  // How loud each band of speech is right now, for the microphone and the voice; the same buffers each read, refilled.
  spectrum?: () => VoiceSpectrum;
  // On a phone, both voices' bands as native code writes them on the UI thread. The Band reads this in place of `spectrum`.
  bands?: SharedValue<VoiceBands>;
  // Hangs up and releases the microphone. A preview plays on.
  close: () => void;
  // Plays a voice's sample from its address, in place of any preview, until it ends or the preview is let go of.
  playSample: (url: string) => void;
  // Stops the preview.
  endPreview: () => void;
}

// The volume and microphone gain the person chose, in percent, as the Server keeps them.
export type VoiceSound = Pick<ConversationStatus, 'volume' | 'microphoneGain'>;

export interface ConversationMutes {
  microphone: boolean;
  speaker: boolean;
}

export interface VoiceLevels {
  input: number;
  output: number;
}

// The glow responds to the louder of the microphone and the voice.
export const conversationLevel = (
  connection: Pick<ConversationConnection, 'levels'> | null,
): number => {
  const levels = connection?.levels();

  return levels ? Math.max(levels.input, levels.output) : 0;
};

// Flips the microphone's mute from what the connection holds, for a press made outside the App's pages.
export const toggleMicrophone = (
  connection: Pick<ConversationConnection, 'mutes' | 'setMicrophoneMuted'>,
): void => connection.setMicrophoneMuted(!connection.mutes().microphone);

// How many bands of speech a spectrum holds, low to high.
export const spectrumBands = 16;

// Each band from 0 to 1, low to high. Read each frame by the band; never stored, never sent.
export interface VoiceSpectrum {
  input: Float32Array;
  output: Float32Array;
}

export const silentSpectrum = (): VoiceSpectrum => ({
  input: new Float32Array(spectrumBands),
  output: new Float32Array(spectrumBands),
});

// Each voice's bands from 0 to 1, low to high, as the Band's step reads them on the UI thread.
export interface VoiceBands {
  user: readonly number[];
  agent: readonly number[];
}

/*
 * What moves the Band. A page's analysers live on the JS thread, so it gives a function the Band calls each frame. A
 * phone's levels are made natively and written on the UI thread, so it gives the shared value they land in.
 */
export type SpectrumSource = (() => VoiceSpectrum) | SharedValue<VoiceBands>;
