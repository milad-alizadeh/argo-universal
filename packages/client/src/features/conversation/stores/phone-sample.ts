import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import type { VoicePlayback } from '../types/conversation-environment';
import { configureConversationAudio } from './phone-conversation-audio';

/*
 * A voice's sample, as the account lists it, on the phone's own route. It sets the call's audio mode, because any other
 * mode would replace a live call's, and keeps the session active when it ends, as a cue does, so a call never goes quiet.
 */
export class PhoneSamplePlayback implements VoicePlayback {
  private readonly player: AudioPlayer;
  private stopped = false;

  public constructor(url: string, configureNative?: () => void) {
    this.player = createAudioPlayer(
      { uri: url },
      { keepAudioSessionActive: true },
    );
    void configureConversationAudio(setAudioModeAsync, configureNative).then(
      () => {
        if (!this.stopped) this.player.play();
      },
    );
  }

  public setVolume(volume: number): void {
    this.player.volume = volume;
  }

  // The phone's own route decides.
  public setSpeaker(): void {}

  public level(): number {
    return 0;
  }

  public stop(): void {
    this.stopped = true;
    this.player.pause();
    this.player.release();
  }
}
