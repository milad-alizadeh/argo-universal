import { snakeCase, text } from 'drizzle-orm/sqlite-core';
import { agentServers } from '#schema-agent-servers';

/*
 * The latest Usage limits of one Agent, global to the Server (ADR-0072). The account's windows and the limits the
 * Agent reported on its own requests are kept apart, so a new account read replaces only its own windows.
 * `account` is the Agent account they were read under; a different one drops them (ADR-0079).
 */
export const agentUsageLimits = snakeCase.table('agent_usage_limits', {
  agent: text()
    .primaryKey()
    .references(() => agentServers.id, { onDelete: 'cascade' }),
  acpLimits: text({ mode: 'json' }).notNull(),
  accountLimits: text({ mode: 'json' }).notNull(),
  account: text({ mode: 'json' }),
});
