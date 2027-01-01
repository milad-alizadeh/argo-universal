import type { Database } from '@repo/db';
import { mcpServer, mcpSignIn } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

/*
 * The public OAuth client this Server Device registered for one server, with where its authorization server answers, so
 * a refresh and a revocation need no discovery of their own. It holds no secret (#2622), which is why it is a column
 * and not a Secret. `resource` is the server its tokens are for (RFC 8707), which every token request names.
 */
export const McpOAuthClient = z.strictObject({
  clientId: z.string().min(1),
  issuer: z.string().min(1),
  tokenEndpoint: z.url(),
  revocationEndpoint: z.url().optional(),
  resource: z.url(),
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

/*
 * The client one sign-in was made with, so a refresh or a revocation goes to the authorization server that issued its
 * tokens. A pasted token was made with none, whatever client its server had before.
 */
export function readSignInOAuthClient(
  database: Database,
  signInId: string,
): McpOAuthClient | null {
  const row = database
    .select({ oauthClient: mcpServer.oauthClient, kind: mcpSignIn.kind })
    .from(mcpSignIn)
    .innerJoin(mcpServer, eq(mcpServer.id, mcpSignIn.serverId))
    .where(eq(mcpSignIn.id, signInId))
    .get();

  return row?.kind === 'oauth'
    ? (McpOAuthClient.safeParse(row.oauthClient).data ?? null)
    : null;
}
