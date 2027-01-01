import type { McpRevocation } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import {
  keptSecretOf,
  tokenFromSecret,
  tokenLender,
  type KeptSecrets,
  type KeptToken,
  type Refreshed,
} from '../plugins';
import type { McpNetwork } from './mcp-client';
import { refreshAccess, revokeToken } from './mcp-oauth';
import { readSignInOAuthClient, type McpOAuthClient } from './mcp-oauth-store';
import type { McpSecrets } from './mcp-secrets';

/*
 * One sign-in's token as it is held now. It stops being `current` the moment the token is replaced or forgotten, and
 * everything still under way for it, a refresh above all, then ends without effect.
 */
type Holding = { current: boolean; lend: () => Promise<string | null> };

export type McpTokensDeps = {
  database: () => Database;
  secrets: McpSecrets;
  network: McpNetwork;
};

/*
 * The tokens Argo keeps for its own MCP sign-ins, and the refresh it owns (ADR-0065). It keeps to the kit's one token
 * shape, so a pasted token stays the bare string it always was and only a token with a lifetime is JSON.
 *
 * A routine refresh preserves the sign-in, with a new pair kept before the access token is lent, because a rotated
 * refresh token works once. A refused refresh forgets the token instead, which leaves the sign-in visible and
 * disconnected. Those are the kit's own invariants, so this lends through the kit's lender rather than keeping a second
 * copy of them (#2622).
 *
 * What the kit leaves open is a refresh still in flight when the person disconnects or connects another account: its
 * answer would put a usable token back. Here it is not kept and not lent, and the new pair, which the vendor did issue,
 * is revoked with the rest.
 */
export class McpTokens {
  private readonly holdings = new Map<string, Holding>();
  // The last write of each sign-in's Secret, which the next one waits for, so a delete always lands after a set.
  private readonly writes = new Map<string, Promise<unknown>>();
  public constructor(private readonly deps: McpTokensDeps) {}
  // Keeps a new token for the sign-in, answering the one it held so a change that fails can give it back.
  public replace(
    signInId: string,
    token: KeptToken,
  ): Promise<KeptToken | null> {
    this.supersede(signInId);

    return this.inTurn(signInId, async () => {
      const former = await this.held(signInId);
      await this.deps.secrets.keep(signInId, keptSecretOf(token));

      return former;
    });
  }
  // Takes the token off this computer, answering what it was so the vendor can be asked to revoke it.
  public forget(signInId: string): Promise<KeptToken | null> {
    this.supersede(signInId);

    return this.inTurn(signInId, async () => {
      const token = await this.held(signInId);
      await this.deps.secrets.forget([signInId]);

      return token;
    });
  }
  private async held(signInId: string): Promise<KeptToken | null> {
    const secret = await this.deps.secrets.read(signInId);

    return secret === null ? null : tokenFromSecret(secret);
  }
  // The access token to present now, refreshed first when the kept one has run out.
  public async lend(signInId: string): Promise<string | null> {
    const holding = this.holdings.get(signInId) ?? this.hold(signInId);
    const token = await holding.lend();

    return holding.current ? token : null;
  }
  // Tells the vendor one token is no longer wanted, and answers only what the vendor confirmed.
  public revoke(
    client: McpOAuthClient | null,
    token: KeptToken | null,
  ): Promise<McpRevocation> {
    return client && token
      ? revokeToken(this.fetch(), client, token)
      : Promise.resolve('unsupported');
  }
  private fetch(): typeof globalThis.fetch {
    return this.deps.network.fetch ?? globalThis.fetch;
  }
  // The lender reads, refreshes and writes for this holding alone, never for one that took its place meanwhile.
  private hold(signInId: string): Holding {
    const holding: Holding = { current: true, lend: () => lender(signInId) };

    const lender = tokenLender(this.secretsFor(signInId, holding), (spent) =>
      this.refreshed(signInId, holding, spent),
    );

    this.holdings.set(signInId, holding);

    return holding;
  }
  private supersede(signInId: string): void {
    const holding = this.holdings.get(signInId);

    if (holding) holding.current = false;
    this.holdings.delete(signInId);
  }
  /*
   * Argo refreshes against the authorization server the Connect registered with, under the public client this Server
   * Device registered itself. A sign-in with no client behind it, a pasted token among them, is not Argo's to refresh:
   * its token is lent on until the vendor refuses it.
   */
  private async refreshed(
    signInId: string,
    holding: Holding,
    spent: string,
  ): Promise<Refreshed> {
    const client = holding.current
      ? readSignInOAuthClient(this.deps.database(), signInId)
      : null;

    if (!client) return null;

    const fresh = await refreshAccess(this.fetch(), client, spent);

    if (holding.current) return fresh;

    if (fresh && fresh !== 'refused') await this.revoke(client, fresh);

    return null;
  }
  /*
   * How the kit's lender reads and writes this sign-in's Secret. A write waits its turn and is then made only while
   * this is still the token held, so a refresh that finished before a Disconnect is deleted by it, and one that
   * finishes after it writes nothing. A read waits for the writes before it, so a token being replaced or deleted is
   * never refreshed as though it were the one kept now.
   */
  private secretsFor(signInId: string, holding: Holding): KeptSecrets {
    const whileCurrent = (write: () => Promise<void>): Promise<void> =>
      this.inTurn(signInId, async () => {
        if (holding.current) await write();
      });

    const { secrets } = this.deps;

    return {
      get: async () => {
        await this.writes.get(signInId);

        return secrets.read(signInId);
      },
      set: (_id, secret) => whileCurrent(() => secrets.keep(signInId, secret)),
      delete: () => whileCurrent(() => secrets.forget([signInId])),
    };
  }
  private inTurn<T>(signInId: string, write: () => Promise<T>): Promise<T> {
    const before = this.writes.get(signInId) ?? Promise.resolve();
    const next = before.then(write, write);

    const settled = next.then(
      () => {},
      () => {},
    );

    this.writes.set(signInId, settled);
    void settled.then(() => {
      if (this.writes.get(signInId) === settled) this.writes.delete(signInId);
    });

    return next;
  }
}
