import { expect, it, onTestFinished, vi } from 'vitest';
import { PageWake } from './peach-wake';

interface Watched {
  wake: PageWake;
  nudges: () => number;
  // Films for some seconds at a rate.
  film: (seconds: number, perSecond: number) => void;
}

function watched(): Watched {
  vi.useFakeTimers({ toFake: ['performance'] });
  onTestFinished(() => void vi.useRealTimers());

  const nudge = vi.fn<() => void>();
  const wake = new PageWake(nudge);

  return {
    wake,
    nudges: () => nudge.mock.calls.length,
    film: (seconds, perSecond) => {
      for (let frame = 0; frame < seconds * perSecond; frame += 1) {
        vi.advanceTimersByTime(1_000 / perSecond);
        wake.filmed();
      }
    },
  };
}

it('nudges the page while the screen moves untouched, slowed down or not', () => {
  const { nudges, film } = watched();

  film(7, 50);
  expect(nudges()).toBe(2);
  film(4, 10);
  expect(nudges()).toBe(3);
});

it('leaves a still screen and a finger that is down alone', () => {
  const { wake, nudges, film } = watched();

  film(10, 1);
  wake.touched('down');
  film(10, 50);

  expect(nudges()).toBe(0);
  wake.touched('up');
  film(4, 50);
  expect(nudges()).toBe(1);
});
