/*
 * Chrome reports "ResizeObserver loop …" as a window error whose `error` is null. Expo's setupHMR
 * forwards only `event.error` to Metro, so the terminal shows `Web ERROR null` with no message.
 * Virtualized lists and scroll fades can trigger the loop harmlessly during layout; swallow it in dev.
 */
const resizeObserverLoop = 'ResizeObserver loop';

function suppressResizeObserverLoopError(event: Event): void {
  if ('error' in event && event.error != null) return;

  if (
    !('message' in event) ||
    typeof event.message !== 'string' ||
    !event.message.includes(resizeObserverLoop)
  ) {
    return;
  }

  event.preventDefault();
  event.stopImmediatePropagation();
}

// The App's entry imports this on every platform, and a phone's `window` has no addEventListener.
if (
  typeof window !== 'undefined' &&
  typeof window.addEventListener === 'function' &&
  process.env.NODE_ENV !== 'production'
) {
  window.addEventListener('error', suppressResizeObserverLoopError, true);
}
