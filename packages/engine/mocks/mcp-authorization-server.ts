import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { z } from 'zod';

const Body = z.record(z.string(), z.json());

// A request body as the fixture kept it, so a test asserts on exactly what the Server sent and nothing less.
type Body = z.infer<typeof Body>;

/*
 * A controlled OAuth authorization server, served on the MCP endpoint's own origin as Sentry serves its own: dynamic
 * registration, consent that redirects to Argo's loopback callback, the code exchange and refresh. Nothing here talks
 * to a real service; a test plays the browser itself through `mcp-consent-browser.ts`.
 */
export type AuthorizationSeen = {
  // Every dynamic client registration, as the body the Server sent.
  registrations: Body[];
  // Every consent the browser was sent to, as the URL it was opened with.
  authorize: URL[];
  // Every token request, as its form fields, so a test can prove which grant and which client was sent.
  tokenRequests: Record<string, string>[];
  // The credential each identity read was made with, so a test can prove which token asked.
  identityReads: (string | undefined)[];
};

export type AuthorizationServerOptions = {
  /*
   * Who the authorization server says each access token belongs to. A server that confirms no identity, as Sentry's
   * metadata does, is given none and declares no identity endpoint at all.
   */
  identities?: Record<string, string>;
  // The access tokens it issues in order; the last one repeats.
  accessTokens?: readonly string[];
  // How long each access token lasts, in step with `accessTokens`; under a minute is already due a refresh when lent.
  expiresInSeconds?: readonly number[];
  // A refresh the server refuses, as a revoked or spent refresh token is refused (RFC 6749 section 5.2).
  refusesRefresh?: boolean;
  // Consent the person declined, which comes back to the callback as an error rather than a code.
  declinesConsent?: boolean;
  // A server that does not say how to sign in at all: its metadata path answers 404, as a plain MCP endpoint does.
  announcesSignIn?: boolean;
  // A server that signs people in but registers no clients of its own, so its metadata declares no registration.
  registersClients?: boolean;
  // A code exchange the server refuses, as a misregistered client or a spent code is refused (RFC 6749 section 5.2).
  refusesExchange?: boolean;
  /*
   * Metadata that answers, and says nothing Argo can sign in with: no token endpoint at all. Outside data a
   * schema refuses, which the adapter reports and counts rather than letting a `ZodError` reach the person.
   */
  announcesNothingUsable?: boolean;
};

export type AuthorizationServerFixture = {
  // Paths the endpoint answers before its MCP transport sees them; true for a path this server took.
  routes: (incoming: IncomingMessage, outgoing: ServerResponse) => boolean;
  seen: AuthorizationSeen;
};

const metadataPath = '/.well-known/oauth-authorization-server';

const registerPath = '/oauth/register';

const authorizePath = '/oauth/authorize';

const tokenPath = '/oauth/token';

const identityPath = '/oauth/userinfo';

const ok = 200;

const created = 201;

const found = 302;

const badRequest = 400;

const unauthorized = 401;

const notFound = 404;

type Issued = { challenge: string; redirectUri: string };

type ServerState = {
  // Each registered client, with the redirect URIs it registered: a real server accepts no other (RFC 6749 4.1.2.1).
  clients: Map<string, string[]>;
  codes: Map<string, Issued>;
  tokens: string[];
  lifetimes: number[];
  refresh?: string;
};

type Answering = {
  request: IncomingMessage;
  response: ServerResponse;
  state: ServerState;
  seen: AuthorizationSeen;
  options: AuthorizationServerOptions;
};

type Route = (answering: Answering) => void;

const routes = new Map<string, Route>([
  [
    metadataPath,
    ({ request, response, options }): void =>
      metadataAnswer(request, response, options),
  ],
  [registerPath, (answering): void => void registerAnswer(answering)],
  [authorizePath, (answering): void => consentAnswer(answering)],
  [tokenPath, (answering): void => void tokenAnswer(answering)],
  [identityPath, (answering): void => identityAnswer(answering)],
]);

