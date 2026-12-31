import { SessionPromptInput } from '@repo/contracts';
import {
  ProjectSchedule,
  type ProjectScheduleCadence,
} from '@repo/contracts/operations';
import type { operations } from '@repo/contracts/operations';
import { session, sessionSchedule as table } from '@repo/db/schema';
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { WriterJob } from '../storage';
import type { ListedSchedule } from './project-schedule-settings';
import { calendarOf, followingAt, oneTime } from './schedule-cadence';
import { changeOf } from './schedule-change';
import { recordWrite } from './schedule-record';
import type { NoticeWriter, ScheduleOccurrence } from './schedule-skip';
import { announceScheduleWrite } from './schedule-skip';
import {
  activeSchedule,
  completed,
  expired,
  repeats,
  stateOf,
  type ScheduleCadenceColumns,
} from './schedule-state';
import type { HandlerSources } from './session-sources';

export type ScheduleRow = typeof table.$inferSelect;

type Definitions = typeof operations;

export type EditSchedule = z.output<
  Definitions['session.editSchedule']['params']
>;

// Every change to a saved Schedule goes through one write, whichever Operation asked for it.
export type ScheduleChange =
  | z.output<Definitions['session.manageSchedule']['params']>
  | (EditSchedule & { action: 'edit' });

export type Schedule = z.output<
  Definitions['session.schedulePrompt']['result']
>;

// What a task Schedule was created with; its Session keeps these for life (ADR-0067).
export const ScheduleTask = ProjectSchedule.pick({
  agent: true,
  checkout: true,
  configOptions: true,
});

export type ScheduleTask = z.infer<typeof ScheduleTask>;

export interface NewSchedule {
  id: string;
  sessionId: string;
  prompt: Schedule['prompt'];
  // Null for a one-time Schedule.
  cadence: ProjectScheduleCadence | null;
  anchorAt: number;
  nextAt: number;
  endsAt: number | null;
  paused: boolean;
  task: ScheduleTask | null;
}

export type ScheduleEdit = Pick<NewSchedule, 'prompt'> &
  Pick<ScheduleRow, 'anchorAt' | 'nextAt'> & {
    cadence: ProjectScheduleCadence;
  };

/** A Server that returns within this long of a due occurrence still sends it, late. */
const lateGraceMs = 3_600_000;

function cadenceColumns(
  cadence: ProjectScheduleCadence,
): ScheduleCadenceColumns {
  return cadence.type === 'interval'
    ? { intervalSeconds: cadence.intervalSeconds, calendar: null }
    : { intervalSeconds: null, calendar: JSON.stringify(cadence) };
}

export const taskOf = ({ task }: Pick<ScheduleRow, 'task'>): ScheduleTask =>
  ScheduleTask.parse(JSON.parse(task ?? 'null'));

export const promptOf = ({
  prompt,
}: Pick<ScheduleRow, 'prompt'>): Schedule['prompt'] =>
  SessionPromptInput.shape.prompt.parse(JSON.parse(prompt));

const decodeSchedule = (row: ScheduleRow): Schedule => ({
  id: row.id,
  sessionId: row.sessionId,
  prompt: promptOf(row),
  intervalSeconds: row.intervalSeconds,
  calendar: calendarOf(row),
  nextAt: row.nextAt,
  endsAt: row.endsAt,
  lastQueuedAt: row.lastQueuedAt,
  lastSkippedAt: row.lastSkippedAt,
  paused: row.paused,
  listed: row.task !== null,
  state: stateOf(row, Date.now()),
});

