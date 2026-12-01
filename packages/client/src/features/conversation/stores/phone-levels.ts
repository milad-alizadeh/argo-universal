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
   * native timer, and calls the worklet with them on the UI runtime. It ends with silence when the connection closes,
   * and starting another connection's reading ends this one.
   */
  start: (peerConnectionId: number, onLevels: OnLevels) => void;
  // Ends this connection's reading with silence; another connection's reading is left alone.
  stop: (peerConnectionId: number) => void;
}
