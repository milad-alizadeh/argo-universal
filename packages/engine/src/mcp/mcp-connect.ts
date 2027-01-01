import { randomUUID } from 'node:crypto';
import {
  wellKnownMcpServers,
  type HttpsMcpServer,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import type { KeptToken } from '../plugins';
import type { WriterActorRef } from '../storage';
import type { ManagedMcpServers } from './managed-mcp';
import { abandonable } from './mcp-abandonable';
import {
  readAccount,
  type AccountReading,
  type McpAccount,
} from './mcp-account';
import type { McpNetwork } from './mcp-client';
import { keepMcpSignIn } from './mcp-keep-sign-in';
import {
  authorizeUrl,
  discoverSignIn,
  exchangeCode,
  registerClient,
  type McpSignInServer,
} from './mcp-oauth';
import {
  consentAbandoned,
  McpOAuthExchange,
  redirectUri,
} from './mcp-oauth-exchange';
import { readMcpOAuthClient, type McpOAuthClient } from './mcp-oauth-store';
import { reasonsOf } from './mcp-reason';
import type { McpServerWrite } from './mcp-server-columns';
import { readMcpSignIn, type McpSignIn } from './mcp-sign-ins';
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

    try {
      await connect(deps, connecting, cancelled);
    } catch (cause) {
      deps.mcpServers
        .reachedThrough()
        .log?.(
          `Connect to ${connecting.server.name} failed: ${reasonsOf(cause)}`,
        );

      // Whatever it was doing when it was given up, the person is told that and not how the request ended.
      if (cancelled.aborted) throw new Error(consentAbandoned, { cause });
      throw cause;
    }
  });
}

async function connect(
  deps: McpConnectDeps,
  connecting: Connecting,
  cancelled: AbortSignal,
): Promise<void> {
  const reached = deps.mcpServers.reachedThrough();
  const fetch = abandonable(deps.mcpServers.fetch(), cancelled);
  const network = { ...reached, fetch };
  const signIn = await discoverSignIn(fetch, connecting.server.url);

  const client = await clientFor(
    fetch,
    signIn,
    readMcpOAuthClient(deps.database(), connecting.server.id),
  );

  const token = await authorized(network, { signIn, client, cancelled });

  const account = await accountBehind(deps, cancelled, {
    client,
    token,
    reading: {
      server: connecting.server,
      metadata: signIn.metadata,
      access: token.access,
      network,
    },
  });

  await keepAuthorized(deps, connecting, { client, token, account });
}

// Whose account the new token is. One that will not say, or a Connect given up by now, hands the token back.
async function accountBehind(
  { mcpServers }: McpConnectDeps,
  cancelled: AbortSignal,
  {
    client,
    token,
    reading,
  }: Omit<Authorization, 'account'> & { reading: AccountReading },
): Promise<McpAccount> {
  try {
    const account = await readAccount(reading);
    // The last moment to give it up: from here the account changes.
    cancelled.throwIfAborted();

    return account;
  } catch (cause) {
    await mcpServers.handBack(client, token);
    throw cause;
  }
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

type ConnectNetwork = McpNetwork & { fetch: typeof globalThis.fetch };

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
  { fetch, openBrowser: open, consentLimitMs: limitMs, log }: ConnectNetwork,
  { signIn: { metadata, resource }, client, cancelled }: Authorizing,
): Promise<KeptToken> {
  const exchange = new McpOAuthExchange({
    open,
    limitMs,
    log,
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

    return await exchangeCode(fetch, metadata, {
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
  fetch: typeof globalThis.fetch,
  { metadata, resource }: McpSignInServer,
  kept: McpOAuthClient | null,
): Promise<McpOAuthClient> {
  const registered =
    kept?.issuer === metadata.issuer &&
    kept.tokenEndpoint === metadata.token_endpoint;

  return {
    clientId: registered
      ? kept.clientId
      : await registerClient(fetch, metadata, redirectUri),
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

// What the authorization became: the sign-in this account has here already, or a new one in place of any other.
function keepAuthorized(
  deps: McpConnectDeps,
  { server, added }: Connecting,
  { client, token, account }: Authorization,
): Promise<void> {
  const before = readMcpSignIn(deps.database(), server.id);

  return keepMcpSignIn(
    deps,
    {
      signIn: {
        id: isSameAccount(before, account) ? before.id : randomUUID(),
        serverId: server.id,
        kind: 'oauth',
        label: null,
        identity: account.identity,
        accountName: account.name,
      },
      madeFor: server.url,
      oauthClient: client,
      server: added,
    },
    token,
  );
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
