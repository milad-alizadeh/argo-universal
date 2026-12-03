import { afterEach, expect, it, vi } from 'vitest';
import { PairDeadline } from './pair-deadline';

const connectDeadline = 15_000;

afterEach(() => vi.useRealTimers());

it('reports when a Connect attempt times out', async () => {
  vi.useFakeTimers();
  const timeout = vi.fn<(message: string) => void>();
  const controller = new AbortController();

  const deadline = new PairDeadline(controller.signal, timeout);
  await vi.advanceTimersByTimeAsync(connectDeadline);

  expect(timeout).toHaveBeenCalledExactlyOnceWith('The connection timed out.');
  deadline.stop();
});

it('gives the owner time to approve after the Server answers', async () => {
  vi.useFakeTimers();
  const timeout = vi.fn<(message: string) => void>();
  const controller = new AbortController();
  const deadline = new PairDeadline(controller.signal, timeout);

  deadline.waitForOwner();
  await vi.advanceTimersByTimeAsync(connectDeadline);
  expect(timeout).not.toHaveBeenCalled();

  controller.abort();
  await vi.runAllTimersAsync();
  expect(timeout).not.toHaveBeenCalled();
});
