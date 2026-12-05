import type { Database } from '@repo/db';
import { feedRow, session, turn } from '@repo/db/schema';
import { and, eq, gt, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { storedAgentMessageRevision } from '../feed';

const ending = alias(feedRow, 'notification_turn_end');

/*
 * A pending completion must describe Unread content from its own committed Turn.
 * The shared seen revision is consulted again on each retry.
 */
export function hasUnreadTurnResult(
  database: Database,
  { sessionId, turnId }: { sessionId: string; turnId: string },
): boolean {
  return (
    database
      .select({ position: feedRow.position })
      .from(feedRow)
      .innerJoin(session, eq(session.id, feedRow.sessionId))
      .innerJoin(
        turn,
        and(eq(turn.id, feedRow.turnId), eq(turn.sessionId, session.id)),
      )
      .innerJoin(
        ending,
        and(eq(ending.sessionId, session.id), eq(ending.id, `${turnId}:end`)),
      )
      .where(
        and(
          eq(session.id, sessionId),
          isNull(session.archivedAt),
          isNull(session.parentSessionId),
          isNull(session.failure),
          eq(turn.id, turnId),
          eq(turn.status, 'ended'),
          or(
            ne(turn.stopReason, 'error'),
            sql`json_extract(${turn.error}, '$.code') = 'interrupted'`,
          ),
          eq(feedRow.sessionUpdate, 'agent_message'),
          lte(feedRow.revision, ending.revision),
          gt(storedAgentMessageRevision, session.seenRevision),
        ),
      )
      .get() !== undefined
  );
}
