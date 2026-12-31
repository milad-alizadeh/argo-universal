import { sessionSchedule as table } from '@repo/db/schema';
import { and, eq } from 'drizzle-orm';
import type { WriterJob } from '../storage';
import { announceScheduleWrite } from './schedule-skip';
import type { ScheduleRow } from './schedule-store';

type OccurrenceRecord = Partial<
  Pick<ScheduleRow, 'nextAt' | 'lastQueuedAt' | 'lastSkippedAt'>
>;

export const recordWrite = (
  {
    id,
    sessionId,
    nextAt: due,
  }: Pick<ScheduleRow, 'id' | 'sessionId' | 'nextAt'>,
  { nextAt, ...record }: OccurrenceRecord,
): WriterJob =>
  announceScheduleWrite(sessionId, {
    describe: () => 'Record scheduled Prompt',
    commit: (tx) => {
      const row = eq(table.id, id);

      // An edit saved while this occurrence was being sent already set the next one.
      if (nextAt !== undefined)
        tx.update(table)
          .set({ nextAt })
          .where(and(row, eq(table.nextAt, due)))
          .run();

      if (Object.keys(record).length)
        tx.update(table).set(record).where(row).run();
    },
  });

// Announced by the writer so a watcher of the Session reads a change that no write made, such as a Schedule passing its end time.
export const announceOnly = (sessionId: string): WriterJob =>
  announceScheduleWrite(sessionId, {
    describe: () => 'Announce Schedule expiry',
    commit: () => {},
  });
