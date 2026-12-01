import type { VoicePlayback } from '../types/conversation-environment';
import { AudioElementPlayback } from './speaker-sink';

// A voice's sample, as the account lists it, playing on an audio element; it has no level to show, as no band is drawn for a preview.
export class BrowserSamplePlayback
  extends AudioElementPlayback
  implements VoicePlayback
{
  public constructor(url: string, speaker: string | null) {
    super(new Audio(url));
    this.setSpeaker(speaker);
    this.audio.play().catch(() => {});
  }

  public level(): number {
    return 0;
  }

  public spectrum(into: Float32Array): void {
    into.fill(0);
  }

  public stop(): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
  }
}
