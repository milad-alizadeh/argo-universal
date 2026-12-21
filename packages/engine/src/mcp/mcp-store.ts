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
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';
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

// A server as it is written: everything but the id and when it was added, which Argo gives it.
export type McpServerWrite =
  | Omit<HttpsMcpServer, 'id' | 'createdAt'>
  | Omit<CommandMcpServer, 'id' | 'createdAt'>;

export class AddMcpServerJob implements WriterJob {
  public constructor(
    private readonly id: string,
    private readonly definition: McpServerWrite,
  ) {}
  public describe(): string {
    return 'add an MCP server';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .insert(mcpServer)
      .values({ id: this.id, ...columnsOf(this.definition) })
      .run();
  }
}

// The columns both kinds share one table in: the ones this kind does not have are written as nothing.
const columnsOf = (
  definition: McpServerWrite,
): Pick<
  ServerColumns,
  'name' | 'kind' | 'url' | 'command' | 'args' | 'env'
> =>
  definition.kind === 'https'
    ? {
        name: definition.name,
        kind: definition.kind,
        url: definition.url,
        command: null,
        args: [],
        env: [],
      }
    : {
        name: definition.name,
        kind: definition.kind,
        url: null,
        command: definition.command,
        args: definition.args,
        env: definition.env,
      };

/*
 * A changed endpoint or command inherits neither Project grant nor Secret (ADR-0065): the grant rows and the
 * sign-ins go with the change, in one transaction, so no Session can call the new destination under the old grant
 * or with the old identity. The Secrets themselves are deleted from the OS secret store beside this write.
 */
export class ChangeMcpServerJob implements WriterJob {
  public constructor(
    private readonly id: string,
    private readonly definition: McpServerWrite,
    private readonly dropsGrants: boolean,
  ) {}
  public describe(): string {
    return 'change an MCP server';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .update(mcpServer)
      .set(columnsOf(this.definition))
      .where(eq(mcpServer.id, this.id))
      .run();

    if (!this.dropsGrants) return;

    transaction
      .delete(projectMcpServer)
      .where(eq(projectMcpServer.serverId, this.id))
      .run();

    transaction.delete(mcpSignIn).where(eq(mcpSignIn.serverId, this.id)).run();
  }
}

export class RemoveMcpServerJob implements WriterJob {
  public constructor(private readonly id: string) {}
  public describe(): string {
    return 'remove an MCP server';
  }
  public commit(transaction: StorageTransaction): void {
    transaction.delete(mcpServer).where(eq(mcpServer.id, this.id)).run();
  }
}

export type ProjectServerKey = { projectId: string; serverId: string };

export class EnableMcpServerJob implements WriterJob {
  public constructor(
    private readonly key: ProjectServerKey,
    private readonly signInId: string | null,
  ) {}
  public describe(): string {
    return 'enable an MCP server for a Project';
  }
  public commit(transaction: StorageTransaction): void {
    const row = { ...this.key, signInId: this.signInId };
    transaction
      .insert(projectMcpServer)
      .values(row)
      .onConflictDoUpdate({
        target: [projectMcpServer.projectId, projectMcpServer.serverId],
        set: { signInId: this.signInId },
      })
      .run();
  }
}

/*
 * One Project's change of identity for a server it has already enabled (#2618): it updates that Project's row and
 * writes none, so selecting a sign-in can never be how a Project comes to have the server at all. Enabling is its
 * own explicit action, and `mcp.selectSignIn` refuses a Project that has not taken it.
 */
export class SelectMcpSignInJob implements WriterJob {
  public constructor(
    private readonly key: ProjectServerKey,
    private readonly signInId: string,
  ) {}
  public describe(): string {
    return "change a Project's MCP sign-in";
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .update(projectMcpServer)
      .set({ signInId: this.signInId })
      .where(
        and(
          eq(projectMcpServer.projectId, this.key.projectId),
          eq(projectMcpServer.serverId, this.key.serverId),
        ),
      )
      .run();
  }
}

export class DisableMcpServerJob implements WriterJob {
  public constructor(private readonly key: ProjectServerKey) {}
  public describe(): string {
    return 'disable an MCP server for a Project';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .delete(projectMcpServer)
      .where(
        and(
          eq(projectMcpServer.projectId, this.key.projectId),
          eq(projectMcpServer.serverId, this.key.serverId),
        ),
      )
      .run();
  }
}

export const writeMcpJob = (
  writer: WriterActorRef,
  job: WriterJob,
): Promise<void> => writeDatabaseJobAndWaitForCommit(writer, job);
