/*
 * Every write to the managed MCP tables (`mcp-store.ts` holds every read). Each is one transaction, because a
 * change to a server, a grant or a sign-in has to land whole: no Session may see a server pointed somewhere else
 * while a Project still holds the grant it had there (ADR-0065).
 */
import type {
  CommandMcpServer,
  HttpsMcpServer,
} from '@repo/contracts/operations';
import { mcpServer, mcpSignIn, projectMcpServer } from '@repo/db/schema';
import { and, eq } from 'drizzle-orm';
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';

type ServerColumns = typeof mcpServer.$inferSelect;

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
): Pick<ServerColumns, 'name' | 'kind' | 'url' | 'command' | 'args' | 'env'> =>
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
