import type { ConversationStatus } from '@repo/contracts';
import type { ConversationDeviceChoice } from '../stores/conversation-device-choice';

/*
 * The App's side of a Conversation: the microphone, the speaker and the peer connection to the Conversation provider (ADR-0064).
 * The Server only relays the offer and the answer, so this is all the audio the App needs.
 */
export interface ConversationConnection {
  // Opens the connection and returns the offer the Conversation provider answers.
  createOffer: () => Promise<string>;
  // Completes the connection with the provider's answer.
  accept: (answer: string, conversationId?: string) => Promise<void>;
  // The Server's Conversation this App has answered with its own media peer.
  conversationId: () => string | undefined;
  failedConversationId: () => string | undefined;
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
