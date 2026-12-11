import { type Ref, useContext, useLayoutEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import { FeedGlideContext } from './feed-glide';

const heightOf = (entry: ResizeObserverEntry): number =>
  entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height;

/*
 * The web: tells the Feed's frame how far the row being written grew. The row's text is released on the pacer's own
 * ticks (kit paced-text.ts), not in the row's commits, so the row watches its own box: a ResizeObserver hears of
 * the growth after layout and before the screen draws, so the glide starts in the frame the list's follow lands in.
 * It watches until the row's text has all been revealed (use-written-row.ts). A row at rest watches nothing, and a
 * recycled row starts over.
 */
export function useGrowthGlide(
  key: string,
  writing: boolean,
): Ref<ViewInstance> {
  const row = useRef<ViewInstance>(null);
  const { onGrowth } = useContext(FeedGlideContext);

  useLayoutEffect(() => {
    const element = row.current;

    if (!writing || !onGrowth || !(element instanceof HTMLElement)) return;

    let height = element.getBoundingClientRect().height;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;

      const next = heightOf(entry);

      if (next > height) onGrowth(next - height);

      height = next;
    });

    observer.observe(element);

    return (): void => observer.disconnect();
  }, [key, onGrowth, writing]);

  return row;
}
