import { existsSync } from 'node:fs';
import type { SessionUnarchiveOutput } from '@repo/contracts';
import type { Database } from '@repo/db';
import { session, sessionSchedule } from '@repo/db/schema';
import { listBranches, restoreMissingCheckout } from '@repo/git';
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { readProjectPath } from '../../projects';
import { resumableArchiveSchedules } from '../schedule-state';
import {
  toSessionCheckout,
  type SessionSnapshotFields,
} from '../session-fields';
import { writeSessionNotice } from '../session-notice';
import { readBorrowerIds } from './archive-borrowers';
import { SessionArchiveJob } from './archive-storage';

type RestoreSources = Parameters<typeof writeSessionNotice>[0];

const conflict = (message: string): TRPCError =>
  new TRPCError({ code: 'CONFLICT', message });

const noticeTitle = (
  fate: 'recreated' | 'kept',
  branch: string | null,
): string =>
  fate === 'recreated' && branch
    ? `Unarchived. Checkout recreated on ${branch}.`
    : 'Unarchived.';

function restoredIds(
  database: Database,
  sessionId: string,
  archivedAt: number,
): string[] {
  const children = database
    .select({ id: session.id })
    .from(session)
    .where(eq(session.parentSessionId, sessionId))
    .all()
    .map(({ id }) => id);

  return [
    sessionId,
    ...children,
    ...readBorrowerIds(database, sessionId, archivedAt),
  ];
}

function archivedWithOwner(
  database: Database,
  sessionId: string,
  record: SessionSnapshotFields,
): boolean {
  if (record.checkout.type === 'worktree' || record.archivedAt === null)
    return false;

  return database
    .select({
      id: session.id,
      checkoutPath: session.checkoutPath,
      checkoutBranch: session.checkoutBranch,
      checkoutType: session.checkoutType,
    })
    .from(session)
    .where(
      and(
        eq(session.checkoutPath, record.checkout.path),
        ne(session.id, sessionId),
        isNull(session.parentSessionId),
        eq(session.archivedAt, record.archivedAt),
      ),
    )
    .all()
    .some((row) => toSessionCheckout(row).type === 'worktree');
}

function pausedTargets(
  database: Database,
  sessionIds: string[],
): NonNullable<SessionUnarchiveOutput['resumableSchedules']> {
  if (!sessionIds.length) return [];

  return database
    .select({
      sessionId: sessionSchedule.sessionId,
      id: sessionSchedule.id,
    })
    .from(sessionSchedule)
    .where(
      and(
        inArray(sessionSchedule.sessionId, sessionIds),
        eq(sessionSchedule.paused, true),
      ),
    )
    .all();
}

const savedBranch = (checkout: SessionSnapshotFields['checkout']): string => {
  if (checkout.branch) return checkout.branch;

  throw conflict(
    'This Session has no branch, so its Checkout cannot be recreated.',
  );
};

async function recreateWorktree(
  database: Database,
  record: SessionSnapshotFields,
  branch: string,
): Promise<void> {
  const projectPath = readProjectPath(database, record.projectId);
  const listed = await listBranches(projectPath);

  if (!listed.branches.includes(branch))
    throw conflict(
      `Branch ${branch} is gone, so the Checkout cannot be recreated.`,
    );

  try {
    await restoreMissingCheckout(projectPath, record.checkout);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';

    throw conflict(
      detail
        ? `The Checkout could not be recreated from ${branch}. ${detail}`
        : `The Checkout could not be recreated from ${branch}.`,
    );
  }

  if (!existsSync(record.checkout.path))
    throw conflict(`The Checkout could not be recreated from ${branch}.`);
}

async function ensureCheckout(
  database: Database,
  record: SessionSnapshotFields,
): Promise<'recreated' | 'kept'> {
  const { checkout } = record;

  if (existsSync(checkout.path)) return 'kept';

  if (checkout.type !== 'worktree') throw conflict('The Checkout is gone.');

  await recreateWorktree(database, record, savedBranch(checkout));

  return 'recreated';
}

export async function restoreArchivedSession(
  sources: RestoreSources,
  sessionId: string,
): Promise<SessionUnarchiveOutput> {
  const record = sources.readSession(sessionId);

  if (record.archivedAt === null)
    throw conflict('Only an archived Session can be unarchived');

  if (record.parentSessionId !== null)
    throw conflict(
      'A child Session is restored with the Session that archived it.',
    );

  if (archivedWithOwner(sources.database, sessionId, record))
    throw conflict(
      'A borrowed Checkout is restored with the Session that owns it.',
    );

  const fate = await ensureCheckout(sources.database, record);
  const ids = restoredIds(sources.database, sessionId, record.archivedAt);

  await writeSessionNotice(sources, {
    sessionId,
    notice: {
      id: `${sessionId}:unarchived:${record.archivedAt}`,
      sessionUpdate: 'notice',
      state: 'settled',
      severity: 'info',
      title: noticeTitle(fate, record.checkout.branch),
    },
    advance: new SessionArchiveJob(ids, null, false),
  });

  const resumableSchedules = resumableArchiveSchedules(
    sources.database,
    pausedTargets(sources.database, ids),
  );

  return resumableSchedules.length ? { resumableSchedules } : {};
}
