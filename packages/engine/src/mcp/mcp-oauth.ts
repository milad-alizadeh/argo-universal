import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import { expiresAtMsOf, KeptToken, type Refreshed } from '../plugins';
import { bodyOf, mcpRejections } from './mcp-rejections';

const accepted = mcpRejections('MCP authorization server answers');

/*
 * What Argo needs from one MCP server's authorization server. Sentry serves this on the MCP endpoint's own origin
 * (RFC 8414), which is the only arrangement Argo reads today: a server that delegates to another origin is not
 * connected in the browser yet.
 */
export const AuthorizationMetadata = z.object({
  issuer: z.string().min(1),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  registration_endpoint: z.url().optional(),
  // Where the authorization server says whose token it issued, when it says at all (#2622).
  userinfo_endpoint: z.url().optional(),
});

export type AuthorizationMetadata = z.infer<typeof AuthorizationMetadata>;

const metadataPath = '/.well-known/oauth-authorization-server';

const metadataUrl = (endpoint: string): string =>
  new URL(metadataPath, new URL(endpoint).origin).href;

type Fetch = typeof globalThis.fetch;

export async function discoverAuthorizationServer(
  fetch: Fetch,
  endpoint: string,
): Promise<AuthorizationMetadata> {
  const reply = await fetch(metadataUrl(endpoint), {
    headers: { accept: 'application/json' },
  });

  if (!reply.ok)
    throw new Error(
      `${new URL(endpoint).host} does not say how to sign in (${reply.status}).`,
    );

  return accepted(
    AuthorizationMetadata.safeParse(await bodyOf(reply)),
    `${new URL(endpoint).host} does not say how to sign in in a way ${productName} understands.`,
  );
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
};

const registration = (redirectUri: string): ClientRegistration => ({
  client_name: productName,
  redirect_uris: [redirectUri],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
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
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(registration(redirectUri)),
  });

  if (!reply.ok)
    throw new Error(
      `${new URL(metadata.issuer).host} refused to register ${productName} (${reply.status}).`,
    );

  return accepted(
    Registered.safeParse(await bodyOf(reply)),
    `${new URL(metadata.issuer).host} registered ${productName} without saying which client it is.`,
  ).client_id;
}

export type Authorizing = {
  clientId: string;
  state: string;
  codeChallenge: string;
  redirectUri: string;
};

// RFC 6749 section 4.1.1 with PKCE (RFC 7636): the code challenge is S256, and no scope Argo did not ask for.
export function authorizeUrl(
  metadata: AuthorizationMetadata,
  { clientId, state, codeChallenge, redirectUri }: Authorizing,
): string {
  const url = new URL(metadata.authorization_endpoint);

  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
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

const form = (fields: Record<string, string>): RequestInit => ({
  method: 'POST',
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
};

// RFC 6749 section 4.1.3: the code, the verifier whose challenge went to consent, and the same redirect.
export async function exchangeCode(
  fetch: Fetch,
  metadata: AuthorizationMetadata,
  { clientId, code, verifier, redirectUri }: Exchanging,
): Promise<KeptToken> {
  const reply = await fetch(
    metadata.token_endpoint,
    form({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    }),
  );

  if (!reply.ok)
    throw new Error(
      `${new URL(metadata.issuer).host} refused the sign-in (${reply.status}).`,
    );

  return keptFrom(
    accepted(
      TokenAnswer.safeParse(await bodyOf(reply)),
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
  client: { clientId: string; tokenEndpoint: string },
  refresh: string,
): Promise<Refreshed> {
  const reply = await fetch(
    client.tokenEndpoint,
    form({
      grant_type: 'refresh_token',
      client_id: client.clientId,
      refresh_token: refresh,
    }),
  ).catch(() => null);

  if (!reply) return null;

  if (reply.ok)
    return keptFrom(
      accepted(
        TokenAnswer.safeParse(await bodyOf(reply)),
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

const Identity = z.object({ sub: z.string().min(1) });

/*
 * Whose token this is, when the authorization server says: the subject it names for the access token. A server that
 * declares no identity endpoint, as Sentry's metadata does not, confirms no stable identity, and Argo says so by
 * answering null rather than guessing one (ADR-0065).
 *
 * A server that does declare one and then will not answer is a different matter: Argo has not verified anything, so it
 * refuses rather than treating this as a person it has never seen, which would leave a second sign-in behind and the
 * Projects still pointing at the first.
 */
export async function verifiedIdentity(
  fetch: Fetch,
  metadata: AuthorizationMetadata,
  access: string,
): Promise<string | null> {
  const endpoint = metadata.userinfo_endpoint;

  if (endpoint === undefined) return null;

  const reply = await fetch(endpoint, {
    headers: { authorization: `Bearer ${access}`, accept: 'application/json' },
  }).catch(() => null);

  const unnameable = `${new URL(metadata.issuer).host} would not say which account this sign-in is for, so ${productName} cannot tell it from another.`;

  if (reply?.ok !== true) throw new Error(unnameable);

  return accepted(Identity.safeParse(await bodyOf(reply)), unnameable).sub;
}
