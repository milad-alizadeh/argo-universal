import type { Database } from '@repo/db';
import { feedRow, session } from '@repo/db/schema';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { appendStoredNotice } from '../../feed';
import {
  writeDatabaseJobAndWaitForCommit,
  writeJobs,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../../storage';
import type { AnnouncedJob, WriterChange } from '../writer-changes';

type Retention = { sessionId: string; reason: string };

class CheckoutRetentionJob implements WriterJob, AnnouncedJob {
  public constructor(private readonly retention: Retention) {}

  public describe(): string {
    return `Keep the Checkout for archived Session ${this.retention.sessionId}`;
  }

  public commit(transaction: StorageTransaction): void {
    const { sessionId, reason } = this.retention;
    const id = noticeId(sessionId);

    if (!readArchived(transaction, sessionId)) return;

    // A later cleanup retries the Checkout; the Feed says why once, not on every try.
    if (readReason(transaction, sessionId, id) === reason) return;

    appendStoredNotice(transaction, sessionId, {
      id,
      severity: 'warning',
      title: 'Checkout kept',
      description: reason,
    });
  }

  public announcedChange(): WriterChange {
    return { sessionIds: [this.retention.sessionId], turnIds: [] };
  }
}

export async function keepArchivedCheckout(
  database: Database,
  retention: Retention,
  writer?: WriterActorRef,
): Promise<void> {
  const job = new CheckoutRetentionJob(retention);

  if (writer) await writeDatabaseJobAndWaitForCommit(writer, job, true);
  else writeJobs(database, [job]);
}

const readArchived = (
  transaction: StorageTransaction,
  id: string,
): { archivedAt: number | null } | undefined =>
  transaction
    .select({ archivedAt: session.archivedAt })
    .from(session)
    .where(and(eq(session.id, id), isNotNull(session.archivedAt)))
    .get();

const noticeId = (sessionId: string): string =>
  `${sessionId}:archive-checkout-kept`;

const readReason = (
  transaction: StorageTransaction,
  sessionId: string,
  id: string,
): string | undefined =>
  transaction
    .select({
      reason: sql<string>`json_extract(${feedRow.payload}, '$.description')`,
    })
    .from(feedRow)
    .where(and(eq(feedRow.sessionId, sessionId), eq(feedRow.id, id)))
    .get()?.reason;
