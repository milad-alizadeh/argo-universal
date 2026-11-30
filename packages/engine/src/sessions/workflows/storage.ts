import { WorkflowRecord, type Workflow } from '@repo/contracts';
import type { Database } from '@repo/db';
import { workflow } from '@repo/db/schema';
import { and, eq } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../../storage';
import type { AnnouncedJob, WriterChange } from '../writer-changes';

export class WorkflowWriteJob implements WriterJob, AnnouncedJob {
  public constructor(private readonly record: WorkflowRecord) {}
  public announcedChange(): WriterChange {
    return { sessionIds: [this.record.sessionId], turnIds: [] };
  }
  public describe(): string {
    return `store workflow ${this.record.sessionId}/${this.record.id}`;
  }
  public async writeFiles(): Promise<void> {}
  public commit(transaction: StorageTransaction): void {
    transaction
      .insert(workflow)
      .values(this.record)
      .onConflictDoUpdate({
        target: [workflow.sessionId, workflow.id],
        set: this.record,
      })
      .run();
  }
}

export const readWorkflowRecords = (
  database: Database,
  sessionId: string,
): WorkflowRecord[] =>
  database
    .select()
    .from(workflow)
    .where(eq(workflow.sessionId, sessionId))
    .orderBy(workflow.startedAt)
    .all()
    .map((row) => WorkflowRecord.parse(row));

export const readRunningWorkflows = (
  database: Database,
  sessionId: string,
): WorkflowRecord[] =>
  database
    .select()
    .from(workflow)
    .where(
      and(eq(workflow.sessionId, sessionId), eq(workflow.state, 'running')),
    )
    .all()
    .map((row) => WorkflowRecord.parse(row));

export const toWorkflow = (
  { progress, ...record }: WorkflowRecord,
  now: number,
): Workflow => ({
  ...record,
  ...progress,
  durationMs: Math.max(0, (record.endedAt ?? now) - record.startedAt),
});

export const storedWorkflows = (
  database: Database,
  sessionId: string,
): Workflow[] =>
  readWorkflowRecords(database, sessionId).map((record) =>
    toWorkflow(record, Date.now()),
  );