// One store for every Schedule, made as a task in Scheduled or inside a Session (ADR-0067).
export class ScheduleStore {
  public constructor(
    private readonly sources: HandlerSources<'database' | 'createId', 'write'>,
  ) {}
  public active(): Pick<Schedule, 'id' | 'sessionId'>[] {
    return this.sources.database
      .select({ id: table.id, sessionId: table.sessionId })
      .from(table)
      .where(activeSchedule())
      .all();
  }
  public deadline(id: string): number | undefined {
    const row = this.sources.database
      .select({ nextAt: table.nextAt, endsAt: table.endsAt })
      .from(table)
      .where(and(eq(table.id, id), activeSchedule()))
      .get();

    if (!row || (row.endsAt !== null && row.endsAt <= Date.now()))
      return undefined;

    return Math.min(row.nextAt, row.endsAt ?? Infinity);
  }
  public occurrence(id: string): ScheduleOccurrence | undefined {
    const now = Date.now();

    const row = this.sources.database
      .select()
      .from(table)
      .where(and(eq(table.id, id), activeSchedule(), lte(table.nextAt, now)))
      .get();

    if (!row || expired(row, now)) return undefined;

    const nextAt = followingAt(row, now);
    // A one-time Schedule whose Prompt is already waiting is done: it has no later occurrence.
    const coalesced = repeats(row) ? { nextAt } : { lastQueuedAt: now };

    return {
      sessionId: row.sessionId,
      prompt: promptOf(row),
      at: row.nextAt,
      timeZone: calendarOf(row)?.timeZone,
      late: now - row.nextAt > lateGraceMs,
      deliveryWrite: recordWrite(row, { nextAt, lastQueuedAt: now }),
      coalescedWrite: recordWrite(row, coalesced),
      skipWrite: recordWrite(row, { nextAt, lastSkippedAt: now }),
    };
  }
  // Run now keeps the next occurrence.
  public sentNow(row: ScheduleRow): WriterJob {
    return recordWrite(row, { lastQueuedAt: Date.now() });
  }
  public row(id: string): ScheduleRow | undefined {
    return this.sources.database
      .select()
      .from(table)
      .where(eq(table.id, id))
      .get();
  }
  public list(sessionId: string): Schedule[] {
    return this.sources.database
      .select()
      .from(table)
      .where(eq(table.sessionId, sessionId))
      .all()
      .map(decodeSchedule);
  }
  // Task Schedules, which Scheduled lists, with their Session's Project.
  public listed(projectId?: string): ListedSchedule[] {
    return this.sources.database
      .select({
        row: table,
        projectId: session.projectId,
        archivedAt: session.archivedAt,
        title: session.title,
      })
      .from(table)
      .innerJoin(session, eq(session.id, table.sessionId))
      .where(
        and(
          isNotNull(table.task),
          projectId === undefined
            ? undefined
            : eq(session.projectId, projectId),
        ),
      )
      .orderBy(table.nextAt, table.id)
      .all();
  }
  public async insert(
    { cadence, ...input }: NewSchedule,
    notice?: NoticeWriter,
  ): Promise<Schedule> {
    const row: ScheduleRow = {
      ...input,
      ...(cadence ? cadenceColumns(cadence) : oneTime),
      prompt: JSON.stringify(input.prompt),
      task: input.task && JSON.stringify(input.task),
      lastQueuedAt: null,
      lastSkippedAt: null,
    };

    const insert = announceScheduleWrite(row.sessionId, {
      describe: () => 'Create Schedule',
      commit: (tx) => tx.insert(table).values(row).run(),
    });

    await (notice ? notice(insert) : this.sources.open.write(insert));

    return decodeSchedule(row);
  }
  // A changed cadence counts again from `anchorAt`.
  public async edit(
    id: string,
    { prompt, cadence, ...timing }: ScheduleEdit,
  ): Promise<void> {
    const edited: WriterJob = {
      describe: () => 'Edit Schedule',
      commit: (tx) =>
        tx
          .update(table)
          .set({
            prompt: JSON.stringify(prompt),
            ...cadenceColumns(cadence),
            ...timing,
          })
          .where(eq(table.id, id))
          .run(),
    };

    const sessionId = this.row(id)?.sessionId;

    await this.sources.open.write(
      sessionId ? announceScheduleWrite(sessionId, edited) : edited,
    );
  }
  public async change(input: ScheduleChange): Promise<void> {
    const { sessionId, id, action } = input;
    const target = and(eq(table.sessionId, sessionId), eq(table.id, id));
    const row = this.sources.database.select().from(table).where(target).get();

    if (!row)
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Schedule not found' });

    if (completed(row) && action !== 'delete' && action !== 'edit') return;
    const update = changeOf(row, input);
    let resumed = false;

    const activeOwner = this.sources.database
      .select({ id: session.id })
      .from(session)
      .where(and(eq(session.id, sessionId), isNull(session.archivedAt)));

    await this.sources.open.write(
      announceScheduleWrite(sessionId, {
        describe: () => 'Manage Schedule',
        commit: (tx) => {
          if (action === 'delete') {
            tx.delete(table).where(target).run();
          } else if (action === 'resume') {
            resumed =
              tx
                .update(table)
                .set(update)
                .where(and(target, inArray(table.sessionId, activeOwner)))
                .run().changes > 0;
          } else if (Object.keys(update).length > 0) {
            // An edit that repeats what is saved, such as a retried one, has nothing to write.
            tx.update(table).set(update).where(target).run();
          }
        },
      }),
    );

    if (action === 'resume' && !resumed)
      throw new TRPCError({
        code: 'CONFLICT',
        message: 'Only a Schedule in an active Session can resume',
      });
  }
}
