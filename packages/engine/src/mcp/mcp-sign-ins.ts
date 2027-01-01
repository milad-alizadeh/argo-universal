import type { McpServer, McpSignInRow } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import { mcpServer, mcpSignIn } from '@repo/db/schema';
import { and, desc, eq, ne } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../storage';
import type { McpOAuthClient } from './mcp-oauth-store';
import type { McpSecrets } from './mcp-secrets';
import { columnsOf, type McpServerWrite } from './mcp-server-columns';

export type McpSignIn = typeof mcpSignIn.$inferSelect;

// The sign-in a server has, connected or not. Keeping one replaces any other, so there is one at most (ADR-0065).
export function readMcpSignIn(
  database: Database,
  serverId: McpServer['id'],
): McpSignIn | null {
  return (
    database
      .select()
      .from(mcpSignIn)
      .where(eq(mcpSignIn.serverId, serverId))
      .orderBy(desc(mcpSignIn.createdAt))
      .get() ?? null
  );
}

/*
 * The sign-in as Settings reads it: `connected` only while Argo may use it and still holds a token for it, which a
 * refresh the vendor refused leaves it without. The moment it was disconnected is the Server's own to keep.
 */
export async function signInRow(
  secrets: McpSecrets,
  { disconnectedAt, ...signIn }: McpSignIn,
): Promise<McpSignInRow> {
  return {
    ...signIn,
    connected: disconnectedAt === null && (await secrets.kept(signIn.id)),
  };
}

export function requireMcpSignIn(
  database: Database,
  serverId: string,
  signInId: string,
): McpSignIn {
  const found = readMcpSignIn(database, serverId);

  if (found?.id === signInId) return found;
  throw new Error(`MCP server ${serverId} has no sign-in ${signInId}`);
}

export type McpSignInWrite = {
  signIn: Pick<
    McpSignIn,
    'id' | 'serverId' | 'kind' | 'label' | 'identity' | 'accountName'
  >;
  // The public client a browser sign-in was made with, which its refreshes and its revocation need.
  oauthClient?: McpOAuthClient;
  // A well-known server, which is added by the Connect that first signs in to it.
  server?: McpServerWrite;
};

/*
 * A finished sign-in, as one write: the server it connects, the client it was made with, the sign-in itself, and the
 * end of any other this server had. No Session may see a server with two accounts or with none of them (ADR-0065).
 * Keeping the sign-in under the id it already had is how the same account is connected again.
 */
export class KeepMcpSignInJob implements WriterJob {
  public constructor(private readonly write: McpSignInWrite) {}
  public describe(): string {
    return 'keep an MCP sign-in';
  }
  public commit(transaction: StorageTransaction): void {
    const { signIn, oauthClient, server } = this.write;

    if (server)
      transaction
        .insert(mcpServer)
        .values({ id: signIn.serverId, ...columnsOf(server) })
        .onConflictDoNothing({ target: mcpServer.id })
        .run();

    if (oauthClient)
      transaction
        .update(mcpServer)
        .set({ oauthClient })
        .where(eq(mcpServer.id, signIn.serverId))
        .run();

    transaction
      .delete(mcpSignIn)
      .where(
        and(
          eq(mcpSignIn.serverId, signIn.serverId),
          ne(mcpSignIn.id, signIn.id),
        ),
      )
      .run();

    transaction
      .insert(mcpSignIn)
      .values(signIn)
      .onConflictDoUpdate({
        target: mcpSignIn.id,
        set: { ...signIn, disconnectedAt: null },
      })
      .run();
  }
}

// The one write that ends a sign-in's use: every brokered call reads it, so it blocks the next one by itself.
export class DisconnectMcpSignInJob implements WriterJob {
  public constructor(
    private readonly signInId: string,
    private readonly at: number,
  ) {}
  public describe(): string {
    return 'disconnect an MCP sign-in';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .update(mcpSignIn)
      .set({ disconnectedAt: this.at })
      .where(eq(mcpSignIn.id, this.signInId))
      .run();
  }
}
