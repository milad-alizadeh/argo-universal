import type {
  CommandMcpServer,
  HttpsMcpServer,
  McpServer,
  McpServerRow,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import { mcpServer, mcpSignIn } from '@repo/db/schema';
import { asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { McpSecrets } from './mcp-secrets';
import { readMcpSignIn, signInRow } from './mcp-sign-ins';

// JSON columns are text the Server validates on read (`packages/db/src/schema.ts`).
const Names = z.array(z.string());

type ServerColumns = typeof mcpServer.$inferSelect;

/*
 * One row read as the server it is. The table holds both kinds in one shape, with a nullable column for each, so
 * this is the one place that decides which kind a row is: every reader downstream is handed a server whose kind
 * already says which fields it has (`contracts/operations/mcp-servers.ts`). The OAuth client this Server Device
 * registered is the Server's own and is read where a sign-in needs it (#2622).
 */
function serverOf({
  args,
  env,
  kind,
  url,
  command,
  oauthClient: _oauthClient,
  ...identity
}: ServerColumns): McpServer {
  if (kind === 'https') {
    if (url === null)
      throw new Error(`MCP server ${identity.name} has no HTTPS endpoint`);

    return { ...identity, kind, url };
  }

  if (command === null)
    throw new Error(`MCP server ${identity.name} has no local command`);

  return {
    ...identity,
    kind,
    command,
    args: Names.parse(args),
    env: Names.parse(env),
  };
}

export function readMcpServers(database: Database): McpServer[] {
  return database
    .select()
    .from(mcpServer)
    .orderBy(asc(mcpServer.createdAt), asc(mcpServer.name))
    .all()
    .map(serverOf);
}

export function findMcpServer(
  database: Database,
  id: string,
): McpServer | undefined {
  const row = database
    .select()
    .from(mcpServer)
    .where(eq(mcpServer.id, id))
    .get();

  return row && serverOf(row);
}

export function requireMcpServer(database: Database, id: string): McpServer {
  const found = findMcpServer(database, id);

  if (found) return found;
  throw new Error(`No MCP server with id ${id}`);
}

// What one server's rows are read with: the Secrets answer whether its sign-in still holds a token.
export type McpReads = {
  database: Database;
  secrets: McpSecrets;
  failure: (serverId: string) => string | null;
  unsupportedAgents: () => string[];
};

// What Settings reads beside one server, whether it is a configured one or a well-known one not connected yet.
export async function readMcpServerState(
  { database, secrets, failure, unsupportedAgents }: McpReads,
  serverId: string,
): Promise<Pick<McpServerRow, 'signIn' | 'failure' | 'unsupportedAgents'>> {
  const signIn = readMcpSignIn(database, serverId);

  return {
    signIn: signIn && (await signInRow(secrets, signIn)),
    failure: failure(serverId),
    unsupportedAgents: unsupportedAgents(),
  };
}

/*
 * What a Session's broker may reach: a server and the sign-in it is reached with, which is null only for a server that
 * never had one and is called without a credential. It stays a union by kind, so whoever opens one is handed the
 * fields that kind has and no others.
 */
type SignedIn = { signInId: string | null };

export type UsableHttpsMcpServer = HttpsMcpServer & SignedIn;

export type UsableCommandMcpServer = CommandMcpServer & SignedIn;

export type UsableMcpServer = UsableHttpsMcpServer | UsableCommandMcpServer;

/*
 * Every server this Server's Sessions may use, in any Project (ADR-0065): all of them but the ones the person
 * disconnected. It is read again for every brokered call, so a Disconnect or a removal blocks the next one at once.
 */
export function readUsableMcpServers(database: Database): UsableMcpServer[] {
  return database
    .select({ server: mcpServer, signInId: mcpSignIn.id })
    .from(mcpServer)
    .leftJoin(mcpSignIn, eq(mcpSignIn.serverId, mcpServer.id))
    .where(isNull(mcpSignIn.disconnectedAt))
    .orderBy(asc(mcpServer.name))
    .all()
    .map(({ server, signInId }) => ({ ...serverOf(server), signInId }));
}
