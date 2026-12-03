import type { SessionRecord, SessionUpdate } from '@repo/contracts';
import { feedRow } from '@repo/db/schema';
import { and, desc, eq, gt, sql, type SQL } from 'drizzle-orm';
import { readStoredFeedRow, storedFeedColumns } from '../../../feed';
import type { ListReadInput } from './input';

type ActivitySession = Pick<
  SessionRecord,
  'id' | 'seenRevision' | 'maxRevision'
>;

export function unreadAgentMessage(
  update: SessionUpdate,
  seenRevision: number,
): boolean {
  if (update.sessionUpdate !== 'agent_message') return false;

  const settlement = update._meta?.argo?.settlement;

  const revision =
    settlement?.revision === update.revision
      ? settlement.contentRevision
      : update.revision;

  return revision > seenRevision;
}

export function readStoredActivity(
  input: ListReadInput,
  row: ActivitySession,
): (SessionUpdate | undefined)[] {
  return [
    ...readStoredMessages(input, row),
    ...readActivityKind({ input, sessionId: row.id, kind: 'plan_update' }),
  ];
}

function readStoredMessages(
  input: ListReadInput,
  { id: sessionId, seenRevision, maxRevision }: ActivitySession,
): (SessionUpdate | undefined)[] {
  const read = { input, sessionId, kind: 'agent_message' } as const;
  const latest = readActivityKind(read);
  const message = latest[0];

  // The preview follows Feed position. An earlier message can have a newer revision.
  return message &&
    maxRevision > seenRevision &&
    !unreadAgentMessage(message, seenRevision)
    ? [...latest, ...readActivityKind({ ...read, afterRevision: seenRevision })]
    : latest;
}

type ActivityKind = 'agent_message' | 'plan_update';

type ActivityRead = {
  input: ListReadInput;
  sessionId: string;
  kind: ActivityKind;
  afterRevision?: number;
};

function readActivityKind(
  request: ActivityRead,
): (SessionUpdate | undefined)[] {
  const { input, sessionId } = request;

  return input.database
    .select(storedFeedColumns)
    .from(feedRow)
    .where(activityFilter(request))
    .orderBy(desc(activityOrder(request)))
    .limit(1)
    .all()
    .map((stored): SessionUpdate | undefined =>
      readActivityRow(input, sessionId, stored),
    );
}

function activityOrder({
  kind,
  afterRevision,
}: ActivityRead): SQL | typeof feedRow.position {
  if (afterRevision !== undefined) return feedRow.revision;

  return kind === 'plan_update'
    ? sql`coalesce(json_extract(${feedRow.payload}, '$._meta.argo.contentRevision'), ${feedRow.revision})`
    : feedRow.position;
}

const settlementRevision = sql`json_extract(${feedRow.payload}, '$._meta.argo.settlement.revision')`;

const settledContentRevision = sql`json_extract(${feedRow.payload}, '$._meta.argo.settlement.contentRevision')`;

const messageRevision = sql<number>`case when ${settlementRevision} = ${feedRow.revision} then ${settledContentRevision} else ${feedRow.revision} end`;

function activityFilter({
  sessionId,
  kind,
  afterRevision,
}: ActivityRead): SQL | undefined {
  return and(
    eq(feedRow.sessionId, sessionId),
    eq(feedRow.sessionUpdate, kind),
    afterRevision === undefined
      ? undefined
      : gt(feedRow.revision, afterRevision),
    afterRevision === undefined
      ? undefined
      : gt(messageRevision, afterRevision),
  );
}

function readActivityRow(
  input: ListReadInput,
  sessionId: string,
  stored: Parameters<typeof readStoredFeedRow>[1],
): SessionUpdate | undefined {
  return input.validate((): SessionUpdate =>
    readStoredFeedRow(sessionId, stored),
  );
}
