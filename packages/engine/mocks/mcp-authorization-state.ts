import { z } from 'zod';

export const Body = z.record(z.string(), z.json());

// A request body as the fixture kept it, so a test asserts on exactly what the Server sent and nothing less.
export type Body = z.infer<typeof Body>;

export type AuthorizationSeen = {
  // Every dynamic client registration, as the body the Server sent.
  registrations: Body[];
  // Every consent the browser was sent to, as the URL it was opened with.
  authorize: URL[];
  // Every token request, as its form fields, so a test can prove which grant and which client was sent.
  tokenRequests: Record<string, string>[];
  // The credential each identity read was made with, so a test can prove which token asked.
  identityReads: (string | undefined)[];
  // Every revocation request, as its form fields (RFC 7009).
  revocations: Record<string, string>[];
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
  // Consent the person declined, which comes back to the callback as an error rather than a code; a list goes in step.
  declinesConsent?: boolean | boolean[];
  // A server that does not say how to sign in at all: its metadata path answers 404, as a plain MCP endpoint does.
  announcesSignIn?: boolean;
  // A server that signs people in but registers no clients of its own, so its metadata declares no registration.
  registersClients?: boolean;
  // A code exchange the server refuses, as a misregistered client or a spent code is refused (RFC 6749 section 5.2).
  refusesExchange?: boolean;
  // Whether it revokes tokens, and whether it then confirms it; one that is given neither declares no revocation.
  revocation?: 'confirms' | 'refuses';
  // The issuer the browser comes back naming, when a test has another server send it back (RFC 9207).
  answersAs?: string;
  // A refresh waits for this before it is answered, so a test can land a change while it is in flight.
  refreshHeldUntil?: Promise<void>;
  onRefresh?: () => void;
};

type Issued = { challenge: string; redirectUri: string };

export type ServerState = {
  // Each registered client, with the redirect URIs it registered: a real server accepts no other (RFC 6749 4.1.2.1).
  clients: Map<string, string[]>;
  codes: Map<string, Issued>;
  tokens: string[];
  lifetimes: number[];
  declines: boolean[];
  refresh?: string;
};
