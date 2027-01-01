import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { z } from 'zod';
import { granting, type Grant, type Refusal } from './mcp-authorization-grants';
import {
  Body,
  type AuthorizationSeen,
  type AuthorizationServerOptions,
  type ServerState,
} from './mcp-authorization-state';

/*
 * A controlled OAuth authorization server, served on the MCP endpoint's own origin as Sentry serves its own: dynamic
 * registration, consent that redirects to Argo's loopback callback, the code exchange and refresh. Nothing here talks
 * to a real service; a test plays the browser itself through `mcp-consent-browser.ts`.
 */
export type AuthorizationServerFixture = {
  // Paths the endpoint answers before its MCP transport sees them; true for a path this server took.
  routes: (incoming: IncomingMessage, outgoing: ServerResponse) => boolean;
  seen: AuthorizationSeen;
};

const metadataPath = '/.well-known/oauth-authorization-server';

const resourcePath = '/.well-known/oauth-protected-resource/mcp';

const revokePath = '/oauth/revoke';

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

const unavailable = 503;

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
  [
    resourcePath,
    ({ request, response, options }): void => {
      const base = baseOf(request);

      if (options.announcesSignIn === false)
        json(response, notFound, { error: 'not_found' });
      else
        json(response, ok, {
          resource: `${base}/mcp`,
          authorization_servers: [base],
        });
    },
  ],
  [revokePath, (answering): void => void revocationAnswer(answering)],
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
    revocations: [],
  };

  const state: ServerState = {
    clients: new Map<string, string[]>(),
    codes: new Map(),
    tokens: [...(options.accessTokens ?? ['access-1'])],
    lifetimes: [...(options.expiresInSeconds ?? [])],
    declines: Array.isArray(options.declinesConsent)
      ? [...options.declinesConsent]
      : [],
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
  revocation_endpoint?: string;
  authorization_response_iss_parameter_supported: boolean;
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

  const served: Metadata = {
    issuer: base,
    authorization_endpoint: `${base}${authorizePath}`,
    token_endpoint: `${base}${tokenPath}`,
    grant_types_supported: ['authorization_code', 'refresh_token'],
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'none'],
    authorization_response_iss_parameter_supported: true,
  };

  if (options.revocation !== undefined)
    served.revocation_endpoint = `${base}${revokePath}`;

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
  const declined = state.declines.shift() ?? options.declinesConsent === true;
  const refusal = declined ? 'access_denied' : unacceptable(query, state);

  if (refusal !== null && !declined) {
    json(response, badRequest, { error: refusal });

    return;
  }

  response
    .writeHead(found, {
      location: backTo(query, state, {
        refusal,
        issuer: options.answersAs ?? baseOf(request),
      }),
    })
    .end();
}

// Where consent sends the browser: back to the redirect the client registered, carrying the code or the refusal.
function backTo(
  query: URLSearchParams,
  state: ServerState,
  { refusal, issuer }: { refusal: string | null; issuer: string },
): string {
  const redirectUri = query.get('redirect_uri') ?? '';
  const back = new URL(redirectUri);
  back.searchParams.set('state', query.get('state') ?? '');
  back.searchParams.set('iss', issuer);

  if (refusal !== null) {
    back.searchParams.set('error', refusal);

    return back.href;
  }

  back.searchParams.set('code', issuedCode(query, state, redirectUri));

  return back.href;
}

// A code bound to the challenge and the redirect consent was asked with.
function issuedCode(
  query: URLSearchParams,
  state: ServerState,
  redirectUri: string,
): string {
  const code = randomUUID();

  state.codes.set(code, {
    challenge: query.get('code_challenge') ?? '',
    redirectUri,
  });

  return code;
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

async function tokenAnswer(answering: Answering): Promise<void> {
  const { request, response, state, seen, options } = answering;
  const form = Object.fromEntries(new URLSearchParams(await readText(request)));
  seen.tokenRequests.push(form);

  if (form['grant_type'] === 'refresh_token') {
    options.onRefresh?.();
    await options.refreshHeldUntil;
  }

  const grant = granting(form, state, options);

  // A refused grant is a 400 with the code that says why, as RFC 6749 section 5.2 requires of both grants.
  json(response, 'error' in grant ? badRequest : ok, grant);
}

// RFC 7009: an accepted revocation is a 200 with nothing in it.
async function revocationAnswer({
  request,
  response,
  seen,
  options,
}: Answering): Promise<void> {
  seen.revocations.push(
    Object.fromEntries(new URLSearchParams(await readText(request))),
  );
  response
    .writeHead(options.revocation === 'confirms' ? ok : unavailable)
    .end();
}

type ProtectedResource = { resource: string; authorization_servers: string[] };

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

type Answer =
  | ProtectedResource
  | Metadata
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
