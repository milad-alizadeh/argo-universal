import type { LegendListRef } from '@legendapp/list/react-native';
import { LiteThrottler } from '@tanstack/pacer-lite';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { useScreenFocused } from '#lib/product/navigation/navigation';
import { rememberFeedPosition } from './feed-scroll-memory';

// A scroll event comes every frame; a few saves a second keep the read position close enough.
const positionSaveWait = 250;

/*
 * Returns the scroll handler. It saves at once, then at most every `positionSaveWait` ms, and once more after the
 * last event. Blurring or unmounting saves what is pending for the same Session; a different Session drops it,
 * since the list now shows another Feed.
 */
export function useFeedPositionSave(
  sessionId: string | undefined,
  focused: boolean,
  save: (sessionId: string | undefined) => void,
): () => void {
  const throttler = useMemo(
    () =>
      new LiteThrottler(() => save(sessionId), {
        wait: positionSaveWait,
        leading: true,
        trailing: true,
      }),
    [save, sessionId],
  );

  const latest = useRef(throttler);

  useEffect(() => {
    latest.current = throttler;
  });

  /*
   * A layout cleanup, so on unmount it saves while the list still answers: React detaches the list's ref before
   * passive cleanups run. Declared first, so it saves before the next cleanup drops what is left.
   */
  useLayoutEffect(
    () => (): void => {
      latest.current.flush();
    },
    [],
  );
  useEffect(() => (): void => throttler.cancel(), [throttler]);
  useEffect(() => {
    if (!focused) throttler.flush();
  }, [focused, throttler]);

  return useCallback((): void => {
    if (focused) throttler.maybeExecute();
  }, [focused, throttler]);
}

// The list's scroll handler: it remembers where the reader is in this Session's Feed, for the next time it opens.
export function useFeedOnScroll(
  sessionId: string | undefined,
  list: RefObject<LegendListRef | null>,
): () => void {
  const focused = useScreenFocused();

  const save = useCallback(
    (id: string | undefined) => rememberFeedPosition(id, list),
    [list],
  );

  return useFeedPositionSave(sessionId, focused, save);
}
