import type { SessionUnarchiveOutput } from '@repo/contracts';
import type { Database } from '@repo/db';
import { sessionSchedule as table } from '@repo/db/schema';
import { and, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import type { Schedule, ScheduleRow } from './schedule-store';

export type ScheduleCadenceColumns = Pick<
  ScheduleRow,
  'intervalSeconds' | 'calendar'
>;

type ScheduleTiming = ScheduleCadenceColumns &
  Pick<
    ScheduleRow,
    'nextAt' | 'lastQueuedAt' | 'lastSkippedAt' | 'endsAt' | 'paused'
  >;

export const repeats = (row: ScheduleCadenceColumns): boolean =>
  row.intervalSeconds !== null || row.calendar !== null;

// A delivery or skip from before `nextAt` belongs to an earlier date, which an edit has replaced.
export const completed = (row: ScheduleTiming): boolean =>
  !repeats(row) &&
  Math.max(row.lastQueuedAt ?? 0, row.lastSkippedAt ?? 0) >= row.nextAt;

export const expired = (row: ScheduleTiming, now: number): boolean =>
  row.endsAt !== null && row.endsAt <= now;

export function stateOf(row: ScheduleTiming, now: number): Schedule['state'] {
  if (completed(row)) return 'completed';

  if (expired(row, now)) return 'expired';

  return row.paused ? 'paused' : 'active';
}

export const activeSchedule = (): ReturnType<typeof and> =>
  and(
    eq(table.paused, false),
    or(
      isNotNull(table.intervalSeconds),
      isNotNull(table.calendar),
      and(
        or(isNull(table.lastQueuedAt), lt(table.lastQueuedAt, table.nextAt)),
        or(isNull(table.lastSkippedAt), lt(table.lastSkippedAt, table.nextAt)),
      ),
    ),
  );

type ArchiveSchedules = NonNullable<
  SessionUnarchiveOutput['resumableSchedules']
>;

export function resumableArchiveSchedules(
  database: Database,
  paused: ArchiveSchedules,
): ArchiveSchedules {
  if (!paused.length) return [];

  const now = Date.now();

  return database
    .select()
    .from(table)
    .where(
      inArray(
        table.id,
        paused.map(({ id }) => id),
      ),
    )
    .all()
    .filter((row) => stateOf(row, now) === 'paused')
    .map(({ sessionId, id }) => ({ sessionId, id }));
}
