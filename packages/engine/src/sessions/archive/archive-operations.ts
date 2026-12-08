import type { Database } from '@repo/db';
import { session } from '@repo/db/schema';
import { and, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import {
  type WriterActorRef,
  writeDatabaseJobAndWaitForCommit,
} from '../../storage';
import type { SessionContext } from '../session-machine';
import { ownsStoredWorktree } from '../session-record';
import { readBorrowerIds } from './archive-borrowers';
import { SessionArchiveJob } from './archive-storage';
import {
  projectKeepsCheckout,
  removeSessionCheckout,
} from './checkout-cleanup';

const storedArchivedAt = (context: SessionContext): number | null =>
  context.input.database
    .select({ archivedAt: session.archivedAt })
    .from(session)
    .where(eq(session.id, context.sessionId))
    .get()?.archivedAt ?? null;

const takenBorrowerIds = (context: SessionContext): string[] => {
  const taken = storedArchivedAt(context);

  return taken === null
    ? []
    : readBorrowerIds(context.input.database, context.sessionId, taken);
};

// An archive takes the open borrowers of the Session's worktree; its Undo restores the ones it took.
const borrowerIds = (
  context: SessionContext,
  archivedAt: number | null,
): string[] =>
  archivedAt === null
    ? takenBorrowerIds(context)
    : readBorrowerIds(context.input.database, context.sessionId, null);

const archivedSessionIds = (
  context: SessionContext,
  archivedAt: number | null,
): string[] => [
  context.sessionId,
  ...context.input.database
    .select({ id: session.id })
    .from(session)
    .where(eq(session.parentSessionId, context.sessionId))
    .all()
    .map(({ id }) => id),
  ...borrowerIds(context, archivedAt),
];

// The parent's archive and its borrowed Checkouts share one Writer commit.
export async function saveSessionArchive(
  context: SessionContext,
  writer: WriterActorRef | undefined,
  archivedAt: number | null = context.input.now(),
): Promise<SessionArchiveJob['pausedSchedules']> {
  if (!writer) throw new Error('Database Writer is unavailable');

  const { database } = context.input;
  const sessionIds = archivedSessionIds(context, archivedAt);

  const keep =
    archivedAt !== null && projectKeepsCheckout(database, context.projectId);

  const job = new SessionArchiveJob(sessionIds, archivedAt, keep);

  await writeDatabaseJobAndWaitForCommit(writer, job, true);

  if (archivedAt !== null) await closeArchivedTerminals(context, sessionIds);

  return job.pausedSchedules;
}

async function closeArchivedTerminals(
  { archiveTerminals, input, sessionId, projectId, checkout }: SessionContext,
  sessionIds: readonly string[],
): Promise<void> {
  const owned = ownsStoredWorktree(input.database, sessionId);

  await archiveTerminals
    ?.close({
      sessionIds,
      checkout: owned ? { projectId, checkoutPath: checkout.path } : undefined,
    })
    .catch((error: Error) => {
      console.error(
        `Session ${sessionId}: could not close its Terminals`,
        error,
      );
    });
}

type ArchivedCheckout = Pick<
  typeof session.$inferSelect,
  'id' | 'projectId' | 'checkoutPath' | 'checkoutBranch'
>;

type CheckoutRecoveryOptions = {
  // Archives newer than this are still in their own cleanup.
  archivedBefore?: number;
  writer?: WriterActorRef;
  signal?: AbortSignal;
};

async function recoverArchivedCheckout(
  database: Database,
  row: ArchivedCheckout,
  { writer, signal }: CheckoutRecoveryOptions,
): Promise<void> {
  try {
    const checkout = { path: row.checkoutPath, branch: row.checkoutBranch };
    const target = { projectId: row.projectId, sessionId: row.id, checkout };

    await removeSessionCheckout(database, target, { writer, signal });
  } catch (error) {
    // A shutdown that stops the pass is not a failed cleanup.
    if (signal?.aborted) return;

    console.error(`Session ${row.id}: archive cleanup deferred`, error);
  }
}

// Startup and the sweep own only cleanup: an old archive never reopens an Agent or its Undo window.
export async function recoverArchivedCheckouts(
  database: Database,
  sweep: CheckoutRecoveryOptions = {},
): Promise<void> {
  const { archivedBefore } = sweep;

  const rows = database
    .select({
      id: session.id,
      projectId: session.projectId,
      checkoutPath: session.checkoutPath,
      checkoutBranch: session.checkoutBranch,
    })
    .from(session)
    .where(
      and(
        isNotNull(session.archivedAt),
        isNull(session.parentSessionId),
        eq(session.keepCheckout, false),
        archivedBefore === undefined
          ? undefined
          : lt(session.archivedAt, archivedBefore),
      ),
    )
    .all();

  for (const row of rows) {
    if (sweep.signal?.aborted) return;
    await recoverArchivedCheckout(database, row, sweep);
  }
}
