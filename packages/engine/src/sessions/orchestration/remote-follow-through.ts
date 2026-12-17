import {
  DelegatedOutcomeRecord,
  type RemoteOutcome,
} from '@repo/contracts/operations/paired-servers';
import type { Database } from '@repo/db';
import {
  closedFollowThrough,
  forwardedFollowThrough,
  remoteDelegatedResult,
  remoteStarterTurn,
  session,
  turn,
} from '@repo/db/schema';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../../storage';
import { delegatedOutcome } from './result-store';

/*
 * Follow-through across paired Servers (ADR-0071). The destination's Feed commit records a Remote starter for each
 * delegated Turn (`recordDelegatedTurns`), and the destination offers its outcome to the Paired Device that carried the
 * Prompt until that Device acknowledges it. The originating Server stores each outcome once, by the destination's Server id and record id, and queues it as a delegated result.
 */

// Destination: each ended Turn's outcome that this Paired Device has not acknowledged, oldest first.
function pendingRemoteOutcomes(
  database: Database,
  deviceId: string,
): RemoteOutcome[] {
  return database
    .select({
      work: remoteStarterTurn,
      title: session.title,
      stopReason: turn.stopReason,
      error: turn.error,
    })
    .from(remoteStarterTurn)
    .innerJoin(
      turn,
      and(
        eq(turn.id, remoteStarterTurn.turnId),
        eq(turn.sessionId, remoteStarterTurn.sourceId),
      ),
    )
    .innerJoin(session, eq(session.id, remoteStarterTurn.sourceId))
    .where(
      and(
        eq(remoteStarterTurn.deviceId, deviceId),
        eq(remoteStarterTurn.acknowledged, false),
        eq(turn.status, 'ended'),
      ),
    )
    .orderBy(turn.endedAt, remoteStarterTurn.id)
    .all()
    .map(({ work, title, stopReason, error }) => ({
      id: work.id,
      starterSessionId: work.starterSessionId,
      starterTurnId: work.starterTurnId,
      title: title.trim() || 'Started Session',
      outcome: DelegatedOutcomeRecord.parse(
        delegatedOutcome(database, { work, stopReason, error }),
      ),
    }));
}

// Destination: the Paired Device's App stored these outcomes on its own Server.
export function acknowledgeRemoteOutcomes(
  deviceId: string,
  ids: readonly string[],
): WriterJob {
  return {
    describe: () => 'Record Remote starter acknowledgement',
    commit: (tx) => {
      tx.update(remoteStarterTurn)
        .set({ acknowledged: true })
        .where(
          and(
            eq(remoteStarterTurn.deviceId, deviceId),
            inArray(remoteStarterTurn.id, [...ids]),
          ),
        )
        .run();
    },
  };
}

// Originating Server: the starter Turn forwarded Follow-through to this paired Server.
export function recordForwardedFollowThrough(
  server: string,
  starterTurnId: string,
): WriterJob {
  return {
    describe: () => 'Record forwarded Follow-through',
    commit: (tx) => {
      tx.insert(forwardedFollowThrough)
        .values({
          id: JSON.stringify([server, starterTurnId]),
          starterTurnId,
          server,
        })
        .onConflictDoNothing()
        .run();
    },
  };
}

/*
 * Originating Server: whether the starter still takes this outcome. Only a Turn that forwarded Follow-through to this
 * Server is answered, so no paired Server can queue text in a starter it was never asked by; an archived starter or a
 * closed Turn drops it.
 */
function acceptsOutcome(
  tx: StorageTransaction,
  server: string,
  { starterSessionId, starterTurnId }: RemoteOutcome,
): boolean {
  return !!tx
    .select({ id: session.id })
    .from(session)
    .innerJoin(turn, eq(turn.sessionId, session.id))
    .where(
      and(
        eq(session.id, starterSessionId),
        eq(turn.id, starterTurnId),
        isNull(session.archivedAt),
        sql`not exists (select 1 from ${closedFollowThrough} where ${closedFollowThrough.turnId} = ${turn.id})`,
        sql`exists (select 1 from ${forwardedFollowThrough} where ${forwardedFollowThrough.starterTurnId} = ${turn.id} and ${forwardedFollowThrough.server} = ${server})`,
      ),
    )
    .get();
}

