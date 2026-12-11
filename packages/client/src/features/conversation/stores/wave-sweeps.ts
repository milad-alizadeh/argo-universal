import {
  nextWaveSweep,
  waveSweepMs,
  type WaveSweep,
} from '../utils/conversation-live-activity-content';

// The call the wave is for: it moves while a call is open and hears the person.
export const waveMoves = (
  conversationId: string | undefined,
  microphoneMuted: boolean,
): boolean => Boolean(conversationId) && !microphoneMuted;

/**
 * Keeps the wave moving: shows a sweep at once, then the next as each ends.
 * The returned function stops it and shows no sweep, so the waveform is still.
 */
export function runWaveSweeps(show: (sweep?: WaveSweep) => void): () => void {
  let sweep: WaveSweep | undefined;

  const turn = (): void => {
    sweep = nextWaveSweep(sweep, Date.now());
    show(sweep);
  };

  const first = setTimeout(turn, 0);
  const timer = setInterval(turn, waveSweepMs);

  return (): void => {
    clearTimeout(first);
    clearInterval(timer);
    show();
  };
}
