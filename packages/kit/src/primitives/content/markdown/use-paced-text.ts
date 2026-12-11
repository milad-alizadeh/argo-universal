import { useEffect, useEffectEvent, useState } from 'react';
import { useReducedMotionNow } from '#kit/use-reduced-motion-now';
import { type Pace, paced } from './paced-text';
import { paceTickMilliseconds } from './reveal-timing';

interface Paced extends Pace {
  // The text shown, to tell an append from text that changed.
  text: string;
}

const whole = (text: string): Paced => ({ text, shown: text.length, carry: 0 });

// Releases more of the text a tick after each release, while it is behind; a chunk does not restart the tick.
function usePaceTick(
  behind: boolean,
  pace: Paced,
  release: (since: number) => void,
): void {
  const tick = useEffectEvent(release);

  useEffect(() => {
    if (!behind) return;

    const since = performance.now();
    const timer = setTimeout(() => tick(since), paceTickMilliseconds);

    return (): void => clearTimeout(timer);
  }, [behind, pace]);
}

/*
 * The part of a streamed Markdown to draw. Text that arrives while the Markdown streams is released on a short
 * tick, so it flows in as words rather than jumping in chunks. A Markdown that was never streaming while on screen,
 * text that changed rather than grew, and Reduce Motion show the whole text at once.
 */
export function usePacedText(text: string, streaming: boolean): string {
  const reduced = useReducedMotionNow();
  const [streamed, setStreamed] = useState(streaming);
  const [pace, setPace] = useState(() => whole(text));

  if (streaming && !streamed) setStreamed(true);

  const follows = streamed && !reduced && text.startsWith(pace.text);

  usePaceTick(follows && pace.shown < text.length, pace, (since) => {
    const elapsed = performance.now() - since;

    setPace((last) => {
      const next = paced(text, last, { elapsed, open: streaming });

      return { ...next, text: text.slice(0, next.shown) };
    });
  });

  if (follows) return pace.text;

  if (pace.text !== text) setPace(whole(text));

  return text;
}
