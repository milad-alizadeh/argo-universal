import type { NewSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { startAcpEngine } from './acp-engine';
import type { AuthorizationSeen } from './mcp-authorization-state';
import type { McpEndpointFixture } from './mcp-endpoint';
import { sentryStandIn, type SentryPerson } from './mcp-sentry';
import { MemorySecretStore } from './memory-secret-store';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

export const ada: SentryPerson = {
  id: '101',
  name: 'Ada',
  email: 'ada@example.test',
};

export const grace: SentryPerson = {
  id: '202',
  name: 'Grace',
  email: 'grace@example.test',
};

export type SentryHost = {
  host: AcpHost;
  seen: AuthorizationSeen;
  endpoint: McpEndpointFixture;
  openings: NewSessionRequest[];
  secretStore: MemorySecretStore;
};

export const sentry = 'sentry';

export const serverName = 'argo-sentry';

export async function sentryHost({
  agent,
  secretStore = new MemorySecretStore(),
  onRequest,
  ...options
}: Parameters<typeof sentryStandIn>[0] & {
  agent?: string;
  secretStore?: MemorySecretStore;
  // Runs before each request Argo makes is sent, so a test can land a change while it is on its way.
  onRequest?: (body: string) => Promise<void>;
}): Promise<SentryHost> {
  const { seen, endpoint, network } = await sentryStandIn(options);
  const openings: NewSessionRequest[] = [];

  const host = await startAcpEngine(
    {
      steps: [],
      responses: { 'session/new': [{ requests: openings }] },
      mcpNetwork: onRequest
        ? { ...network, fetch: fetchAfter(network.fetch, onRequest) }
        : network,
      secretStore,
    },
    undefined,
    agent,
  );

  return { host, seen, endpoint, openings, secretStore };
}

export const searchIssues = {
  server: sentry,
  tool: 'search_issues',
  arguments: {},
};

const fetchAfter =
  (
    fetch: typeof globalThis.fetch,
    onRequest: (body: string) => Promise<void>,
  ): typeof globalThis.fetch =>
  async (input, init) => {
    await onRequest(typeof init?.body === 'string' ? init.body : '');

    // A request given up while it was held is never sent, as with the real `fetch`.
    init?.signal?.throwIfAborted();

    return fetch(input, init);
  };
