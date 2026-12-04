import { type Ref, useContext, useLayoutEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import { FeedGlideContext } from './feed-glide';

interface Measured {
  key: string;
  height: number;
}

/*
 * The web: tells the Feed's frame how far the row being written grew, read from the row's own box in the commit
 * that grew it, before the screen draws. A row at rest measures nothing, and a recycled row starts over.
 */
export function useGrowthGlide(
  key: string,
  streaming: boolean,
): Ref<ViewInstance> {
  const row = useRef<ViewInstance>(null);
  const { onGrowth } = useContext(FeedGlideContext);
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
