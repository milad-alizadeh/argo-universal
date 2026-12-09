/*
 * Chrome reports "ResizeObserver loop …" as a window error whose `error` is null. Expo's setupHMR
 * forwards only `event.error` to Metro, so the terminal shows `Web ERROR null` with no message.
 * Virtualized lists and scroll fades can trigger the loop harmlessly during layout; swallow it in dev.
 */
const resizeObserverLoop = 'ResizeObserver loop';

if (
  typeof window !== 'undefined' &&
  process.env.NODE_ENV !== 'production'
) {
  window.addEventListener(
    'error',
    (event) => {
      if (event.error != null) return;
      if (!event.message.includes(resizeObserverLoop)) return;

      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}