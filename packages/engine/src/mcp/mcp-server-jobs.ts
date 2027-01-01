/*
 * The writes to a managed MCP server itself (`mcp-sign-ins.ts` holds its sign-in's, `mcp-store.ts` every read). Each is
 * one transaction, because a change has to land whole: no Session may see a server pointed somewhere else while it
 * still has the sign-in it had there (ADR-0065).
 */
import { mcpServer, mcpSignIn } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';
import { columnsOf, type McpServerWrite } from './mcp-server-columns';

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

/*
 * A changed endpoint or command inherits no sign-in and no Secret (ADR-0065): the sign-in and the OAuth client it was
 * made with go with the change, in one transaction, so no Session can call the new destination as the old identity.
 * The Secrets themselves are deleted from the OS secret store beside this write.
 */
export class ChangeMcpServerJob implements WriterJob {
  public constructor(
    private readonly id: string,
    private readonly definition: McpServerWrite,
    private readonly dropsSignIn: boolean,
  ) {}
  public describe(): string {
    return 'change an MCP server';
  }
  public commit(transaction: StorageTransaction): void {
    const changed = eq(mcpServer.id, this.id);

    transaction
      .update(mcpServer)
      .set(columnsOf(this.definition))
      .where(changed)
      .run();

    if (!this.dropsSignIn) return;

    transaction
      .update(mcpServer)
      .set({ oauthClient: null })
      .where(changed)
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

export const writeMcpJob = (
  writer: WriterActorRef,
  job: WriterJob,
): Promise<void> => writeDatabaseJobAndWaitForCommit(writer, job);
