/** Runs `callback` once after `milliseconds` without keeping the process alive. */
export function schedulePush(
  callback: () => void,
  milliseconds: number,
): () => void {
  const timer = setTimeout(callback, Math.max(0, milliseconds));
  timer.unref();

  return (): void => clearTimeout(timer);
}
