import type { SerializableRef } from 'react-native-worklets';
import type { VoiceBands, VoiceLevels } from '../types/conversation-connection';

// A stats level is linear and speech sits low in it; the band expects speech to reach most of its height.
const bandLevelGain = 1.5;

const bandLevelOf = (level: number): number => {
  'worklet';

  return Math.min(1, Math.sqrt(level) * bandLevelGain);
};

/*
 * The bands the Band draws from a peer's stats levels. A phone has no spectrum, so each voice is one band, which
 * draws the bars sixteen equal bands would. The stats still carry a muted microphone's level, so muting silences it here.
 */
export function phoneBandsOf(
  levels: VoiceLevels,
  microphoneMuted: boolean,
): VoiceBands {
  'worklet';

  return {
    user: [microphoneMuted ? 0 : bandLevelOf(levels.input)],
    agent: [bandLevelOf(levels.output)],
  };
}

// The worklet the native module calls on the UI runtime with the microphone's and the voice's level, as the stats give them.
export type OnLevels = SerializableRef<(input: number, output: number) => void>;

// The `ArgoConversationLevels` native module (`apps/universal-app/modules/argo-conversation-levels`).
export interface LevelsNative {
  /*
   * Reads the levels of the peer connection react-native-webrtc keeps under this id, about ten times a second on a
   * native timer, and calls the worklet with the microphone's and the voice's on the UI runtime.
   */
  start: (peerConnectionId: number, onLevels: OnLevels) => void;
  // Stops reading and calls the worklet once more with silence.
  stop: () => void;
}

// One peer's native levels, from its offer until it closes. A build without the native module stays silent.
export class PhoneLevels {
  private closed = false;
  private running = false;

  public constructor(
    private readonly native: LevelsNative | null,
    private readonly onLevels: OnLevels,
  ) {}

  public start(peerConnectionId: number): void {
    if (this.closed || this.running || !this.native) return;

    this.native.start(peerConnectionId, this.onLevels);
    this.running = true;
  }

  // Only a peer that started the levels stops them, so a peer closing late leaves the next one's running.
  public stop(): void {
    this.closed = true;

    if (!this.running) return;

    this.running = false;
    this.native?.stop();
  }
}
