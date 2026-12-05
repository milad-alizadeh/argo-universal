import { setTimeout as delay } from 'node:timers/promises';

export function schedulePush(
  callback: () => void,
  milliseconds: number,
): () => void {
  const controller = new AbortController();
  void delay(milliseconds, undefined, {
    ref: false,
    signal: controller.signal,
  }).then(callback, () => {});

  return (): void => controller.abort();
}
