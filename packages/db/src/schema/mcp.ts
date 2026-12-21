import { sql } from 'drizzle-orm';
import {
  foreignKey,
  primaryKey,
  snakeCase,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';
import { project } from '#schema-projects';
import { timestamp } from '#schema-timestamp';

// How Argo reaches a managed MCP server: an HTTPS endpoint it brokers, or a command already installed on the Server Device.
export const mcpServerKinds = ['https', 'command'] as const;

/*
 * One MCP server the Server owns (ADR-0065). Its name is what the Agent sees, so it is unique across the Server.
 * `env` holds variable names only; their values live in the OS secret store (ADR-0051), never here.
 */
export const mcpServer = snakeCase.table('mcp_server', {
  id: text().primaryKey(),
  name: text().notNull().unique(),
  kind: text({ enum: mcpServerKinds }).notNull(),
  url: text(),
  command: text(),
  args: text({ mode: 'json' })
    .notNull()
    .default(sql`'[]'`),
  env: text({ mode: 'json' })
    .notNull()
    .default(sql`'[]'`),
  /*
   * The public OAuth client this Server Device registered with the server's authorization server, and where that
   * authorization server answers (#2622). It carries no secret, so it is configuration rather than a Secret
   * (ADR-0051); the tokens it obtains are Secrets and live in the OS secret store. Null until a Connect registers one.
   */
  oauthClient: text({ mode: 'json' }),
  createdAt: timestamp(),
});

// How a sign-in was acquired: a token the person pasted, or an authorization Argo ran itself.
export const mcpSignInKinds = ['token', 'oauth'] as const;

/*
 * One named MCP sign-in for a server, which several Projects may select independently (ADR-0065).
 * `identity` is what the vendor confirmed, so reconnecting restores this sign-in; it is null when the vendor gives none.
 */
export const mcpSignIn = snakeCase.table(
  'mcp_sign_in',
  {
    id: text().primaryKey(),
    serverId: text()
      .notNull()
      .references(() => mcpServer.id, { onDelete: 'cascade' }),
    label: text().notNull(),
    kind: text({ enum: mcpSignInKinds }).notNull(),
    identity: text(),
    createdAt: timestamp(),
  },
  (table) => [unique().on(table.serverId, table.id)],
);

/*
 * One Project's explicit enablement of a server, with the sign-in it selected. A row exists only once the person
 * enables the server there: Argo never falls back to another sign-in, and removing the selected one leaves the row
 * without a sign-in so the Project must select a replacement explicitly (ADR-0065).
 */
export const projectMcpServer = snakeCase.table(
  'project_mcp_server',
  {
    projectId: text()
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    serverId: text()
      .notNull()
      .references(() => mcpServer.id, { onDelete: 'cascade' }),
    signInId: text(),
    createdAt: timestamp(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.serverId] }),
    foreignKey({
      columns: [table.serverId, table.signInId],
      foreignColumns: [mcpSignIn.serverId, mcpSignIn.id],
    }).onDelete('set null'),
  ],
);
