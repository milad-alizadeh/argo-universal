import { authorizationServer } from './mcp-authorization-server';
import type {
  AuthorizationSeen,
  AuthorizationServerOptions,
} from './mcp-authorization-state';
import { consentInBrowser } from './mcp-consent-browser';
import {
  fixtureMcpFetch,
  mcpEndpoint,
  type McpEndpointFixture,
} from './mcp-endpoint';

export type SentryPerson = { id: string; name: string | null; email: string };

export type SentryStandIn = {
  seen: AuthorizationSeen;
  endpoint: McpEndpointFixture;
  // What the Server reaches Sentry through: its requests come here, and the consent is given at once.
  network: {
    fetch: typeof globalThis.fetch;
    openBrowser: (url: string) => Promise<void>;
  };
};

/*
 * Sentry as a fixture stands in for it: everything Argo sends to mcp.sentry.dev reaches this computer alone, and the
 * fixture answers as Sentry's own server does, `whoami` included. No Sentry account or credential is involved.
 */
export async function sentryStandIn({
  accounts,
  ...options
}: AuthorizationServerOptions & {
  // Whose account each access token is; a token that is nobody's gets Sentry's own refusal.
  accounts: Record<string, SentryPerson>;
}): Promise<SentryStandIn> {
  const authorization = authorizationServer({
    revocation: 'confirms',
    accessTokens: Object.keys(accounts),
    ...options,
  });

  const endpoint = await mcpEndpoint({
    routes: authorization.routes,
    answer: ({ tool, authorization: presented }) => {
      const user = accounts[(presented ?? '').replace('Bearer ', '')];

      if (tool !== 'whoami')
        return { content: [{ type: 'text', text: 'issues' }] };

      return user
        ? { content: [], structuredContent: { user, sessionConstraints: null } }
        : { isError: true, content: [{ type: 'text', text: 'No user' }] };
    },
  });

  const fetch = await fixtureMcpFetch({ 'mcp.sentry.dev': endpoint.url });

  return {
    seen: authorization.seen,
    endpoint,
    network: { fetch, openBrowser: consentInBrowser(fetch) },
  };
}
