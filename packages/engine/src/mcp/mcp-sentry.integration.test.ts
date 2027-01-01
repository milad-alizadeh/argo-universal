import type { NewSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import type { AuthorizationSeen } from '#mocks/mcp-authorization-state';
import type { McpEndpointFixture } from '#mocks/mcp-endpoint';
import { bearer, brokerCaller, openingAt } from '#mocks/mcp-identities';
import { sentryStandIn, type SentryPerson } from '#mocks/mcp-sentry';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { serialiseOnOAuthPort } from '#mocks/oauth-port-lock';
import { addOtherProject } from '#mocks/session-access';
import { vendorRegistryIds } from '../agents';

serialiseOnOAuthPort();

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const ada: SentryPerson = { id: '101', name: 'Ada', email: 'ada@example.test' };

const grace: SentryPerson = {
  id: '202',
  name: 'Grace',
  email: 'grace@example.test',
};

type SentryHost = {
  host: AcpHost;
  seen: AuthorizationSeen;
  endpoint: McpEndpointFixture;
  openings: NewSessionRequest[];
  secretStore: MemorySecretStore;
};

const sentry = 'sentry';

const serverName = 'argo-sentry';

async function sentryHost({
  agent,
  ...options
}: Parameters<typeof sentryStandIn>[0] & {
  agent?: string;
}): Promise<SentryHost> {
  const { seen, endpoint, network } = await sentryStandIn(options);
  const openings: NewSessionRequest[] = [];
  const secretStore = new MemorySecretStore();

  const host = await startAcpEngine(
    {
      steps: [],
      responses: { 'session/new': [{ requests: openings }] },
      mcpNetwork: network,
      secretStore,
    },
    undefined,
    agent,
  );

  return { host, seen, endpoint, openings, secretStore };
}

const searchIssues = { server: sentry, tool: 'search_issues', arguments: {} };

const sentryRow = async (
  host: AcpHost,
): Promise<Awaited<ReturnType<typeof host.caller.mcp.listWellKnown>>[number]> =>
  (await host.caller.mcp.listWellKnown()).find(({ id }) => id === sentry) ??
  expect.fail('Sentry is not on the list');

it('offers Sentry before it is connected, and gives no Session a server for it', async () => {
  const { host, openings } = await sentryHost({ accounts: { a: ada } });

  expect(await sentryRow(host)).toEqual({
    id: sentry,
    name: 'Sentry',
    serverName,
    mark: 'sentry',
    url: 'https://mcp.sentry.dev/mcp',
    signIn: null,
    failure: null,
    unsupportedAgents: [],
    connecting: false,
  });
  expect(await host.caller.mcp.list()).toEqual([]);

  const created = await host.caller.session.new(emptySessionInput);

  expect(
    openingAt(openings, 0).mcpServers?.map(({ name }) => name),
  ).not.toContain(serverName);
  await closeTestSession(host, created);
}, 30_000);

/*
 * The release check ADR-0065 asks for, with a fixture in Sentry's place: one Connect, the account it returned, and a
 * Session in each of two Projects using it, for both Agents it names and with Agent access off.
 */
it.each([vendorRegistryIds.claude, vendorRegistryIds.codex])(
  'connects Sentry once and uses it from two Projects with %s, Agent access off',
  async (agent) => {
    const { host, endpoint, openings, seen } = await sentryHost({
      accounts: { a: ada },
      agent,
    });

    await host.caller.agent.setAccess({ enabled: false });

    expect(await host.caller.mcp.connect({ serverId: sentry })).toMatchObject({
      serverId: sentry,
      signIn: { identity: ada.id, accountName: ada.email, connected: true },
    });
    expect(seen.authorize[0]?.searchParams.get('resource')).toBe(
      'https://mcp.sentry.dev/mcp',
    );

    const projects = ['project-1', await addOtherProject(host)];

    for (const [index, projectId] of projects.entries()) {
      const created = await host.caller.session.new({
        ...emptySessionInput,
        agent,
        projectId,
      });

      const opening = openingAt(openings, index);
      const caller = await brokerCaller(host, opening, serverName);
      await caller.mcp.callTool.mutate(searchIssues);

      expect(JSON.stringify(opening)).not.toContain(bearer('a'));
      await closeTestSession(host, created);
    }

    expect(
      endpoint.calls
        .filter(({ tool }) => tool === searchIssues.tool)
        .map(({ authorization }) => authorization),
    ).toEqual([bearer('a'), bearer('a')]);
  },
  30_000,
);

it('restores the same sign-in when the same person connects again, and their open Session carries on', async () => {
  const { host, openings, seen } = await sentryHost({
    accounts: { a: ada, b: ada },
  });

  const first = await host.caller.mcp.connect({ serverId: sentry });
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), serverName);

  const disconnected = await host.caller.mcp.disconnectSignIn({
    serverId: sentry,
    signInId: first.signIn.id,
  });

  // Both tokens were handed back, and Sentry confirmed it, so Argo may say so.
  expect(disconnected.revocation).toBe('confirmed');
  expect(seen.revocations).toMatchObject([
    { token: expect.stringMatching(/^refresh-/u), client_id: 'client-1' },
    { token: 'a', client_id: 'client-1' },
  ]);
  await expect(caller.mcp.callTool.mutate(searchIssues)).rejects.toThrow(
    'is disconnected',
  );
  expect((await sentryRow(host)).signIn).toMatchObject({
    accountName: ada.email,
    connected: false,
  });

  const again = await host.caller.mcp.connect({ serverId: sentry });

  expect(again.signIn.id).toBe(first.signIn.id);
  // The client this Server Device registered is used again rather than registered twice.
  expect(seen.registrations).toHaveLength(1);
  await caller.mcp.callTool.mutate(searchIssues);
  await closeTestSession(host, created);
}, 30_000);