const remoteResultId = (server: string, id: string): string =>
  JSON.stringify([server, id]);

const handovers = new WeakSet<WriterJob>();

// Whether a committed batch stored outcomes, so delegated results reads them only then (ADR-0071).
export const storesRemoteResults = (jobs: readonly WriterJob[]): boolean =>
  jobs.some((job) => handovers.has(job));

// Originating Server: stores each outcome once; handing one over again after a dropped Connection changes nothing.
export function acceptRemoteOutcomes(
  server: string,
  outcomes: readonly RemoteOutcome[],
  now: number,
): WriterJob {
  const job: WriterJob = {
    describe: () => 'Store delegated results from a paired Server',
    commit: (tx) => {
      for (const outcome of outcomes) {
        if (!acceptsOutcome(tx, server, outcome)) continue;
        tx.insert(remoteDelegatedResult)
          .values({
            id: remoteResultId(server, outcome.id),
            starterId: outcome.starterSessionId,
            server,
            sourceSessionId: outcome.outcome.sourceSessionId,
            title: outcome.title,
            outcome: JSON.stringify(outcome.outcome),
            receivedAt: now,
          })
          .onConflictDoNothing()
          .run();
      }
    },
  };

  handovers.add(job);

  return job;
}

export type RemoteDelegatedResult = typeof remoteDelegatedResult.$inferSelect;

// Originating Server: stored outcomes that have not reached their starter's queue.
export function pendingRemoteResults(
  database: Database,
): RemoteDelegatedResult[] {
  return database
    .select()
    .from(remoteDelegatedResult)
    .where(
      and(
        eq(remoteDelegatedResult.delivered, false),
        eq(remoteDelegatedResult.revoked, false),
      ),
    )
    .orderBy(remoteDelegatedResult.receivedAt, remoteDelegatedResult.id)
    .all();
}

// How long an unacknowledged outcome waits before it is offered again, so an App that failed to hand it over retries.
const reofferMs = 15_000;

type OutcomeSources = {
  database: Database;
  findWriter: () =>
    | {
        on: (
          event: 'writer.committed',
          listener: () => void,
        ) => { unsubscribe: () => void };
      }
    | undefined;
};

type OfferWake = {
  // Resolves on a commit or abort, or after `reofferMs` while outcomes wait; true when it is time to offer them again.
  next: (waiting: boolean) => Promise<boolean>;
  stop: () => void;
};

function offerWake(sources: OutcomeSources, signal: AbortSignal): OfferWake {
  let wake = Promise.withResolvers<void>();
  const changed = (): void => wake.resolve();
  const writer = sources.findWriter()?.on('writer.committed', changed);

  signal.addEventListener('abort', changed, { once: true });

  return {
    next: async (waiting) => {
      let reoffer = false;

      const timer = waiting
        ? setTimeout(() => {
            reoffer = true;
            changed();
          }, reofferMs)
        : undefined;

      await wake.promise;
      wake = Promise.withResolvers<void>();
      clearTimeout(timer);

      return reoffer;
    },
    stop: () => {
      writer?.unsubscribe();
      signal.removeEventListener('abort', changed);
    },
  };
}

// Destination: the Paired Device's pending outcomes, again on each commit that changes them and while any wait.
export async function* remoteOutcomeOffers(
  sources: OutcomeSources,
  deviceId: string,
  signal: AbortSignal,
): AsyncGenerator<RemoteOutcome[]> {
  const wake = offerWake(sources, signal);
  let previous: string | undefined;

  try {
    while (!signal.aborted) {
      const outcomes = pendingRemoteOutcomes(sources.database, deviceId);
      const key = JSON.stringify(outcomes.map(({ id }) => id));

      if (outcomes.length > 0 && key !== previous) yield outcomes;
      previous = key;

      if (await wake.next(outcomes.length > 0)) previous = undefined;
    }
  } finally {
    wake.stop();
  }
}
