import { randomUUID } from 'node:crypto';
import {
  wellKnownMcpServers,
  type HttpsMcpServer,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import type { KeptToken } from '../plugins';
import type { WriterActorRef } from '../storage';
import type { ManagedMcpServers } from './managed-mcp';
import { readAccount, type McpAccount } from './mcp-account';
import {
  authorizeUrl,
  discoverSignIn,
  exchangeCode,
  registerClient,
  type McpSignInServer,
} from './mcp-oauth';
import { McpOAuthExchange, redirectUri } from './mcp-oauth-exchange';
import { readMcpOAuthClient, type McpOAuthClient } from './mcp-oauth-store';
import type { McpServerWrite } from './mcp-server-columns';
import { writeMcpJob } from './mcp-server-jobs';
import {
  KeepMcpSignInJob,
  readMcpSignIn,
  type McpSignIn,
} from './mcp-sign-ins';
import { findMcpServer, requireMcpServer } from './mcp-store';

export type McpConnectDeps = {
  database: () => Database;
  databaseWriter: WriterActorRef;
  mcpServers: ManagedMcpServers;
};

// The server being connected, and, for a well-known one this Server has not got yet, the row its Connect adds.
type Connecting = { server: HttpsMcpServer; added?: McpServerWrite };

/*
 * One browser sign-in to a managed MCP server, which Argo owns from end to end (ADR-0065): it discovers how the server
 * signs people in, registers its own public client on this Server Device, opens the owner's browser, takes the code
 * back on the loopback callback, asks the vendor whose account it is and keeps the tokens in the OS secret store.
 *
 * Nothing this Server has is changed until all of that has succeeded, so a Connect that was declined, timed out or
 * given up leaves the account it had connected, and leaves no server behind when it had none.
 */
export function connectMcpServer(
  deps: McpConnectDeps,
  serverId: string,
  connection?: AbortSignal,
): Promise<void> {
  const connecting = connectingTo(deps.database(), serverId);

  /*
   * Only one sign-in may wait in the browser at a time: they all come back to the one loopback callback, so a second
   * Connect would collide with the first rather than open a browser of its own (#2622).
   */
  return deps.mcpServers.whileSigningIn(serverId, async (given) => {
    const cancelled = connection ? AbortSignal.any([given, connection]) : given;
    const fetch = deps.mcpServers.fetch();
    const { server } = connecting;
    const signIn = await discoverSignIn(fetch, server.url);
    const client = await clientFor(deps, server.id, signIn);
    const token = await authorized(deps, { signIn, client, cancelled });

    const account = await readAccount({
      server,
      metadata: signIn.metadata,
      access: token.access,
      network: deps.mcpServers.reachedThrough(),
    });

    await keepSignIn(deps, connecting, { client, token, account });
  });
}

/*
 * A configured server is connected as it is. A well-known one that is not configured is described by the curated list,
 * under its own id, and added only once its sign-in is good: a server with no sign-in is one called without any.
 */
function connectingTo(database: Database, serverId: string): Connecting {
  const wellKnown = wellKnownMcpServers.find(({ id }) => id === serverId);

  if (wellKnown && !findMcpServer(database, serverId)) {
    const added = {
      kind: 'https',
      name: wellKnown.serverName,
      url: wellKnown.url,
    } as const;

    return { server: { ...added, id: serverId, createdAt: 0 }, added };
  }

  const server = requireMcpServer(database, serverId);

  if (server.kind === 'https') return { server };

  throw new Error(
    `MCP server ${server.name} has no HTTPS endpoint to sign in to.`,
  );
}

type Authorizing = {
  signIn: McpSignInServer;
  client: McpOAuthClient;
  // The person, or the Connection waiting on the Connect, gave it up, which lets the callback go at once.
  cancelled: AbortSignal;
};

/*
 * The browser half: the loopback callback is bound before the browser opens, so the redirect can never arrive before
 * Argo is listening, and the port is let go however the sign-in ends.
 */
async function authorized(
  { mcpServers }: McpConnectDeps,
  { signIn: { metadata, resource }, client, cancelled }: Authorizing,
): Promise<KeptToken> {
  const { openBrowser: open, consentLimitMs: limitMs } =
    mcpServers.reachedThrough();

  const exchange = new McpOAuthExchange({
    open,
    limitMs,
    cancelled,
    issuer: {
      name: metadata.issuer,
      always: metadata.authorization_response_iss_parameter_supported,
    },
  });

  try {
    const started = await exchange.start();
    const { clientId } = client;

    const finished = await exchange.finish(
      authorizeUrl(metadata, { ...started, clientId, resource }),
    );

    return await exchangeCode(mcpServers.fetch(), metadata, {
      ...finished,
      clientId,
      resource,
      redirectUri: started.redirectUri,
    });
  } finally {
    await exchange.close();
  }
}

/*
 * The client this Server Device registered for this server, or a new one registered now. One registered against
 * another authorization server than the one answering today is registered again: it would not be accepted there. It is
 * kept with the sign-in it makes, so a Connect given up half way leaves the sign-in there is with its own client.
 */
async function clientFor(
  { database, mcpServers }: McpConnectDeps,
  serverId: string,
  { metadata, resource }: McpSignInServer,
): Promise<McpOAuthClient> {
  const kept = readMcpOAuthClient(database(), serverId);

  const registered =
    kept?.issuer === metadata.issuer &&
    kept.tokenEndpoint === metadata.token_endpoint;

  return {
    clientId: registered
      ? kept.clientId
      : await registerClient(mcpServers.fetch(), metadata, redirectUri),
    issuer: metadata.issuer,
    tokenEndpoint: metadata.token_endpoint,
    revocationEndpoint: metadata.revocation_endpoint,
    resource,
  };
}

type Authorization = {
  client: McpOAuthClient;
  token: KeptToken;
  account: McpAccount;
};

/*
 * What the authorization became. The token is kept before the sign-in that names it, so no Session ever finds a
 * sign-in with nothing to present, and is taken back if that write fails.
 */
async function keepSignIn(
  { database, databaseWriter, mcpServers }: McpConnectDeps,
  { server, added }: Connecting,
  { client, token, account }: Authorization,
): Promise<void> {
  const before = readMcpSignIn(database(), server.id);
  const replaced = mcpServers.signInHeld(server.id);
  const id = isSameAccount(before, account) ? before.id : randomUUID();

  await mcpServers.keepSignInToken(id, token);

  try {
    await writeMcpJob(
      databaseWriter,
      new KeepMcpSignInJob({
        signIn: {
          id,
          serverId: server.id,
          kind: 'oauth',
          label: null,
          identity: account.identity,
          accountName: account.name,
        },
        oauthClient: client,
        server: added,
      }),
    );
  } catch (cause) {
    await mcpServers.endSignIn({ id, client });
    throw cause;
  }

  // The server's connections are dropped, so the next call opens one under the token this sign-in holds now.
  mcpServers.forget(server.id);

  if (replaced && replaced.id !== id) await mcpServers.endSignIn(replaced);
}

/*
 * ADR-0065's identity rule, decided here alone. The same verified account is the same sign-in, so a Session opened
 * under it carries on. Any other, one the vendor would not name among them, is a new sign-in: Argo cannot tell that
 * account from another, and a running Session must never start acting as somebody else, so its calls stop until it is
 * resumed.
 */
const isSameAccount = (
  before: McpSignIn | null,
  { identity }: McpAccount,
): before is McpSignIn =>
  before?.kind === 'oauth' && identity !== null && before.identity === identity;
