import type { Database } from '@repo/db';
import {
  dueRefresh,
  keptSecretOf,
  tokenFromSecret,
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
 * The tokens Argo keeps for its own MCP sign-ins, and the refresh it owns (ADR-0065). It keeps to the kit's one token
 * shape, so a pasted token stays the bare string it always was and only a token with a lifetime is JSON.
 *
 * A routine refresh preserves the sign-in: the same row, the same identity and the same Project selections, with a new
 * pair kept before the access token is lent, because a rotated refresh token works once. A refused refresh forgets the
 * token instead, which leaves the sign-in visible and disconnected so the person connects it again.
 */
export class McpTokens {
  private readonly inFlight = new Map<string, Promise<string | null>>();
  public constructor(
    private readonly secrets: McpSecrets,
    private readonly refresh: McpRefresh,
  ) {}
  public keep(signInId: string, token: KeptToken): Promise<void> {
    return this.secrets.keep(signInId, keptSecretOf(token));
  }
  /*
   * The access token to present now. Borrows that find the same sign-in due share one refresh: two refreshes racing
   * would spend a rotated refresh token twice and sign the person out.
   */
  public lend(signInId: string): Promise<string | null> {
    const running = this.inFlight.get(signInId);

    if (running) return running;

    const next = this.lendable(signInId).finally(() =>
      this.inFlight.delete(signInId),
    );

    this.inFlight.set(signInId, next);

    return next;
  }
  private async lendable(signInId: string): Promise<string | null> {
    const secret = await this.secrets.read(signInId);

    if (secret === null) return null;
    const kept = tokenFromSecret(secret);
    const spent = dueRefresh(kept);

    if (spent === null) return kept.access;

    return this.renewed(signInId, kept, spent);
  }
  private async renewed(
    signInId: string,
    kept: KeptToken,
    spent: string,
  ): Promise<string | null> {
    const fresh = await this.refresh(signInId, spent).catch(() => null);

    if (fresh === 'refused') {
      await this.secrets.forget([signInId]);

      return null;
    }

    if (!fresh) return kept.access;
    // A service that keeps its refresh token answers without one, so the one just spent is kept.
    await this.keep(signInId, { ...fresh, refresh: fresh.refresh ?? spent });

    return fresh.access;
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
