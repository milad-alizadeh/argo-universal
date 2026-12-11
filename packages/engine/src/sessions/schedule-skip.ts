import type { FeedUpdate } from '@repo/contracts';
import type { WriterJob } from '../storage';
import type { Schedule } from './schedule-store';
import { writeSessionNotice, type NoticeSources } from './session-notice';
import type { AnnouncedJob, WriterChange } from './writer-changes';

export interface ScheduleOccurrence {
  sessionId: string;
  prompt: Schedule['prompt'];
  at: number;
  timeZone?: string;
  // Due longer ago than the grace window: skipped once, never sent.
  late: boolean;
  deliveryWrite: WriterJob;
  coalescedWrite: WriterJob;
  skipWrite: WriterJob;
}

type Skip = Pick<ScheduleOccurrence, 'sessionId' | 'at' | 'timeZone'> & {
  scheduleId: string;
  reason: 'offline' | 'waiting';
  advance: WriterJob;
};

export async function recordScheduleSkip(
  sources: NoticeSources,
  { sessionId, at, timeZone, scheduleId, reason, advance }: Skip,
): Promise<void> {
  const notice = {
    id: `${scheduleId}:skipped:${at}`,
    sessionUpdate: 'notice',
    state: 'settled',
    severity: 'info',
    title: 'Skipped Schedule occurrence',
    _meta: { argo: { skippedSchedule: { at, reason, timeZone } } },
  } satisfies Extract<FeedUpdate, { sessionUpdate: 'notice' }>;

  await writeSessionNotice(sources, { sessionId, notice, advance });
}

export function announceScheduleWrite(
  sessionId: string,
  job: WriterJob,
): WriterJob & AnnouncedJob {
  return {
    ...job,
    announcedChange: (): WriterChange => ({
      sessionIds: [sessionId],
      turnIds: [],
    }),
  };
}

export type NoticeWriter = (write: WriterJob) => Promise<void>;
