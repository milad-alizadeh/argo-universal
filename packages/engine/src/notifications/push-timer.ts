interface UnrefTimer {
  unref: () => void;
}

// Storybook also type-checks this module with DOM timers, whose handles are numbers.
function unrefTimer(timer: number | UnrefTimer): void {
  if (typeof timer !== 'number') timer.unref();
}

/** Runs `callback` once after `milliseconds` without keeping the process alive. */
export function schedulePush(
  callback: () => void,
  milliseconds: number,
): () => void {
  const timer = setTimeout(callback, Math.max(0, milliseconds));
  unrefTimer(timer);

  return (): void => clearTimeout(timer);
}
