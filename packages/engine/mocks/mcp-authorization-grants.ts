import { createHash, randomUUID } from 'node:crypto';
import type {
  AuthorizationServerOptions,
  ServerState,
} from './mcp-authorization-state';

const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

/*
 * Which grant was asked for, and what it buys. A refresh the server did not issue last, or will not accept again, buys
 * nothing; a code exchange is checked as RFC 7636 asks.
 */
export const granting = (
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

export type Grant = {
  access_token: string;
  token_type: string;
  refresh_token: string;
  expires_in?: number;
};

export type Refusal = { error: string };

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
