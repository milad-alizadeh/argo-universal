import type { McpRevocation } from '@repo/contracts/operations';
import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import { expiresAtMsOf, KeptToken, type Refreshed } from '../plugins';
import type { McpOAuthClient } from './mcp-oauth-store';
import { mcpRejections } from './mcp-rejections';

const { body } = mcpRejections('MCP authorization server answers');

const secureUrl = z.url({ protocol: /^https$/ });

// What Argo needs from the authorization server an MCP server names (RFC 8414).
export const AuthorizationMetadata = z.object({
  issuer: z.string().min(1),
  authorization_endpoint: secureUrl,
  token_endpoint: secureUrl,
  registration_endpoint: secureUrl.optional(),
  revocation_endpoint: secureUrl.optional(),
  // Where the authorization server says whose token it issued, when it says at all (#2622).
  userinfo_endpoint: secureUrl.optional(),
  code_challenge_methods_supported: z.array(z.string()).default([]),
  // Whether the browser comes back saying which server sent it (RFC 9207).
  authorization_response_iss_parameter_supported: z.boolean().default(false),
});

export type AuthorizationMetadata = z.infer<typeof AuthorizationMetadata>;

// What an MCP server says of itself (RFC 9728): what its tokens are for, and which server issues them.
const ProtectedResource = z.object({
  resource: secureUrl,
  authorization_servers: z.array(secureUrl).min(1),
});

// How to sign in to one MCP server: the resource every token request names (RFC 8707), and its authorization server.
export type McpSignInServer = {
  resource: string;
  metadata: AuthorizationMetadata;
};

type Fetch = typeof globalThis.fetch;

/*
 * A well-known document sits at the origin with the path it describes after it, which an MCP endpoint at a path
 * publishes first; the bare origin is where a server with only one publishes it (RFC 9728 section 3.1).
 */
const wellKnownUrls = (described: string, names: string[]): string[] => {
  const { origin, pathname } = new URL(described);
  const paths = pathname === '/' ? [''] : [pathname.replace(/\/$/u, ''), ''];

  return paths.flatMap((path) =>
    names.map((name) => `${origin}/.well-known/${name}${path}`),
  );
};

// The first of these a server answers; the rest are where another kind of server would have put it.
async function firstAnswered(
  fetch: Fetch,
  urls: readonly string[],
): Promise<Response | null> {
  for (const url of urls) {
    const reply = await fetch(url, { headers: { accept: 'application/json' } });

    if (reply.ok) return reply;
  }

  return null;
}

const undescribed = (host: string): string =>
  `${host} does not say how to sign in in a way ${productName} understands.`;

/*
 * The MCP server names its authorization server, which may be on another origin. One that says nothing of itself is
 * read as the older MCP revisions had it: its own origin is its authorization server.
 */
async function protectedResource(
  fetch: Fetch,
  endpoint: string,
): Promise<{ resource: string; issuer: string }> {
  const { host, origin } = new URL(endpoint);

  const reply = await firstAnswered(
    fetch,
    wellKnownUrls(endpoint, ['oauth-protected-resource']),
  );

  if (!reply) return { resource: endpoint, issuer: origin };

  const { resource, authorization_servers: issuers } = await body(
    ProtectedResource,
    reply,
    undescribed(host),
  );

  const [issuer] = issuers;

  // A document describing another server would have Argo ask for a token that server could then use as its own.
  if (!issuer || !covers(resource, endpoint))
    throw new Error(undescribed(host));

  return { resource, issuer };
}

const covers = (resource: string, endpoint: string): boolean => {
  const described = new URL(resource);
  const asked = new URL(endpoint);
  const path = described.pathname.replace(/\/$/u, '');

  return (
    described.origin === asked.origin &&
    (asked.pathname === path || asked.pathname.startsWith(`${path}/`))
  );
};

const sameIssuer = (one: string, other: string): boolean =>
  one.replace(/\/$/u, '') === other.replace(/\/$/u, '');

export async function discoverSignIn(
  fetch: Fetch,
  endpoint: string,
): Promise<McpSignInServer> {
  const { resource, issuer } = await protectedResource(fetch, endpoint);
  const { host } = new URL(endpoint);

  const reply = await firstAnswered(
    fetch,
    wellKnownUrls(issuer, [
      'oauth-authorization-server',
      'openid-configuration',
    ]),
  );

  if (!reply) throw new Error(`${host} does not say how to sign in.`);

  const metadata = await body(AuthorizationMetadata, reply, undescribed(host));

  // Metadata that names another issuer, or a server without S256, is refused before the browser opens (RFC 8414, OAuth 2.1).
  if (
    !sameIssuer(metadata.issuer, issuer) ||
    !metadata.code_challenge_methods_supported.includes('S256')
  )
    throw new Error(undescribed(host));

  return { resource, metadata };
}

/*
 * What Argo registers itself as: a public client of this Server Device alone, holding no secret, redirecting to the
 * loopback callback the browser comes back to. Each Server Device registers its own, so no client ID is built in
 * (#2622) and no Client ID Metadata Document has to be hosted.
 */
type ClientRegistration = {
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: 'none';
  // A loopback redirect is a native app's; a client registered as the default, `web`, may not have one.
  application_type: 'native';
};

