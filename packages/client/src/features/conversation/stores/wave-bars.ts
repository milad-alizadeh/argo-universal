import {
  stillWave,
  waveBars,
  waveStepMs,
} from '../utils/conversation-live-activity-content';

// The call the wave is for: it moves while a call is open and hears the person.
export const waveMoves = (
  conversationId: string | undefined,
  microphoneMuted: boolean,
): boolean => Boolean(conversationId) && !microphoneMuted;

const sameBars = (shown: readonly number[], next: readonly number[]): boolean =>
  shown.every((height, bar) => height === next[bar]);

/*
 * Keeps the wave moving: reads the call's level every step and shows each bar's height for it, and nothing while the
 * heights stay as they are, so a silent call sends no update. The returned function stops it and rests the bars.
 */
export function runWaveBars(
  level: () => number,
  show: (bars: readonly number[]) => void,
): () => void {
  let step = 0;
  let shown = stillWave;

  const turn = (): void => {
    const bars = waveBars(level(), step);
    step += 1;

    if (sameBars(shown, bars)) return;

    shown = bars;
    show(bars);
  };

  const timer = setInterval(turn, waveStepMs);

  return (): void => {
    clearInterval(timer);
    show(stillWave);
  };
}
