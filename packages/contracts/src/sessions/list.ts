import { z } from 'zod';
import { sessionColumns } from '../columns';
import { ChangesSummary } from './changes';
import { CheckoutChoice } from './new';

/*
 * Input of `session.list`, after ACP `ListSessionsRequest`, filtered by Project instead of `cwd`.
 * With no `archived`, active and archived Sessions both list; they always order by last activity, most recent first.
 */
export const SessionListInput = z.strictObject({
  projectId: sessionColumns.shape.projectId.optional(),
  // Lists only this Session, such as a Plugin's SessionRow reading the one it draws; none when it is not top level.
  sessionId: sessionColumns.shape.id.optional(),
  archived: z.boolean().optional(),
  // The App keeps tasks and the Sessions they start together in Scheduled: `started` lists the Sessions a task started, `tasks` the task Sessions too.
  taskSessions: z.enum(['exclude', 'started', 'tasks']).optional(),
  query: z.string().optional(),
  cursor: z.string().optional(),
  direction: z.literal('forward').optional(),
});

export type SessionListInput = z.infer<typeof SessionListInput>;

export const SessionStatus = z.enum([
  'needs_input',
  'running',
  'failed',
  'unread',
  'idle',
]);

export type SessionStatus = z.infer<typeof SessionStatus>;

const SessionTitleSource = sessionColumns.shape.titleSource;

export const SessionCheckout = z.strictObject({
  type: CheckoutChoice,
  path: sessionColumns.shape.checkoutPath,
  branch: sessionColumns.shape.checkoutBranch,
});

export type SessionCheckout = z.infer<typeof SessionCheckout>;

const SessionWorkCount = z.strictObject({
  running: z.int(),
  total: z.int(),
});

// One Session in a list, after ACP `SessionInfo`: `session` columns under ACP names, times in Unix milliseconds.
export const SessionInfo = z.strictObject({
  ...sessionColumns.pick({
    projectId: true,
    agent: true,
    parentSessionId: true,
    startedBySessionId: true,
    createdAt: true,
    updatedAt: true,
  }).shape,
  sessionId: sessionColumns.shape.id,
  taskSessionId: sessionColumns.shape.id.optional(),
  cwd: sessionColumns.shape.checkoutPath,
  status: SessionStatus,
  title: sessionColumns.shape.title,
  titleSource: SessionTitleSource,
  activity: z.string(),
  activityAt: sessionColumns.shape.activityAt,
  checkout: SessionCheckout,
  plan: z
    .strictObject({
      done: z.int(),
      inProgress: z.int().optional(),
      total: z.int(),
    })
    .nullable(),
  subagents: SessionWorkCount,
  shells: SessionWorkCount,
  archivedAt: sessionColumns.shape.archivedAt,
  // The Checkout's totals as last read; null until one is.
  changes: ChangesSummary.nullable(),
  pullRequest: z.null(),
});

export type SessionInfo = z.infer<typeof SessionInfo>;

/*
 * What a Session's row shows, as a key two readings of it compare by: everything but `updatedAt`, which no list draws.
 * A running Session's row is read again on each write to its Feed, which moves `updatedAt` about once a second while
 * nothing shown has changed; the Server publishes, and the App draws, a row only when this key changes.
 */
export function listedSessionFacts({
  updatedAt: _written,
  ...facts
}: SessionInfo): string {
  return JSON.stringify(facts);
}

export const SessionListOutput = z.strictObject({
  sessions: z.array(SessionInfo),
  nextCursor: z.string().nullable(),
});

export type SessionListOutput = z.infer<typeof SessionListOutput>;
