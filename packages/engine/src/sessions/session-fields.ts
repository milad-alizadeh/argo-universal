import { basename } from 'node:path';
import {
  PromptQueue,
  type SessionCheckout,
  SessionInfo,
  SessionRecord,
  SessionSnapshot,
} from '@repo/contracts';
import { isSessionBranch, sessionBranchOwner } from '@repo/git';
import { createRejectionCounter } from '@repo/machine-log';
import { TRPCError } from '@trpc/server';
import { ZodError, type infer as Infer } from 'zod';

const sessionSnapshotFields = SessionInfo.pick({
  projectId: true,
  title: true,
  archivedAt: true,
  titleSource: true,
  agent: true,
  parentSessionId: true,
  startedBySessionId: true,
})
  .extend(SessionRecord.pick({ remoteStarterSessionId: true }).shape)
  .extend(
    SessionSnapshot.pick({
      promptQueue: true,
      epoch: true,
      maxRevision: true,
      checkout: true,
    }).shape,
  );

export type SessionSnapshotFields = Infer<typeof sessionSnapshotFields>;

type CheckoutRow = {
  id: string;
  checkoutPath: SessionCheckout['path'];
  checkoutBranch: SessionCheckout['branch'];
  checkoutType?: SessionCheckout['type'] | null;
};

// A worktree is made in a folder named for the Session that owns it, on that Session's branch.
const isBorrowedWorktree = (row: CheckoutRow): boolean =>
  basename(row.checkoutPath) === sessionBranchOwner(row.checkoutBranch);

function checkoutType(row: CheckoutRow): SessionCheckout['type'] {
  if (isSessionBranch(row.checkoutBranch, row.id)) return 'worktree';

  return isBorrowedWorktree(row) ? 'starter' : 'main';
}

// A worktree Session runs on its own Session branch, a borrower in another Session's worktree; anything else is the main checkout.
export function toSessionCheckout(row: CheckoutRow): SessionCheckout {
  return {
    type: row.checkoutType ?? checkoutType(row),
    path: row.checkoutPath,
    branch: row.checkoutBranch,
  };
}

export type SessionFieldsRow = Pick<
  SessionRecord,
  | 'id'
  | 'projectId'
  | 'title'
  | 'archivedAt'
  | 'titleSource'
  | 'agent'
  | 'parentSessionId'
  | 'startedBySessionId'
  | 'remoteStarterSessionId'
  | 'epoch'
  | 'maxRevision'
  | 'checkoutPath'
  | 'checkoutBranch'
  | 'checkoutType'
> & { promptQueue: unknown };

const unrecognisedSession = (): TRPCError =>
  new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Unrecognised Session row',
  });

type RowReader = (sessionId: string) => SessionFieldsRow | undefined;

type RowRejections = ReturnType<typeof createRejectionCounter>;

type RowFailure = { error: unknown };

const isMalformedRow = ({ error }: RowFailure): boolean =>
  error instanceof ZodError || error instanceof SyntaxError;

function readKnownRow(
  readRow: RowReader,
  rejections: RowRejections,
  sessionId: string,
): SessionFieldsRow | undefined {
  try {
    return readRow(sessionId);
  } catch (error) {
    if (!isMalformedRow({ error })) throw error;

    rejections.report('rejected database row', error);
    throw unrecognisedSession();
  }
}

function snapshotFields(stored: SessionFieldsRow): SessionSnapshotFields {
  return {
    projectId: stored.projectId,
    title: stored.title,
    archivedAt: stored.archivedAt,
    titleSource: stored.titleSource,
    agent: stored.agent,
    parentSessionId: stored.parentSessionId,
    startedBySessionId: stored.startedBySessionId,
    remoteStarterSessionId: stored.remoteStarterSessionId,
    promptQueue: PromptQueue.parse(stored.promptQueue),
    epoch: stored.epoch,
    maxRevision: stored.maxRevision,
    checkout: toSessionCheckout(stored),
  };
}

function validateFields(
  stored: SessionFieldsRow,
  rejections: RowRejections,
): SessionSnapshotFields {
  const parsed = sessionSnapshotFields.safeParse(snapshotFields(stored));

  if (parsed.success) return parsed.data;

  rejections.report('rejected database row', parsed.error);
  throw unrecognisedSession();
}

const missingSession = (sessionId: string): TRPCError =>
  new TRPCError({ code: 'NOT_FOUND', message: `No Session ${sessionId}` });

// A missing row is NOT_FOUND; a row that fails its shape is reported and refused.
export function createFieldsReader(
  readRow: RowReader,
): (sessionId: string) => SessionSnapshotFields {
  const rejections = createRejectionCounter('sessions');

  return (sessionId: string): SessionSnapshotFields => {
    const stored = readKnownRow(readRow, rejections, sessionId);

    if (!stored) throw missingSession(sessionId);

    return validateFields(stored, rejections);
  };
}