it('replaces the account when another person connects, and stops Sessions opened as the first', async () => {
  const { host, openings, secretStore, seen } = await sentryHost({
    accounts: { a: ada, b: grace },
  });

  const first = await host.caller.mcp.connect({ serverId: sentry });
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), serverName);

  const second = await host.caller.mcp.connect({ serverId: sentry });

  expect(second.signIn.id).not.toBe(first.signIn.id);
  expect((await sentryRow(host)).signIn).toMatchObject({
    identity: grace.id,
    accountName: grace.email,
  });
  expect([...secretStore.entries]).toHaveLength(1);
  expect(seen.revocations.map(({ token }) => token)).toContain('a');
  await expect(caller.mcp.callTool.mutate(searchIssues)).rejects.toThrow(
    'connected as another account now; resume this Session',
  );
  await closeTestSession(host, created);
}, 30_000);

// An answer Argo cannot read is an account it does not know, never one it guesses or carries over.
it('says the account is unknown when Sentry does not name one, and treats the next Connect as another', async () => {
  const { host } = await sentryHost({
    accounts: {},
    accessTokens: ['a', 'b'],
  });

  const first = await host.caller.mcp.connect({ serverId: sentry });

  expect(first.signIn).toMatchObject({
    identity: null,
    accountName: null,
    connected: true,
  });

  const second = await host.caller.mcp.connect({ serverId: sentry });

  expect(second.signIn.id).not.toBe(first.signIn.id);
}, 30_000);

it('leaves the connected account in use when the next Connect is declined', async () => {
  const { host, openings, endpoint, seen } = await sentryHost({
    accounts: { a: ada },
    declinesConsent: [false, true],
  });

  const first = await host.caller.mcp.connect({ serverId: sentry });
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), serverName);

  await expect(host.caller.mcp.connect({ serverId: sentry })).rejects.toThrow(
    'was declined',
  );

  expect(await sentryRow(host)).toMatchObject({
    signIn: { id: first.signIn.id, connected: true },
    connecting: false,
  });
  expect(seen.revocations).toEqual([]);
  await caller.mcp.callTool.mutate(searchIssues);
  expect(endpoint.calls.at(-1)?.authorization).toBe(bearer('a'));
  await closeTestSession(host, created);
}, 30_000);

it('says Sentry did not confirm a revocation it refused, with the token gone from this computer all the same', async () => {
  const { host, secretStore } = await sentryHost({
    accounts: { a: ada },
    revocation: 'refuses',
  });

  const { signIn } = await host.caller.mcp.connect({ serverId: sentry });

  expect(
    await host.caller.mcp.disconnectSignIn({
      serverId: sentry,
      signInId: signIn.id,
    }),
  ).toMatchObject({ revocation: 'unconfirmed', signIn: { connected: false } });
  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

/*
 * A refresh the vendor is still answering when the person disconnects issues a working pair. It must be neither kept
 * nor used: the Disconnect would otherwise be undone by the very call it was there to stop.
 */
it('neither keeps nor uses a refreshed token that arrives after Disconnect, and hands it back', async () => {
  const refreshing = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();

  const { host, endpoint, openings, secretStore, seen } = await sentryHost({
    accounts: { a: ada, b: ada },
    expiresInSeconds: [30, 3_600],
    refreshHeldUntil: answer.promise,
    onRefresh: refreshing.resolve,
  });

  const { signIn } = await host.caller.mcp.connect({ serverId: sentry });
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), serverName);
  const call = Promise.allSettled([caller.mcp.callTool.mutate(searchIssues)]);

  await refreshing.promise;
  await host.caller.mcp.disconnectSignIn({
    serverId: sentry,
    signInId: signIn.id,
  });
  answer.resolve();

  expect(await call).toMatchObject([
    { reason: { message: expect.stringContaining('argo-sentry failed') } },
  ]);
  expect([...secretStore.entries]).toEqual([]);
  expect(endpoint.calls.map(({ tool }) => tool)).toEqual(['whoami']);
  expect(seen.revocations.map(({ token }) => token)).toContain('b');
  await closeTestSession(host, created);
}, 30_000);

it('refuses to point Sentry somewhere else', async () => {
  const { host } = await sentryHost({ accounts: { a: ada } });
  await host.caller.mcp.connect({ serverId: sentry });

  await expect(
    host.caller.mcp.update({ id: sentry, url: 'https://elsewhere.test/mcp' }),
  ).rejects.toThrow('Argo sets where Sentry is reached');
}, 30_000);
