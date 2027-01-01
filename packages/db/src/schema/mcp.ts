import { sql } from 'drizzle-orm';
import { integer, snakeCase, text } from 'drizzle-orm/sqlite-core';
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
 * The MCP sign-in of one server: the account Argo reaches it as in every Session (ADR-0065). A server has one in v1,
 * which the write that keeps a sign-in enforces rather than a constraint here, so several can come later without
 * moving a row.
 *
 * `identity` is the account id the vendor confirmed, so reconnecting restores this sign-in, and `accountName` is the
 * name it gave for that account; both are null when the vendor names none. `label` is the person's own name for a
 * pasted token, which proves nothing about whose it is. `disconnectedAt` blocks every call from the moment the person
 * disconnects, before its token has left the OS secret store.
 */
export const mcpSignIn = snakeCase.table('mcp_sign_in', {
  id: text().primaryKey(),
  serverId: text()
    .notNull()
    .references(() => mcpServer.id, { onDelete: 'cascade' }),
  label: text(),
  kind: text({ enum: mcpSignInKinds }).notNull(),
  identity: text(),
  accountName: text(),
  disconnectedAt: integer(),
  createdAt: timestamp(),
});
