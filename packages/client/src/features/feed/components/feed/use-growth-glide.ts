import { type RefObject, useContext, useLayoutEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import { FeedGrowth } from './feed-glide';

interface Measured {
  key: string;
  height: number;
}

/*
 * Tells the Feed's frame how far the row being written grew, read from the row's own box in the commit that grew
 * it, before the screen draws. A row at rest measures nothing, and a recycled row starts over with its new entry.
 */
export function useGrowthGlide(
  key: string,
  streaming: boolean,
): RefObject<ViewInstance | null> {
  const row = useRef<ViewInstance>(null);
  const onGrowth = useContext(FeedGrowth);
  const last = useRef<Measured | null>(null);

  useLayoutEffect(() => {
    const before = last.current;
    last.current = null;

    if (!streaming || !onGrowth || !row.current) return;

    const { height } = row.current.getBoundingClientRect();
    last.current = { key, height };

    if (before?.key === key && height > before.height)
      onGrowth(height - before.height);
  });

  return row;
}
