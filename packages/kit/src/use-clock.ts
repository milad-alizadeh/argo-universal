import { useEffect, useState } from 'react';
import { millisecondsPerSecond } from './format-elapsed';

// The current time, ticking at `intervalMs` while `running`; `now` fixes it for stories and tests.
export function useClock(
  running: boolean,
  now?: number,
  intervalMs: number = millisecondsPerSecond,
): number {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!running || now !== undefined) return;

    const timer = setInterval(() => setClock(Date.now()), intervalMs);

    return (): void => clearInterval(timer);
  }, [running, now, intervalMs]);

  return now ?? clock;
}
