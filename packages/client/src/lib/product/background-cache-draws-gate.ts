import { notifyManager } from '@tanstack/react-query';

export interface AppStateSource {
  readonly currentState: string | null | undefined;
  addEventListener: (
    type: 'change',
    listener: (state: string) => void,
  ) => { remove: () => void };
}

const isBackground = (state: string | null | undefined): boolean =>
  state === 'background';

const defaultSchedule = (callback: () => void): void => {
  setTimeout(callback, 0);
};

/*
 * While the App is in the background — a locked phone in a Conversation or a hidden browser tab — the query cache
 * still takes every update, and subscriber draws wait until the App leaves the background, then flush in one tick so
 * React batches them into one draw. Unlike react-freeze's Suspense boundary, the screen is never hidden
 * (`display: none`) and its layout effects never tear down, so returning from the background shows the screen at once
 * with no remount or fade.
 *
 * An inactive App, behind Control Center or a permission prompt, is still visible and keeps drawing.
 */
export function pauseBackgroundCacheDrawsOn(
  source: AppStateSource,
): () => void {
  let background = isBackground(source.currentState);
  let queued: (() => void)[] = [];

  const flush = (): void => {
    const pending = queued;
    queued = [];

    if (pending.length === 0) return;

    notifyManager.batch(() => {
      for (const callback of pending) callback();
    });
  };

  notifyManager.setScheduler((callback) => {
    if (background) {
      queued.push(callback);

      return;
    }

    defaultSchedule(callback);
  });

  const subscription = source.addEventListener('change', (state) => {
    const next = isBackground(state);

    if (next === background) return;
    background = next;

    if (!background) flush();
  });

  return (): void => {
    subscription.remove();
    background = false;
    notifyManager.setScheduler(defaultSchedule);
    flush();
  };
}
