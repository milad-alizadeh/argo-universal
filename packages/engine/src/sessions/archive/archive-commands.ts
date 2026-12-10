import type {
  SessionArchiveOutput,
  SessionUnarchiveOutput,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import { resumableArchiveSchedules } from '../schedule-state';
import { requireSessionCommand, sendSessionCommand } from '../session-command';
import type { SessionActorRef } from '../session-machine';
import type { HandlerSources } from '../session-sources';
import { closeBorrowers } from './archive-borrowers';
import { settleWithin, type Snapshot } from './archive-settle';
import { approveCheckoutCleanup } from './checkout-cleanup';
import { restoreArchivedSession } from './restore-archived-session';

type ArchiveSources = HandlerSources<
  'readSession' | 'database' | 'findWriter' | 'archiveTerminals',
  | 'admit'
  | 'session'
  | 'isLaunchFailed'
  | 'open'
  | 'live'
  | 'queued'
  | 'context'
>;

type UnarchiveSources = HandlerSources<
  'readSession' | 'database' | 'findWriter' | 'findFeed' | 'archiveTerminals',
  | 'admit'
  | 'session'
  | 'isLaunchFailed'
  | 'open'
  | 'live'
  | 'queued'
  | 'context'
  | 'write'
>;

/*
 * How long an archive or an Undo may take before the caller is told. The Session machine bounds its own
 * stages: closing the Agent takes up to 5 s and the Feed flush up to 5 s, so an archive that works ends
 * within about 10 s plus its Writer commit. 30 s is three times that, and the same as the other Engine
 * network and process limits. When the limit passes, the Session actor carries on and may still finish;
 * only this acknowledgement stops waiting.
 */
const archiveSettleLimitMs = 30_000;

const archiveCommandType = 'session.archive';

// Only an active, top-level Session archives: a child is archived with its parent.
export function requireArchivable(
  sources: ArchiveSources,
  sessionId: string,
): void {
  const record = sources.readSession(sessionId);

  if (record.parentSessionId !== null || record.archivedAt !== null)
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'Only an active top-level Session can be archived',
    });
}

type IdleCheckSources = {
  open: {
    session: (sessionId: string) =>
      | {
          getSnapshot: () => {
            can: (command: { type: typeof archiveCommandType }) => boolean;
          };
        }
      | undefined;
    isLaunchFailed: (sessionId: string) => boolean;
  };
};

export function requireIdle(
  sources: IdleCheckSources,
  sessionId: string,
): void {
  const live = sources.open.session(sessionId);

  if (
    live &&
    !sources.open.isLaunchFailed(sessionId) &&
    !live.getSnapshot().can({ type: archiveCommandType })
  )
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'Only an idle Session can be archived',
    });
}

function startArchive(
  sources: ArchiveSources,
  sessionId: string,
): SessionActorRef {
  const live = sources.open.session(sessionId);

  if (!live) return openArchiving(sources, sessionId);

  sendSessionCommand(live, {
    type: archiveCommandType,
    terminals: sources.archiveTerminals,
  });

  return live;
}

const openArchiving = (
  sources: ArchiveSources,
  sessionId: string,
): SessionActorRef =>
  sources.open.open({
    type: 'sessions.archive',
    terminals: sources.archiveTerminals,
    sessionId,
    agent: sources.readSession(sessionId).agent,
  });

type PrepareArchiveOptions = {
  fingerprint?: string;
  limitMs: number;
};

// The checks and the borrowers' closing come before the Session's own archive starts.
async function prepareArchive(
  sources: ArchiveSources,
  sessionId: string,
  { fingerprint, limitMs }: PrepareArchiveOptions,
): Promise<SessionActorRef> {
  sources.open.admit();
  requireArchivable(sources, sessionId);

  const live = sources.open.session(sessionId);

  if (live) {
    if (sources.open.isLaunchFailed(sessionId))
      await settleWithin(
        live,
        (snapshot) => snapshot.status !== 'active',
        limitMs,
      );
    else requireSessionCommand(live, { type: archiveCommandType });
  }

  await closeBorrowers(sources, sessionId);
  requireArchivable(sources, sessionId);

  return startApprovedArchive(sources, sessionId, fingerprint);
}

function startApprovedArchive(
  sources: ArchiveSources,
  sessionId: string,
  fingerprint?: string,
): SessionActorRef {
  // Actor admission is synchronous. Store the approval only after it accepts the command.
  const actor = startArchive(sources, sessionId);

  approveCheckoutCleanup(sources.database, sessionId, fingerprint);

  return actor;
}

function requireArchived(outcome: Snapshot): void {
  if (!outcome.hasTag('archived'))
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: outcome.context.failure ?? 'Archive failed',
    });
}

export async function archiveSession(
  sources: ArchiveSources,
  sessionId: string,
  options: { limitMs?: number; fingerprint?: string } = {},
): Promise<SessionArchiveOutput> {
  const { limitMs = archiveSettleLimitMs, fingerprint } = options;

  const outcome = await settleWithin(
    await prepareArchive(sources, sessionId, { fingerprint, limitMs }),
    (snapshot) => snapshot.hasTag('archived') || snapshot.status !== 'active',
    limitMs,
  );

  requireArchived(outcome);

  return {};
}

function startUndo(
  sources: ArchiveSources,
  sessionId: string,
): SessionActorRef {
  sources.readSession(sessionId);
  const actor = sources.open.session(sessionId);

  if (!actor)
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'The Undo window has ended',
    });

  sendSessionCommand(actor, { type: 'session.unarchive' });

  return actor;
}

function requireUndoSucceeded(outcome: Snapshot): void {
  if (outcome.context.failure)
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: outcome.context.failure,
    });
}

export async function unarchiveSession(
  sources: UnarchiveSources,
  sessionId: string,
  limitMs: number = archiveSettleLimitMs,
): Promise<SessionUnarchiveOutput> {
  sources.open.admit();

  // No live actor means the Undo window has ended. Put the Session back from its saved branch.
  if (!sources.open.session(sessionId))
    return restoreArchivedSession(sources, sessionId);

  const outcome = await settleWithin(
    startUndo(sources, sessionId),
    (snapshot) => snapshot.status !== 'active',
    limitMs,
  );

  requireUndoSucceeded(outcome);

  const resumableSchedules = resumableArchiveSchedules(
    sources.database,
    outcome.context.archivePausedSchedules ?? [],
  );

  return resumableSchedules.length ? { resumableSchedules } : {};
}
