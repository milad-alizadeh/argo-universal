import type { VoicePlayback } from '../types/conversation-environment';
import type { HeldSound } from './held-conversation';

/*
 * The one preview a connection holds: a voice's sample playing. A new one, a call's offer or `end` stops the old one.
 */
export class ConnectionPreview {
  private sample: VoicePlayback | undefined;

  // Plays a sample in place of any preview.
  public play(playback: VoicePlayback): void {
    this.end();
    this.sample = playback;
  }

  public setSound(sound: HeldSound): void {
    this.sample?.setVolume(sound.volume);
  }

  public end(): void {
    this.sample?.stop();
    this.sample = undefined;
  }
}
