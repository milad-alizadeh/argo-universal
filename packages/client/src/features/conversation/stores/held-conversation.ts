import type {
  VoiceLevels,
  VoiceSound,
  VoiceSpectrum,
} from '../types/conversation-connection';
import {
  MicrophoneUnavailable,
  type Microphone,
  type ConversationEnvironment,
  type VoicePeer,
  type VoicePlayback,
} from '../types/conversation-environment';
import type { ConversationDeviceChoice } from './conversation-device-choice';

// The chosen microphone, or the system's when the chosen one is gone, so a missing device never fails the call.
export const openChosen = (
  environment: Pick<ConversationEnvironment, 'openMicrophone'>,
  device: string | null,
  sampleRate?: number,
): Promise<Microphone> =>
  environment
    .openMicrophone(device, sampleRate)
    .catch(() =>
      device === null
        ? Promise.reject(new MicrophoneUnavailable())
        : environment.openMicrophone(null, sampleRate),
    )
    .catch(() => {
      throw new MicrophoneUnavailable();
    });

// The voice's volume and the microphone's gain, where 1 leaves each as it is.
export interface HeldSound {
  volume: number;
  gain: number;
}

const percent = 100;

// The sound the Server sends, in percent, as a call holds it.
export const heldSoundOf = ({
  volume,
  microphoneGain,
}: VoiceSound): HeldSound => ({
  volume: volume / percent,
  gain: microphoneGain / percent,
});

export const sameHeldSound = (a: HeldSound, b: HeldSound): boolean =>
  a.volume === b.volume && a.gain === b.gain;

// What one call holds until it is released: the microphone, the peer and the voice's playback.
export class HeldConversation<Stream = MediaStream> {
  public playback: VoicePlayback | undefined;
  private speakerMuted = false;
  private microphoneMuted = false;
  // While a cue rings with the microphone open, it sends silence, so the provider never hears the cue.
  private cueHold: ReturnType<typeof setTimeout> | undefined;
  private cueHoldUntil = 0;
  private released = false;

  public constructor(
    private microphone: Microphone,
    public readonly peer: VoicePeer<Stream>,
    private sound: HeldSound,
  ) {
    microphone.setGain(sound.gain);
  }

  public play(playback: VoicePlayback): void {
    this.playback = playback;
    this.setSpeakerMuted(this.speakerMuted);
  }

  public setSpeakerMuted(muted: boolean): void {
    this.speakerMuted = muted;
    this.playback?.setVolume(muted ? 0 : this.sound.volume);
  }

  // A new volume is heard at once; a new gain changes what the peer sends.
  public async setSound(sound: HeldSound): Promise<void> {
    const gainChanged = sound.gain !== this.sound.gain;
    this.sound = sound;
    this.setSpeakerMuted(this.speakerMuted);

    if (gainChanged) await this.regain();
  }

  private async regain(): Promise<void> {
    this.microphone.setGain(this.sound.gain);
    await this.peer.replaceMicrophone(this.microphone);
  }

  public setMicrophoneMuted(muted: boolean): void {
    this.microphoneMuted = muted;
    this.applyMicrophoneMute();
    this.peer.setMicrophoneMuted?.(muted);
  }

  // Sends silence for this long without changing the person's mute, then the microphone as they left it.
  public holdMicrophone(ms: number): void {
    const until = Date.now() + ms;

    // A hold already running longer keeps its end.
    if (this.cueHold !== undefined && until <= this.cueHoldUntil) return;
    clearTimeout(this.cueHold);
    this.cueHoldUntil = until;
    this.cueHold = setTimeout(() => {
      this.cueHold = undefined;
      this.applyMicrophoneMute();
    }, ms);
    this.applyMicrophoneMute();
  }

  private silent(): boolean {
    return this.microphoneMuted || this.cueHold !== undefined;
  }

  private applyMicrophoneMute(): void {
    if (!this.released) this.microphone.setMuted(this.silent());
  }

  // Moves the running call to the devices just chosen, live.
  public async follow(
    previous: ConversationDeviceChoice,
    choice: ConversationDeviceChoice,
    environment: Pick<ConversationEnvironment, 'openMicrophone'>,
  ): Promise<void> {
    if (choice.speaker !== previous.speaker) this.moveSpeaker(choice.speaker);

    if (choice.microphone !== previous.microphone)
      await this.moveMicrophone(environment, choice.microphone);
  }

  private moveSpeaker(speaker: string | null): void {
    this.playback?.setSpeaker(speaker);
  }

  // When the new microphone cannot open, the call keeps the one it has.
  private async moveMicrophone(
    environment: Pick<ConversationEnvironment, 'openMicrophone'>,
    device: string | null,
  ): Promise<void> {
    const microphone = await environment
      .openMicrophone(device)
      .catch(() => null);

    if (microphone) await this.swapMicrophone(microphone);
  }

  // Sends the new microphone up in the old one's place, muted as the old one was, then lets the old one go.
  private async swapMicrophone(microphone: Microphone): Promise<void> {
    if (this.released) return microphone.stop();

    microphone.setMuted(this.silent());
    microphone.setGain(this.sound.gain);
    await this.peer.replaceMicrophone(microphone);
    const previous = this.microphone;
    this.microphone = microphone;
    previous.stop();
  }

  public levels(): VoiceLevels {
    return {
      input: this.microphone.level?.() ?? 0,
      output: this.playback?.level?.() ?? 0,
    };
  }

  public spectrum(into: VoiceSpectrum): void {
    into.input.fill(0);
    into.output.fill(0);
    this.microphone.spectrum?.(into.input);

    this.playback?.spectrum?.(into.output);
  }

  public release(): void {
    this.released = true;
    clearTimeout(this.cueHold);
    this.playback?.stop();
    this.microphone.stop();
    this.peer.close();
  }
}
