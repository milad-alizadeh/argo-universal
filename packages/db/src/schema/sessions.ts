import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  type IndexBuilder,
  index,
  integer,
  snakeCase,
  text,
} from 'drizzle-orm/sqlite-core';
import { device } from '#schema-devices';
import { project } from '#schema-projects';
import { timestamp } from '#schema-timestamp';

export const turnStatuses = ['running', 'ended'] as const;

export const stopReasons = [
  'end_turn',
  'max_tokens',
  'max_turn_requests',
  'refusal',
  'cancelled',
  'error',
  'auth_required',
] as const;

export const sessionTitleSources = ['user', 'agent', 'prompt'] as const;

export const session = snakeCase.table(
  'session',
  {
    id: text().primaryKey(),
    projectId: text()
      .notNull()
      .references((): typeof project.id => project.id, { onDelete: 'cascade' }),
    agent: text().notNull(),
    title: text().notNull().default(''),
    titleSource: text({ enum: sessionTitleSources })
      .notNull()
      .default('prompt'),
    archivedAt: integer(),
    // The Project's archive setting when this Session was archived, so changing it later never removes a kept worktree.
    keepCheckout: integer({ mode: 'boolean' }).notNull().default(false),
    seenRevision: integer().notNull().default(0),
    activityAt: integer().notNull().default(0),
    // The Checkout's totals as last read; all three are null until a read stores them.
    changesFiles: integer(),
    changesAdditions: integer(),
    changesDeletions: integer(),
    failure: text(),
    vendorSessionId: text(),
    // The account directory the Session's Agent session runs on, so it stays on the account it started on (ADR-0080); null until its first opening.
    accountHome: text(),
    parentSessionId: text().references((): AnySQLiteColumn => session.id, {
      onDelete: 'set null',
    }),
    // Operation provenance is writable; ACP's parentSessionId remains read-only.
    startedBySessionId: text().references((): AnySQLiteColumn => session.id, {
      onDelete: 'set null',
    }),
    // A paired Server reports provenance without creating a local Session relationship.
    remoteStarterSessionId: text(),
    // Who started the Session and from which Device, so every opening tells its Agent where it is; null on Sessions made before it was kept.
    startedFrom: text({ mode: 'json' }),
    checkoutPath: text().notNull(),
    checkoutBranch: text(),
    // The branch the Checkout started from, so Changes compare against it however the main Checkout moves; null on a detached HEAD and on Sessions made before it was kept.
    checkoutBaseBranch: text(),
    checkoutType: text({ enum: ['worktree', 'main', 'starter'] }),
    vendorRef: text({ mode: 'json' }),
    // The config values the Session last ran with, as JSON, so a resume keeps its model and mode.
    configValues: text({ mode: 'json' })
      .notNull()
      .default(sql`'[]'`),
    promptQueue: text({ mode: 'json' })
      .notNull()
      .default(sql`'{"items":[],"pauseReason":null}'`),
    heldConfig: text({ mode: 'json' })
      .notNull()
      .default(sql`'[]'`),
    epoch: integer().notNull().default(0),
    projectionVersion: integer().notNull(),
    maxRevision: integer().notNull().default(0),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  },
  ({ parentSessionId, startedBySessionId }): IndexBuilder[] => [
    index('session_parent_session_id_index').on(parentSessionId),
    index('session_started_by_session_id_index').on(startedBySessionId),
  ],
);

export const turn = snakeCase.table(
  'turn',
  {
    id: text().primaryKey(),
    sessionId: text()
      .notNull()
      .references((): typeof session.id => session.id, { onDelete: 'cascade' }),
    status: text({ enum: turnStatuses }).notNull(),
    stopReason: text({ enum: stopReasons }),
    error: text({ mode: 'json' }),
    usage: text({ mode: 'json' }),
    model: text(),
    startedAt: timestamp(),
    endedAt: integer(),
  },
  ({ sessionId, startedAt }): IndexBuilder[] => [
    index('turn_session_id_started_at_index').on(sessionId, startedAt),
  ],
);

export const sessionSchedule = snakeCase.table(
  'session_schedule',
  {
    id: text().primaryKey(),
    sessionId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    prompt: text().notNull(),
    intervalSeconds: integer(),
    // A calendar repeat in a time zone, as JSON; null for a one-time or interval Schedule.
    calendar: text(),
    // Where an interval or calendar repeat counts from; null counts from nextAt.
    anchorAt: integer(),
    endsAt: integer(),
    nextAt: integer().notNull(),
    lastQueuedAt: integer(),
    lastSkippedAt: integer(),
    paused: integer({ mode: 'boolean' }).notNull().default(false),
    // A task Schedule's creation settings, as JSON; it is listed in Scheduled. Null for one made inside a Session.
    task: text(),
  },
  (row) => [index('session_schedule_due').on(row.paused, row.nextAt)],
);

// A Started Session's explicitly delegated Turn and its delivery receipt.
export const delegatedTurn = snakeCase.table(
  'delegated_turn',
  {
    id: text().primaryKey(),
    starterId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    sourceId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    turnId: text().notNull(),
    delivered: integer({ mode: 'boolean' }).notNull().default(false),
    revoked: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('delegated_turn_pending_index').on(table.delivered, table.revoked),
    index('delegated_turn_starter_index').on(table.starterId),
  ],
);

// A Remote starter (ADR-0071): a Session on another Server that delegated this Turn with Follow-through, and its acknowledgement.
export const remoteStarterTurn = snakeCase.table(
  'remote_starter_turn',
  {
    id: text().primaryKey(),
    // The Paired Device whose Connection carried the Prompt; only its Connections are offered the outcome.
    deviceId: text()
      .notNull()
      .references(() => device.id, { onDelete: 'cascade' }),
    starterSessionId: text().notNull(),
    starterTurnId: text().notNull(),
    sourceId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    turnId: text().notNull(),
    acknowledged: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('remote_starter_turn_device_index').on(
      table.deviceId,
      table.acknowledged,
    ),
  ],
);

// A starter Turn that forwarded Follow-through to a paired Server; only that Server's outcome for it is taken (ADR-0071).
export const forwardedFollowThrough = snakeCase.table(
  'forwarded_follow_through',
  {
    id: text().primaryKey(),
    starterTurnId: text()
      .notNull()
      .references(() => turn.id, { onDelete: 'cascade' }),
    server: text().notNull(),
  },
  (table) => [
    index('forwarded_follow_through_turn_index').on(
      table.starterTurnId,
      table.server,
    ),
  ],
);

// A delegated Turn's outcome that a paired Server handed over for one of this Server's starters, and its delivery receipt.
export const remoteDelegatedResult = snakeCase.table(
  'remote_delegated_result',
  {
    id: text().primaryKey(),
    starterId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    server: text().notNull(),
    sourceSessionId: text().notNull(),
    title: text().notNull(),
    // The outcome as JSON: the same record a local delegated result delivers.
    outcome: text().notNull(),
    delivered: integer({ mode: 'boolean' }).notNull().default(false),
    revoked: integer({ mode: 'boolean' }).notNull().default(false),
    // When this Server stored it; results reach the starter in this order.
    receivedAt: integer().notNull(),
  },
  (table) => [
    index('remote_delegated_result_pending_index').on(
      table.delivered,
      table.revoked,
    ),
    index('remote_delegated_result_starter_index').on(table.starterId),
  ],
);

// A closed starter Turn cannot admit another delegated result, even when its Prompt was queued.
export const closedFollowThrough = snakeCase.table('closed_follow_through', {
  turnId: text()
    .primaryKey()
    .references(() => turn.id, { onDelete: 'cascade' }),
});
