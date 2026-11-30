import {
  type PrimaryKeyBuilder,
  integer,
  primaryKey,
  snakeCase,
  text,
} from 'drizzle-orm/sqlite-core';
import { session } from '#schema-sessions';

export const workflowStates = [
  'running',
  'completed',
  'failed',
  'stopped',
  'lost',
] as const;

// A workflow an Agent runs in the background: a named run of agents in phases, which are not Sessions of their own.
export const workflow = snakeCase.table(
  'workflow',
  {
    sessionId: text()
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    // The Agent's async task id.
    id: text().notNull(),
    toolCallId: text(),
    name: text().notNull(),
    description: text(),
    state: text({ enum: workflowStates }).notNull(),
    tokens: integer().notNull(),
    startedAt: integer().notNull(),
    endedAt: integer(),
    // Its phases and agents, as the Agent last reported them; the Server validates them on write and read.
    progress: text({ mode: 'json' }).notNull(),
  },
  (table): PrimaryKeyBuilder[] => [
    primaryKey({ columns: [table.sessionId, table.id] }),
  ],
);
