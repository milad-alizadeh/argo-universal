import { randomUUID } from 'node:crypto';
import type { McpServer, McpSignIn } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import type { KeptToken } from '../plugins';
import type { WriterActorRef } from '../storage';
import type { ManagedMcpServers } from './managed-mcp';
import {
  authorizeUrl,
  discoverAuthorizationServer,
  exchangeCode,
  registerClient,
  verifiedIdentity,
  type AuthorizationMetadata,
} from './mcp-oauth';
import { McpOAuthExchange, redirectUri } from './mcp-oauth-exchange';
import {
  KeepMcpOAuthClientJob,
  KeepMcpOAuthSignInJob,
  readMcpOAuthClient,
  type McpOAuthClient,
} from './mcp-oauth-store';
import { writeMcpJob } from './mcp-server-jobs';
import { readMcpSignIns, requireMcpSignIn } from './mcp-sign-ins';
import { requireMcpServer } from './mcp-store';

export type McpConnectDeps = {
  database: () => Database;
  databaseWriter: WriterActorRef;
  mcpServers: ManagedMcpServers;
};

export type McpConnectRequest = {
  serverId: string;
  label: string;
  signInId?: string;
};

/*
 * One browser sign-in to a managed MCP server, which Argo owns from end to end (ADR-0065): it discovers how the server
 * signs people in, registers its own public client on this Server Device, opens the owner's browser, takes the code
 * back on the loopback callback and keeps the tokens in the OS secret store. The sign-in it answers with grants no
 * Project anything; a Project selects it afterwards.
 */
export async function connectMcpServer(
  deps: McpConnectDeps,
  request: McpConnectRequest,
  cancelled?: AbortSignal,
): Promise<string> {
  const { mcpServers } = deps;
  const fetch = mcpServers.fetch();
  const server = requireMcpServer(deps.database(), request.serverId);
  const metadata = await discoverAuthorizationServer(fetch, endpointOf(server));
  const client = await clientFor(deps, server.id, metadata);

  /*
   * Only one sign-in may wait in the browser at a time: they all come back to the one loopback callback, so a second
   * Connect would collide with the first rather than open a browser of its own (#2622).
   */
  const { openBrowser, consentLimitMs } = mcpServers.browsing();

  const token = await mcpServers.whileSigningIn(() =>
    authorized({
      fetch,
      metadata,
      client,
      open: openBrowser,
      limitMs: consentLimitMs,
      cancelled,
    }),
  );

  return keepSignIn(deps, request, {
    token,
    identity: await verifiedIdentity(fetch, metadata, token.access),
  });
}

type Authorizing = {
  fetch: typeof globalThis.fetch;
  metadata: AuthorizationMetadata;
  client: McpOAuthClient;
  // How the owner's browser is opened; the real opener when a test does not play it (#2622).
  open?: (url: string) => Promise<void>;
  limitMs?: number;
  // The Connection waiting on the Connect, so a Connect the person gave up lets the callback go at once.
  cancelled?: AbortSignal;
};

/*
 * The browser half: the loopback callback is bound before the browser opens, so the redirect can never arrive before
 * Argo is listening, and the port is let go however the sign-in ends.
 */
async function authorized({
  fetch,
  metadata,
  client,
  open,
  limitMs,
  cancelled,
}: Authorizing): Promise<KeptToken> {
  const exchange = new McpOAuthExchange({ open, limitMs, cancelled });

  try {
    const started = await exchange.start();

    const finished = await exchange.finish(
      authorizeUrl(metadata, { ...started, clientId: client.clientId }),
    );

    return await exchangeCode(fetch, metadata, {
      ...finished,
      clientId: client.clientId,
      redirectUri: started.redirectUri,
    });
  } finally {
    await exchange.close();
  }
}

type Authorization = { token: KeptToken; identity: string | null };

