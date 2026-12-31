import {
  ScheduleCalendar,
  type ProjectScheduleCadence,
} from '@repo/contracts/operations';
import { nextProjectScheduleAt } from './project-schedule-timing';
import type { ScheduleCadenceColumns } from './schedule-state';
import type { ScheduleRow } from './schedule-store';
import { nextIntervalAt } from './schedule-timing';

export const calendarOf = ({
  calendar,
}: Pick<ScheduleRow, 'calendar'>): ScheduleCalendar | null =>
  calendar === null ? null : ScheduleCalendar.parse(JSON.parse(calendar));

// A one-time Schedule has no cadence.
export function cadenceOf(
  row: ScheduleCadenceColumns,
): ProjectScheduleCadence | null {
  const calendar = calendarOf(row);

  if (calendar) return calendar;

  return row.intervalSeconds === null
    ? null
    : { type: 'interval', intervalSeconds: row.intervalSeconds };
}

export const oneTime: ScheduleCadenceColumns = {
  intervalSeconds: null,
  calendar: null,
};

// The first occurrence after `now`; a one-time Schedule keeps its own.
export function followingAt(row: ScheduleRow, now: number): number {
  const cadence = cadenceOf(row);
  const anchorAt = row.anchorAt ?? row.nextAt;

  if (cadence === null) return row.nextAt;

  if (cadence.type === 'interval')
    return nextIntervalAt(anchorAt, cadence.intervalSeconds, now);

  return nextProjectScheduleAt(cadence, now, anchorAt);
}
