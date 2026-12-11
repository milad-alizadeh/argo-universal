import { type Ref, useContext, useLayoutEffect } from 'react';
import type { ViewInstance } from 'react-native';
import { FeedGlideContext } from './feed-glide';

/*
 * iOS and Android: the row being written takes the Feed frame's own ref, which the UI thread reads its height
 * through (feed-glide-frame.tsx). It tells the frame in its commit, so the frame knows of it before the list follows
 * its arrival. `writing` lasts until the row's text has all been revealed (use-written-row.ts).
 */
export function useGrowthGlide(
  key: string,
  writing: boolean,
): Ref<ViewInstance> | undefined {
  const { row, onWriting } = useContext(FeedGlideContext);

  useLayoutEffect(() => {
    if (!writing || !onWriting) return;

    onWriting(true);

    return (): void => onWriting(false);
  }, [key, onWriting, writing]);

  return writing ? row : undefined;
}
