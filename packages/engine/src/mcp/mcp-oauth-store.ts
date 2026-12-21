import type { Database } from '@repo/db';
import { mcpServer, mcpSignIn } from '@repo/db/schema';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { StorageTransaction, WriterJob } from '../storage';

/*
 * The public OAuth client this Server Device registered for one server, with where its authorization server answers, so
 * a refresh needs no discovery of its own. It holds no secret (#2622), which is why it is a column and not a Secret.
 */
export const McpOAuthClient = z.strictObject({
  clientId: z.string().min(1),
  issuer: z.string().min(1),
  tokenEndpoint: z.url(),
});

export type McpOAuthClient = z.infer<typeof McpOAuthClient>;

export function readMcpOAuthClient(
  database: Database,
  serverId: string,
): McpOAuthClient | null {
  const row = database
    .select({ oauthClient: mcpServer.oauthClient })
    .from(mcpServer)
    .where(eq(mcpServer.id, serverId))
    .get();

  return McpOAuthClient.safeParse(row?.oauthClient).data ?? null;
}

// The server one sign-in belongs to, so a refresh knows which client and which authorization server to spend it with.
export function readSignInOAuthClient(
  database: Database,
  signInId: string,
): McpOAuthClient | null {
  const row = database
    .select({ oauthClient: mcpServer.oauthClient })
    .from(mcpSignIn)
    .innerJoin(mcpServer, eq(mcpServer.id, mcpSignIn.serverId))
    .where(eq(mcpSignIn.id, signInId))
    .get();

  return McpOAuthClient.safeParse(row?.oauthClient).data ?? null;
}

export class KeepMcpOAuthClientJob implements WriterJob {
  public constructor(
    private readonly serverId: string,
    private readonly client: McpOAuthClient,
  ) {}
  public describe(): string {
    return 'keep an MCP server’s OAuth client';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .update(mcpServer)
      .set({ oauthClient: this.client })
      .where(eq(mcpServer.id, this.serverId))
      .run();
  }
}

export type OAuthSignInWrite = {
  id: string;
  serverId: string;
  label: string;
  identity: string | null;
};

/*
 * A sign-in a browser authorization produced. Connecting again as the same verified identity writes the identity onto
 * the sign-in that already exists rather than adding a second one, which is how a reconnect keeps its Projects
 * (ADR-0065).
 */
export class KeepMcpOAuthSignInJob implements WriterJob {
  public constructor(
    private readonly signIn: OAuthSignInWrite,
    private readonly existing: boolean,
  ) {}
  public describe(): string {
    return 'keep an MCP sign-in from a browser sign-in';
  }
  public commit(transaction: StorageTransaction): void {
    if (this.existing) {
      transaction
        .update(mcpSignIn)
        .set({ kind: 'oauth', identity: this.signIn.identity })
        .where(
          and(
            eq(mcpSignIn.id, this.signIn.id),
            eq(mcpSignIn.serverId, this.signIn.serverId),
          ),
        )
        .run();

      return;
    }

    transaction
      .insert(mcpSignIn)
      .values({ ...this.signIn, kind: 'oauth' })
      .run();
  }
}