const registration = (redirectUri: string): ClientRegistration => ({
  client_name: productName,
  redirect_uris: [redirectUri],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
  application_type: 'native',
});

const Registered = z.object({ client_id: z.string().min(1) });

export async function registerClient(
  fetch: Fetch,
  metadata: AuthorizationMetadata,
  redirectUri: string,
): Promise<string> {
  const endpoint = metadata.registration_endpoint;

  if (endpoint === undefined)
    throw new Error(
      `${new URL(metadata.issuer).host} does not register clients, so ${productName} cannot connect it in the browser.`,
    );

  const reply = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(registration(redirectUri)),
  });

  if (!reply.ok)
    throw new Error(
      `${new URL(metadata.issuer).host} refused to register ${productName} (${reply.status}).`,
    );

  return (
    await body(
      Registered,
      reply,
      `${new URL(metadata.issuer).host} registered ${productName} without saying which client it is.`,
    )
  ).client_id;
}

export type Authorizing = {
  clientId: string;
  state: string;
  codeChallenge: string;
  redirectUri: string;
  resource: string;
};

// RFC 6749 section 4.1.1 with PKCE (RFC 7636): the code challenge is S256, and no scope Argo did not ask for.
export function authorizeUrl(
  metadata: AuthorizationMetadata,
  { clientId, state, codeChallenge, redirectUri, resource }: Authorizing,
): string {
  const url = new URL(metadata.authorization_endpoint);

  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('resource', resource);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');

  return url.href;
}

const TokenAnswer = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().nonnegative().optional(),
});

const keptFrom = (answer: z.infer<typeof TokenAnswer>): KeptToken => ({
  access: answer.access_token,
  refresh: answer.refresh_token,
  expiresAtMs: expiresAtMsOf(answer.expires_in),
});

// A redirect is refused rather than followed: each of these carries a code or a token to one named endpoint.
const form = (fields: Record<string, string>): RequestInit => ({
  method: 'POST',
  redirect: 'error',
  headers: {
    'content-type': 'application/x-www-form-urlencoded',
    accept: 'application/json',
  },
  body: new URLSearchParams(fields).toString(),
});

export type Exchanging = {
  clientId: string;
  code: string;
  verifier: string;
  redirectUri: string;
  resource: string;
};

// RFC 6749 section 4.1.3: the code, the verifier whose challenge went to consent, and the same redirect.
export async function exchangeCode(
  fetch: Fetch,
  metadata: AuthorizationMetadata,
  { clientId, code, verifier, redirectUri, resource }: Exchanging,
): Promise<KeptToken> {
  const reply = await fetch(
    metadata.token_endpoint,
    form({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      resource,
    }),
  );

  if (!reply.ok)
    throw new Error(
      `${new URL(metadata.issuer).host} refused the sign-in (${reply.status}).`,
    );

  return keptFrom(
    await body(
      TokenAnswer,
      reply,
      `${new URL(metadata.issuer).host} answered the sign-in without a token ${productName} can present.`,
    ),
  );
}

const badRequest = 400;

const unauthorized = 401;

const forbidden = 403;

/*
 * RFC 6749 section 6, as Argo refreshes for itself rather than through a Plugin. A refresh token the service will not
 * accept again is `refused`, which forgets the token so the person connects again; anything else lends the kept one on.
 */
export async function refreshAccess(
  fetch: Fetch,
  client: McpOAuthClient,
  refresh: string,
): Promise<Refreshed> {
  const reply = await fetch(
    client.tokenEndpoint,
    form({
      grant_type: 'refresh_token',
      client_id: client.clientId,
      refresh_token: refresh,
      resource: client.resource,
    }),
  ).catch(() => null);

  if (!reply) return null;

  if (reply.ok)
    return keptFrom(
      await body(
        TokenAnswer,
        reply,
        `${new URL(client.tokenEndpoint).host} answered the refresh without a token ${productName} can present.`,
      ),
    );

  return refuses(reply.status) ? 'refused' : null;
}

const refusedStatuses: ReadonlySet<number> = new Set([
  badRequest,
  unauthorized,
  forbidden,
]);

const refuses = (status: number): boolean => refusedStatuses.has(status);

// A vendor that never answers holds up neither the person's Disconnect nor what is shown of it.
const revocationLimitMs = 10_000;

/*
 * RFC 7009: the refresh token first, which ends the grant behind it, and the access token it last gave. The vendor
 * confirmed it only when it accepted both; whatever else happened, the person is told it is not confirmed.
 */
export async function revokeToken(
  fetch: Fetch,
  client: McpOAuthClient,
  { refresh, access }: KeptToken,
): Promise<McpRevocation> {
  const endpoint = client.revocationEndpoint;

  if (endpoint === undefined) return 'unsupported';

  const revoked = async (token: string, hint: string): Promise<boolean> => {
    const reply = await fetch(endpoint, {
      ...form({ token, token_type_hint: hint, client_id: client.clientId }),
      signal: AbortSignal.timeout(revocationLimitMs),
    }).catch(() => null);

    return reply?.ok === true;
  };

  const refreshRevoked =
    refresh === undefined || (await revoked(refresh, 'refresh_token'));

  const accessRevoked = await revoked(access, 'access_token');

  return refreshRevoked && accessRevoked ? 'confirmed' : 'unconfirmed';
}