export function authorizationServer(
  options: AuthorizationServerOptions = {},
): AuthorizationServerFixture {
  const seen: AuthorizationSeen = {
    registrations: [],
    authorize: [],
    tokenRequests: [],
    identityReads: [],
  };

  const state: ServerState = {
    clients: new Map<string, string[]>(),
    codes: new Map<string, Issued>(),
    tokens: [...(options.accessTokens ?? ['access-1'])],
    lifetimes: [...(options.expiresInSeconds ?? [])],
  };

  return {
    routes: (request, response) => {
      const route = routes.get(pathOf(request));

      if (!route) return false;
      route({ request, response, state, seen, options });

      return true;
    },
    seen,
  };
}

const pathOf = (request: IncomingMessage): string =>
  new URL(request.url ?? '/', baseOf(request)).pathname;

const baseOf = (request: IncomingMessage): string =>
  `https://${request.headers.host ?? 'localhost'}`;

type Metadata = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  grant_types_supported: string[];
  response_types_supported: string[];
  code_challenge_methods_supported: string[];
  token_endpoint_auth_methods_supported: string[];
  userinfo_endpoint?: string;
};

/*
 * RFC 8414 metadata, as Sentry's own answers: a public client registers dynamically and authenticates with nothing.
 * An identity endpoint is declared only when this server confirms one, which Sentry's metadata does not.
 */
function metadataAnswer(
  request: IncomingMessage,
  response: ServerResponse,
  options: AuthorizationServerOptions,
): void {
  const base = baseOf(request);

  if (options.announcesSignIn === false) {
    json(response, notFound, { error: 'not_found' });

    return;
  }

  if (options.announcesNothingUsable === true) {
    const unusable: UnusableMetadata = { issuer: base };
    json(response, ok, unusable);

    return;
  }

  const served: Metadata = {
    issuer: base,
    authorization_endpoint: `${base}${authorizePath}`,
    token_endpoint: `${base}${tokenPath}`,
    grant_types_supported: ['authorization_code', 'refresh_token'],
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'none'],
  };

  if (options.registersClients !== false)
    served.registration_endpoint = `${base}${registerPath}`;

  if (options.identities !== undefined)
    served.userinfo_endpoint = `${base}${identityPath}`;

  json(response, ok, served);
}

type RegisteredClient = {
  client_id: string;
  client_name: Json;
  redirect_uris: Json;
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: string;
  client_id_issued_at: number;
};

async function registerAnswer({
  request,
  response,
  state,
  seen,
}: Answering): Promise<void> {
  const body = Body.parse(JSON.parse((await readText(request)) || '{}'));
  seen.registrations.push(body);
  const clientId = `client-${state.clients.size + 1}`;
  state.clients.set(clientId, redirectsOf(body));

  const registered: RegisteredClient = {
    client_id: clientId,
    client_name: body['client_name'] ?? null,
    redirect_uris: body['redirect_uris'] ?? null,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    client_id_issued_at: 1_797_864_921,
  };

  json(response, created, registered);
}

const Redirects = z.array(z.string());

// The redirect URIs this registration asked for, which is the only set its consent may come back to.
const redirectsOf = (body: Body): string[] =>
  Redirects.safeParse(body['redirect_uris']).data ?? [];

/*
 * Consent: the request is checked as a real authorization endpoint checks it, then the browser is sent back to the
 * redirect the client registered. A declined consent carries `error` instead of a code.
 */
function consentAnswer({
  request,
  response,
  state,
  seen,
  options,
}: Answering): void {
  const url = new URL(request.url ?? '/', baseOf(request));
  seen.authorize.push(url);
  const query = url.searchParams;
  const declined = options.declinesConsent === true;
  const refusal = declined ? 'access_denied' : unacceptable(query, state);

  if (refusal !== null && !declined) {
    json(response, badRequest, { error: refusal });

    return;
  }

  response.writeHead(found, { location: backTo(query, state, refusal) }).end();
}

// Where consent sends the browser: back to the redirect the client registered, carrying the code or the refusal.
function backTo(
  query: URLSearchParams,
  state: ServerState,
  refusal: string | null,
): string {
  const redirectUri = query.get('redirect_uri') ?? '';
  const back = new URL(redirectUri);
  back.searchParams.set('state', query.get('state') ?? '');

  if (refusal !== null) {
    back.searchParams.set('error', refusal);

    return back.href;
  }

  const code = randomUUID();

  state.codes.set(code, {
    challenge: query.get('code_challenge') ?? '',
    redirectUri,
  });

  back.searchParams.set('code', code);

  return back.href;
}

