import type {
  CommandMcpServer,
  HttpsMcpServer,
  McpProjectServer,
  McpServer,
  McpServerProject,
  McpServerRow,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import {
  mcpServer,
  mcpSignIn,
  project,
  projectMcpServer,
} from '@repo/db/schema';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { McpSecrets } from './mcp-secrets';
import { connectedSignIns, readMcpSignIns } from './mcp-sign-ins';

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

// Every Project that enabled a server, so a change can name the Projects it affects.
export function readMcpServerProjects(
  database: Database,
  serverId: string,
): McpServerProject[] {
  return database
    .select({
      projectId: projectMcpServer.projectId,
      projectName: project.name,
      signInId: projectMcpServer.signInId,
      signInLabel: mcpSignIn.label,
    })
    .from(projectMcpServer)
    .innerJoin(project, eq(project.id, projectMcpServer.projectId))
    .leftJoin(mcpSignIn, eq(mcpSignIn.id, projectMcpServer.signInId))
    .where(eq(projectMcpServer.serverId, serverId))
    .orderBy(asc(project.name))
    .all();
}

type Failures = (serverId: string) => string | null;

// What one server's rows are read with: the Secrets answer whether each sign-in still holds a token (#2621).
export type McpReads = {
  database: Database;
  secrets: McpSecrets;
  failure: Failures;
};

/*
 * What every read of a server answers beside the server itself: the sign-ins it has, each saying whether Argo still
 * holds a token for it, and the last failure Argo could confirm. Both reads below answer it, so it is said once.
 */
const signInsAndFailure = async (
  { database, secrets, failure }: McpReads,
  server: McpServer,
): Promise<Pick<McpServerRow, 'signIns' | 'failure'>> => ({
  signIns: await connectedSignIns(secrets, readMcpSignIns(database, server.id)),
  failure: failure(server.id),
});

export const withProjects = async (
  reads: McpReads,
  server: McpServer,
): Promise<McpServerRow> => ({
  ...server,
  ...(await signInsAndFailure(reads, server)),
  projects: readMcpServerProjects(reads.database, server.id),
});

// One Project's view: every configured server, and whether this Project enabled it.
export function readProjectMcpServers(
  reads: McpReads,
  projectId: string,
): Promise<McpProjectServer[]> {
  const { database } = reads;

  const enabled = new Map(
    database
      .select({
        serverId: projectMcpServer.serverId,
        signInId: projectMcpServer.signInId,
        signInLabel: mcpSignIn.label,
      })
      .from(projectMcpServer)
      .leftJoin(mcpSignIn, eq(mcpSignIn.id, projectMcpServer.signInId))
      .where(eq(projectMcpServer.projectId, projectId))
      .all()
      .map(({ serverId, ...selection }) => [serverId, selection] as const),
  );

  return Promise.all(
    readMcpServers(database).map(async (server) => {
      const selection = enabled.get(server.id);

      return {
        ...server,
        ...(await signInsAndFailure(reads, server)),
        enabled: selection !== undefined,
        signInId: selection?.signInId ?? null,
        signInLabel: selection?.signInLabel ?? null,
      };
    }),
  );
}

// Whether one Project has enabled any managed server at all, which decides whether its Sessions get a broker.
export function hasEnabledMcpServer(
  database: Database,
  projectId: string,
): boolean {
  return (
    database
      .select({ serverId: projectMcpServer.serverId })
      .from(projectMcpServer)
      .where(eq(projectMcpServer.projectId, projectId))
      .get() !== undefined
  );
}

/*
 * What a Session's broker may reach: the servers its Project has enabled, with the sign-in that Project selected.
 * It stays a union by kind, so whoever opens one is handed the fields that kind has and no others.
 */
type Selected = { signInId: string | null };

export type EnabledHttpsMcpServer = HttpsMcpServer & Selected;

export type EnabledCommandMcpServer = CommandMcpServer & Selected;

export type EnabledMcpServer = EnabledHttpsMcpServer | EnabledCommandMcpServer;

export function readEnabledMcpServers(
  database: Database,
  projectId: string,
): EnabledMcpServer[] {
  return database
    .select({ server: mcpServer, signInId: projectMcpServer.signInId })
    .from(projectMcpServer)
    .innerJoin(mcpServer, eq(mcpServer.id, projectMcpServer.serverId))
    .where(eq(projectMcpServer.projectId, projectId))
    .orderBy(asc(mcpServer.name))
    .all()
    .map(({ server, signInId }) => ({ ...serverOf(server), signInId }));
}

/*
 * The one access check every brokered call makes: the server still exists and the calling Session's Project still
 * has it enabled. It is read per call, so disabling or removing it blocks the next call at once (ADR-0065).
 */
export function readGrantedMcpServer(
  database: Database,
  projectId: string,
  serverId: string,
): EnabledMcpServer | undefined {
  const row = database
    .select({ server: mcpServer, signInId: projectMcpServer.signInId })
    .from(mcpServer)
    .innerJoin(
      projectMcpServer,
      and(
        eq(projectMcpServer.serverId, mcpServer.id),
        eq(projectMcpServer.projectId, projectId),
      ),
    )
    .where(eq(mcpServer.id, serverId))
    .get();

  return row && { ...serverOf(row.server), signInId: row.signInId };
}
