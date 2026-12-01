import type { VoiceSpectrum } from '../../src/features/conversation/types/conversation-connection';

const bandCount = 16;

const bandsAt = (level: number): Float32Array =>
  new Float32Array(bandCount).fill(level);

// One held moment of a call's sound: the microphone and the voice each at one level, so a story shows the call as it is then.
export function heldVoiceAudio(
  input: number,
  output: number,
): () => VoiceSpectrum {
  const spectrum = { input: bandsAt(input), output: bandsAt(output) };

  return () => spectrum;
}
