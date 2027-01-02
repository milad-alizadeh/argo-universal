import { TRPCError } from '@trpc/server';
import type { ScheduleRow } from './schedule-store';

const millisecondsPerSecond = 1000;

export function nextIntervalAt(
  nextAt: number,
  intervalSeconds: number,
  now: number,
): number {
  const period = intervalSeconds * millisecondsPerSecond;

  return nextAt + (Math.floor((now - nextAt) / period) + 1) * period;
}

// How long an Interval Schedule runs when no end time is given.
export const defaultIntervalLifeMs = 86_400_000;

const lastDate = 8_640_000_000_000_000;

export const badRequest = (message: string): TRPCError =>
  new TRPCError({ code: 'BAD_REQUEST', message });

// When an Interval that starts counting at `now` first runs, refusing one that ends before it does.
export function intervalTiming(
  now: number,
  intervalSeconds: number,
  endsAt: number | null,
): Pick<ScheduleRow, 'nextAt' | 'endsAt'> {
  const nextAt = now + intervalSeconds * millisecondsPerSecond;

  if (nextAt > lastDate) throw badRequest('Choose a future delivery time');

  if (endsAt !== null && endsAt <= nextAt)
    throw badRequest('Choose an end time after the first occurrence');

  return { nextAt, endsAt };
}