// What the authorization became: the sign-in it belongs to, holding the tokens Argo now keeps for it.
async function keepSignIn(
  deps: McpConnectDeps,
  request: McpConnectRequest,
  { token, identity }: Authorization,
): Promise<string> {
  const kept = signInFor(deps.database(), request, identity);

  await writeMcpJob(
    deps.databaseWriter,
    new KeepMcpOAuthSignInJob(
      {
        id: kept.id,
        serverId: request.serverId,
        label: kept.label,
        identity,
      },
      kept.existing,
    ),
  );

  await deps.mcpServers.keepSignInToken(kept.id, token);
  // The server's connections are dropped, so the next call opens one under the token this sign-in holds now.
  deps.mcpServers.forget(request.serverId);

  return kept.id;
}

/*
 * Only an HTTPS server has an authorization server beside it to sign in to; a local command has no endpoint and
 * nothing to connect in the browser.
 */
const endpointOf = (server: McpServer): string => {
  if (server.kind === 'https') return server.url;

  throw new Error(
    `MCP server ${server.name} has no HTTPS endpoint to sign in to.`,
  );
};

/*
 * The client this Server Device registered for this server, or a new one registered now. One registered against
 * another authorization server than the one answering today is registered again: it would not be accepted there.
 */
async function clientFor(
  { database, databaseWriter, mcpServers }: McpConnectDeps,
  serverId: string,
  metadata: AuthorizationMetadata,
): Promise<McpOAuthClient> {
  const kept = readMcpOAuthClient(database(), serverId);

  if (
    kept &&
    kept.issuer === metadata.issuer &&
    kept.tokenEndpoint === metadata.token_endpoint
  )
    return kept;

  const clientId = await registerClient(
    mcpServers.fetch(),
    metadata,
    redirectUri,
  );

  const client = {
    clientId,
    issuer: metadata.issuer,
    tokenEndpoint: metadata.token_endpoint,
  };

  await writeMcpJob(
    databaseWriter,
    new KeepMcpOAuthClientJob(serverId, client),
  );

  return client;
}

type KeptSignIn = { id: string; label: string; existing: boolean };

/*
 * Which sign-in this authorization is: ADR-0065's identity rule, decided here alone.
 *
 * A verified identity that matches a sign-in the server already has restores that sign-in, keeping its label and every
 * Project selection of it. A verified identity that contradicts the sign-in the person asked to connect again is
 * refused rather than taken over.
 *
 * When the authorization server confirms no stable identity, as Sentry's does not, a fresh authorization becomes a new
 * sign-in — whether or not the person named one to connect again (#2622). Argo has verified nothing, so it cannot tell
 * this browser's account from the named sign-in's: rebinding that sign-in's token in place would silently hand every
 * Project on it whichever account the browser happened to be signed in to, under the label they chose.
 */
function signInFor(
  database: Database,
  { serverId, label, signInId }: McpConnectRequest,
  identity: string | null,
): KeptSignIn {
  const same = identityHeldBy(database, serverId, identity);

  if (signInId !== undefined) {
    // The sign-in they named is this server's, whether or not it is the one this authorization becomes.
    const asked = requireMcpSignIn(database, serverId, signInId);

    if (identity !== null) return requireOwnAccount(asked, { identity, same });
  }

  return same
    ? { id: same.id, label: same.label, existing: true }
    : { id: randomUUID(), label, existing: false };
}

// The sign-in this server already records the verified identity against, if one does.
const identityHeldBy = (
  database: Database,
  serverId: string,
  identity: string | null,
): McpSignIn | undefined =>
  identity === null
    ? undefined
    : readMcpSignIns(database, serverId).find(
        (signIn) => signIn.identity === identity,
      );

type Verified = { identity: string | null; same: McpSignIn | undefined };

/*
 * The sign-in the person asked to connect again. Two verified facts refuse it: this account is not the one the sign-in
 * records, or this account is already a sign-in of its own. Either way Argo refuses rather than giving one identity two
 * sign-ins, or one sign-in two identities.
 */
const requireOwnAccount = (
  signIn: McpSignIn,
  { identity, same }: Verified,
): KeptSignIn => {
  const otherAccount =
    identity !== null &&
    signIn.identity !== null &&
    signIn.identity !== identity;

  if (otherAccount || (same !== undefined && same.id !== signIn.id))
    throw new Error(
      'That sign-in belongs to someone else at this server; connect this account as its own sign-in instead.',
    );

  return { id: signIn.id, label: signIn.label, existing: true };
};
