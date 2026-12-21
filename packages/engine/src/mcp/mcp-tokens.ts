import type { Database } from '@repo/db';
import {
  keptSecretOf,
  tokenLender,
  type KeptSecrets,
  type KeptToken,
  type Refreshed,
} from '../plugins';
import type { McpNetwork } from './mcp-client';
import { refreshAccess } from './mcp-oauth';
import { readSignInOAuthClient } from './mcp-oauth-store';
import type { McpSecrets } from './mcp-secrets';

/*
 * How one sign-in's refresh is made: the sign-in it is for and the refresh token to spend. A sign-in Argo cannot
 * refresh, a pasted token among them, answers nothing and its kept token is lent on until the vendor refuses it.
 */
export type McpRefresh = (
  signInId: string,
  refresh: string,
) => Promise<Refreshed>;

/*
 * How the kit's lender reads and writes a sign-in's Secret: one sign-in's token, under the sign-in's own id.
 */
const keptBy = (secrets: McpSecrets): KeptSecrets => ({
  get: (signInId) => secrets.read(signInId),
  set: (signInId, secret) => secrets.keep(signInId, secret),
  delete: (signInId) => secrets.forget([signInId]),
});

/*
 * The tokens Argo keeps for its own MCP sign-ins, and the refresh it owns (ADR-0065). It keeps to the kit's one token
 * shape, so a pasted token stays the bare string it always was and only a token with a lifetime is JSON.
 *
 * A routine refresh preserves the sign-in: the same row, the same identity and the same Project selections, with a new
 * pair kept before the access token is lent, because a rotated refresh token works once. A refused refresh forgets the
 * token instead, which leaves the sign-in visible and disconnected so the person connects it again.
 *
 * Those are the kit's own invariants, so this lends through the kit's lender rather than keeping a second copy of them
 * (#2622): one place decides when a refresh is due, which borrows share one in-flight refresh, and what a refused
 * refresh forgets. Only where the Secret lives and how the refresh is made differ, and that is all this supplies.
 */
export class McpTokens {
  private readonly lender: (signInId: string) => Promise<string | null>;
  public constructor(
    private readonly secrets: McpSecrets,
    refresh: McpRefresh,
  ) {
    this.lender = tokenLender(keptBy(secrets), (spent, signInId) =>
      refresh(signInId, spent),
    );
  }
  public keep(signInId: string, token: KeptToken): Promise<void> {
    return this.secrets.keep(signInId, keptSecretOf(token));
  }
  // The access token to present now, refreshed first when the kept one has run out.
  public lend(signInId: string): Promise<string | null> {
    return this.lender(signInId);
  }
}

type Refreshing = {
  database: () => Database;
  secrets: McpSecrets;
  network: McpNetwork;
};

/*
 * Argo refreshes against the authorization server the Connect registered with, under the public client this Server
 * Device registered itself. A sign-in with no client behind it, a pasted token among them, is not Argo's to refresh:
 * its token is lent on until the vendor refuses it.
 */
export const mcpTokens = ({
  database,
  secrets,
  network,
}: Refreshing): McpTokens =>
  new McpTokens(secrets, (signInId, refresh) => {
    const client = readSignInOAuthClient(database(), signInId);

    if (!client) return Promise.resolve(null);

    return refreshAccess(network.fetch ?? globalThis.fetch, client, refresh);
  });
