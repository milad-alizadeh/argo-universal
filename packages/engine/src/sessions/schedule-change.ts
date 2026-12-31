import { followingAt, oneTime } from './schedule-cadence';
import { expired, repeats } from './schedule-state';
import type {
  EditSchedule,
  ScheduleChange,
  ScheduleRow,
} from './schedule-store';
import {
  badRequest,
  defaultIntervalLifeMs,
  intervalTiming,
} from './schedule-timing';

// What an action changes of a saved Schedule; deleting changes nothing.
export function changeOf(
  row: ScheduleRow,
  input: ScheduleChange,
): Partial<ScheduleRow> {
  const now = Date.now();

  if (input.action === 'edit') return editOf(row, input, now);

  const { action, endsAt } = input;

  if (action === 'setEnd') return editEnd(row, endsAt, now);

  if (action === 'pause') return { paused: true };

  // A resumed repeat skips what fell due while it was paused.
  if (!row.paused || !repeats(row) || row.nextAt > now)
    return { paused: false };

  return { paused: false, nextAt: followingAt(row, now) };
}

// Changes the saved Schedule in place: its id, pause state and last delivery stay.
function editOf(
  row: ScheduleRow,
  { prompt, intervalSeconds, onceAt, endsAt }: EditSchedule,
  now: number,
): Partial<ScheduleRow> {
  if (row.task !== null)
    throw badRequest('Edit a task Schedule with project.scheduleEdit');

  const text = prompt && { prompt: JSON.stringify(prompt) };

  if (onceAt !== undefined) return { ...text, ...editOnce(onceAt, now) };

  if (intervalSeconds !== undefined && intervalSeconds !== row.intervalSeconds)
    return { ...text, ...editInterval(row, { intervalSeconds, endsAt }, now) };

  return endsAt === undefined
    ? { ...text }
    : { ...text, ...editEnd(row, endsAt, now) };
}

function editOnce(onceAt: number, now: number): Partial<ScheduleRow> {
  if (onceAt <= now) throw badRequest('Choose a future delivery time');

  return { ...oneTime, anchorAt: now, nextAt: onceAt, endsAt: null };
}

// A changed interval counts again from now.
function editInterval(
  row: ScheduleRow,
  edit: { intervalSeconds: number; endsAt: number | undefined },
  now: number,
): Partial<ScheduleRow> {
  const { intervalSeconds } = edit;
  // A one-time Schedule has no end to keep, so it takes a new Interval's.
  const savedEnd = repeats(row) ? row.endsAt : now + defaultIntervalLifeMs;

  return {
    intervalSeconds,
    calendar: null,
    anchorAt: now,
    ...intervalTiming(now, intervalSeconds, edit.endsAt ?? savedEnd),
  };
}

function editEnd(
  row: ScheduleRow,
  endsAt: number | undefined,
  now: number,
): Partial<ScheduleRow> {
  if (!repeats(row))
    throw badRequest('Only a repeating Schedule has an end time');

  if (endsAt === undefined || endsAt <= now)
    throw badRequest('Choose a future end time');

  const nextAt =
    expired(row, now) && row.nextAt <= now ? followingAt(row, now) : row.nextAt;

  return nextAt === row.nextAt ? { endsAt } : { endsAt, nextAt };
}
