import { delegatedExcerptLimit } from '@repo/contracts/operations/paired-servers';
import type { Database } from '@repo/db';
import {
  closedFollowThrough,
  delegatedTurn,
  feedRow,
  remoteDelegatedResult,
  turn,
} from '@repo/db/schema';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  hydrateStoredFeedRow,
  messageText,
  storedFeedColumns,
} from '../../feed';
import type { StorageTransaction, WriterJob } from '../../storage';

const pending = and(
  eq(delegatedTurn.delivered, false),
  eq(delegatedTurn.revoked, false),
);

export type DelegatedTurn = typeof delegatedTurn.$inferSelect;

export type SettledDelegation = {
  work: DelegatedTurn;
  stopReason: (typeof turn.$inferSelect)['stopReason'];
  error: (typeof turn.$inferSelect)['error'];
};

type PendingDelegation = SettledDelegation & {
  status: (typeof turn.$inferSelect)['status'];
};

export function pendingDelegations(database: Database): PendingDelegation[] {
  return database
    .select({
      work: delegatedTurn,
      status: turn.status,
      stopReason: turn.stopReason,
      error: turn.error,
    })
    .from(delegatedTurn)
    .innerJoin(
      turn,
      and(
        eq(turn.id, delegatedTurn.turnId),
        eq(turn.sessionId, delegatedTurn.sourceId),
      ),
    )
    .where(pending)
    .orderBy(turn.endedAt, delegatedTurn.id)
    .all();
}

const excerptLimit = delegatedExcerptLimit;

type DelegatedOutcome = Pick<SettledDelegation, 'stopReason' | 'error'> & {
  sourceSessionId: string;
  turnId: string;
  messageId: string | undefined;
  excerpt: string | undefined;
};

export function delegatedOutcome(
  database: Database,
  {
    work,
    stopReason,
    error,
  }: Omit<SettledDelegation, 'work'> & {
    work: Pick<DelegatedTurn, 'sourceId' | 'turnId'>;
  },
): DelegatedOutcome {
  const last = database
    .select(storedFeedColumns)
    .from(feedRow)
    .where(
      and(
        eq(feedRow.sessionId, work.sourceId),
        eq(feedRow.turnId, work.turnId),
        eq(feedRow.sessionUpdate, 'agent_message'),
        eq(feedRow.state, 'settled'),
      ),
    )
    .orderBy(desc(feedRow.position))
    .get();

  const message = last && hydrateStoredFeedRow(work.sourceId, last);

  return {
    sourceSessionId: work.sourceId,
    turnId: work.turnId,
    stopReason,
    error,
    messageId: last?.id,
    excerpt:
      message?.sessionUpdate === 'agent_message'
        ? messageText(message.content).slice(0, excerptLimit)
        : undefined,
  };
}

export function delivered(ids: string[]): WriterJob {
  return {
    describe: () => 'Record delegated Turn delivery',
    commit: (tx) => {
      tx.update(delegatedTurn)
        .set({ delivered: true })
        .where(inArray(delegatedTurn.id, ids))
        .run();
      tx.update(remoteDelegatedResult)
        .set({ delivered: true })
        .where(inArray(remoteDelegatedResult.id, ids))
        .run();
    },
  };
}

export function revokeDelegations(
  tx: StorageTransaction,
  starterIds: string[],
): void {
  tx.insert(closedFollowThrough)
    .select(
      tx
        .select({ turnId: turn.id })
        .from(turn)
        .where(inArray(turn.sessionId, starterIds)),
    )
    .onConflictDoNothing()
    .run();
  tx.update(delegatedTurn)
    .set({ revoked: true })
    .where(inArray(delegatedTurn.starterId, starterIds))
    .run();
  tx.update(remoteDelegatedResult)
    .set({ revoked: true })
    .where(inArray(remoteDelegatedResult.starterId, starterIds))
    .run();
}

export function closeFollowThrough(starterId: string): WriterJob {
  return {
    describe: () => 'Close delegated follow-through',
    commit: (tx) => revokeDelegations(tx, [starterId]),
  };
}

export function allowsDelegation(
  database: Database,
  starterId: string,
  ids: string[],
): boolean {
  const rows = database
    .select({ id: delegatedTurn.id })
    .from(delegatedTurn)
    .where(
      and(
        eq(delegatedTurn.starterId, starterId),
        eq(delegatedTurn.revoked, false),
        inArray(delegatedTurn.id, ids),
      ),
    )
    .all();

  // A paired Server's outcome (ADR-0071) is delivered under its stored id beside local ones.
  const remote = database
    .select({ id: remoteDelegatedResult.id })
    .from(remoteDelegatedResult)
    .where(
      and(
        eq(remoteDelegatedResult.starterId, starterId),
        eq(remoteDelegatedResult.revoked, false),
        inArray(remoteDelegatedResult.id, ids),
      ),
    )
    .all();

  return rows.length + remote.length === ids.length;
}