/*
 * What a real authorization endpoint refuses: an unknown client, a redirect the client never registered, a missing
 * `state` the client could not match a callback by, a response type it does not serve, or weak PKCE.
 */
function unacceptable(
  query: URLSearchParams,
  state: ServerState,
): string | null {
  const registered = state.clients.get(query.get('client_id') ?? '');

  if (!registered) return 'invalid_client';

  if (!registered.includes(query.get('redirect_uri') ?? ''))
    return 'invalid_request';

  if (!query.get('state')) return 'invalid_request';

  if (query.get('response_type') !== 'code') return 'unsupported_response_type';

  if (query.get('code_challenge_method') !== 'S256') return 'invalid_request';

  if (!query.get('code_challenge')) return 'invalid_request';

  return null;
}

const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

async function tokenAnswer(answering: Answering): Promise<void> {
  const { request, response, state, seen, options } = answering;
  const form = Object.fromEntries(new URLSearchParams(await readText(request)));
  seen.tokenRequests.push(form);
  const grant = granting(form, state, options);

  // A refused grant is a 400 with the code that says why, as RFC 6749 section 5.2 requires of both grants.
  if ('error' in grant) {
    json(response, badRequest, grant);

    return;
  }

  json(response, ok, grant);
}

/*
 * Which grant was asked for, and what it buys. A refresh the server did not issue last, or will not accept again, buys
 * nothing; a code exchange is checked as RFC 7636 asks.
 */
const granting = (
  form: Record<string, string>,
  state: ServerState,
  options: AuthorizationServerOptions,
): Grant | Refusal => {
  if (form['grant_type'] !== 'refresh_token')
    return exchanged(form, state, options);

  return options.refusesRefresh === true ||
    form['refresh_token'] !== state.refresh
    ? { error: 'invalid_grant' }
    : granted(state);
};

type Grant = {
  access_token: string;
  token_type: string;
  refresh_token: string;
  expires_in?: number;
};

type Refusal = { error: string };

function exchanged(
  form: Record<string, string>,
  state: ServerState,
  options: AuthorizationServerOptions,
): Grant | Refusal {
  const issued = state.codes.get(form['code'] ?? '');

  if (options.refusesExchange === true) return { error: 'invalid_grant' };

  if (!issued || !state.clients.has(form['client_id'] ?? ''))
    return { error: 'invalid_grant' };

  // A code works once, and only for the verifier whose challenge was sent to consent (RFC 7636).
  state.codes.delete(form['code'] ?? '');

  if (
    challengeOf(form['code_verifier'] ?? '') !== issued.challenge ||
    form['redirect_uri'] !== issued.redirectUri
  )
    return { error: 'invalid_grant' };

  return granted(state);
}

// Each grant issues the next access token and rotates the refresh token, as a service that spends it once does.
function granted(state: ServerState): Grant {
  const access = next(state.tokens) ?? '';
  const lifetime = next(state.lifetimes);
  state.refresh = `refresh-${randomUUID()}`;

  const grant: Grant = {
    access_token: access,
    token_type: 'Bearer',
    refresh_token: state.refresh,
  };

  if (lifetime !== undefined) grant.expires_in = lifetime;

  return grant;
}

// Each grant takes the next scripted value; the last one repeats, so a long-lived token stays long-lived.
const next = <T>(values: T[]): T | undefined =>
  values.length > 1 ? values.shift() : values[0];

type Identity = { sub: string };

function identityAnswer({ request, response, seen, options }: Answering): void {
  const authorization = request.headers.authorization;
  seen.identityReads.push(authorization);
  const token = (authorization ?? '').replace(/^Bearer /u, '');
  const sub = options.identities?.[token];

  if (sub === undefined) {
    json(response, unauthorized, { error: 'invalid_token' });

    return;
  }

  const identity: Identity = { sub };

  json(response, ok, identity);
}

// Metadata that answers and says nothing Argo can sign in with, which a schema refuses rather than reads.
type UnusableMetadata = Pick<Metadata, 'issuer'>;

type Answer =
  | Metadata
  | UnusableMetadata
  | RegisteredClient
  | Grant
  | Refusal
  | Identity;

function json(response: ServerResponse, status: number, body: Answer): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) chunks.push(Buffer.from(chunk));

  return Buffer.concat(chunks).toString('utf8');
}
