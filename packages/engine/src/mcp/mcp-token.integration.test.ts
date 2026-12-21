import type {
  McpServerStdio,
  NewSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { assert, expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import {
  fixtureMcpFetch,
  mcpEndpoint,
  type McpEndpointFixture,
} from '#mocks/mcp-endpoint';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { operationCaller } from '#mocks/operations';
import { mcpSecretService } from './mcp-secrets';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const pastedToken = 'pasted-personal-token';

const bearer = `Bearer ${pastedToken}`;

type TokenHost = {
  host: AcpHost;
  openings: NewSessionRequest[];
  secretStore: MemorySecretStore;
};

async function tokenHost(): Promise<TokenHost> {
  const openings: NewSessionRequest[] = [];
  const secretStore = new MemorySecretStore();

  const host = await startAcpEngine({
    steps: [],
    responses: { 'session/new': [{ requests: openings }] },
    mcpNetwork: { fetch: await fixtureMcpFetch() },
    secretStore,
  });

  return { host, openings, secretStore };
}

type SignedInServer = { serverId: string; signInId: string };

async function signedInServer(
  host: AcpHost,
  endpoint: McpEndpointFixture,
  { name = 'notes', label = 'Personal', token = pastedToken } = {},
): Promise<SignedInServer> {
  const added = await host.caller.mcp.add({
    name,
    kind: 'https',
    url: endpoint.url,
  });

  const signIn = await host.caller.mcp.addSignIn({
    serverId: added.id,
    label,
    token,
  });

  await host.caller.mcp.enable({
    projectId: 'project-1',
    serverId: added.id,
    signInId: signIn.id,
  });

  return { serverId: added.id, signInId: signIn.id };
}

function openingAt(
  openings: NewSessionRequest[],
  index: number,
): NewSessionRequest {
  const request = openings.at(index);

  assert(request);

  return request;
}

function serverNamed(request: NewSessionRequest, name: string): McpServerStdio {
  const server = (request.mcpServers ?? []).find(
    (entry): entry is McpServerStdio =>
      'command' in entry && entry.name === name,
  );

  assert(server);

  return server;
}

// The Session's own token, as the broker process would present it over the control connection.
const brokerCaller = (
  host: AcpHost,
  request: NewSessionRequest,
  name: string,
): ReturnType<typeof operationCaller> => {
  const token = serverNamed(request, name).env.find(
    ({ name: variable }) => variable === 'ARGO_TOKEN',
  );

  assert(token);

  return operationCaller(host, token.value);
};

it('presents the selected token to the intended endpoint on each call, and nowhere the Agent can read it', async () => {
  const { host, openings, secretStore } = await tokenHost();
  const endpoint = await mcpEndpoint({ requireToken: pastedToken });
  const { serverId, signInId } = await signedInServer(host, endpoint);

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const caller = await brokerCaller(host, opening, 'notes');

  await caller.mcp.tools.query({ server: serverId });
  await caller.mcp.callTool.mutate({
    server: serverId,
    tool: 'echo',
    arguments: { text: 'through the Server' },
  });

  expect(endpoint.calls).toEqual([
    {
      tool: 'echo',
      arguments: { text: 'through the Server' },
      authorization: bearer,
    },
  ]);
  expect(endpoint.requests.length).toBeGreaterThan(1);
  expect(
    endpoint.requests.every(({ authorization }) => authorization === bearer),
  ).toBe(true);

  // Everything the Agent process is handed, and everything an Agent may read back.
  expect(JSON.stringify(opening)).not.toContain(pastedToken);
  expect(JSON.stringify(await host.caller.mcp.list())).not.toContain(
    pastedToken,
  );
  expect(
    JSON.stringify(await caller.mcp.tools.query({ server: serverId })),
  ).not.toContain(pastedToken);
  expect([...secretStore.entries]).toEqual([
    [`${mcpSecretService}\u0000${signInId}`, pastedToken],
  ]);
  await closeTestSession(host, created);
}, 30_000);

it('stops an authenticated request that redirects to another origin, which receives nothing', async () => {
  const { host, openings } = await tokenHost();
  const elsewhere = await mcpEndpoint();
  const moved = await mcpEndpoint({ redirectTo: elsewhere.url });
  const { serverId } = await signedInServer(host, moved);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  await expect(caller.mcp.tools.query({ server: serverId })).rejects.toThrow(
    'not followed',
  );
  expect(elsewhere.requests).toEqual([]);
  expect(moved.requests).toEqual([{ method: 'POST', authorization: bearer }]);
  await closeTestSession(host, created);
}, 30_000);

/*
 * Argo never falls back to a sign-in the Project did not select, and it refuses the change that would leave the
 * Project on none rather than letting the refusal wait until a call. Enabling a server that has sign-ins without
 * naming one is that change: the Project's own selection stands and its Sessions carry on (#2614 story 14).
 */
it('never falls back to a sign-in the Project did not select', async () => {
  const { host, openings } = await tokenHost();
  const endpoint = await mcpEndpoint({ requireToken: pastedToken });
  const { serverId, signInId } = await signedInServer(host, endpoint);

  await expect(
    host.caller.mcp.enable({ projectId: 'project-1', serverId }),
  ).rejects.toThrow('name the one this Project uses');

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([{ id: serverId, enabled: true, signInId }]);
  expect(await caller.mcp.tools.query({ server: serverId })).toMatchObject({
    name: 'notes',
  });
  // Every request the endpoint saw carried the Project's own sign-in, and none went without a credential.
  expect(endpoint.requests.map(({ authorization }) => authorization)).toEqual(
    endpoint.requests.map(() => bearer),
  );
  expect(endpoint.requests.length).toBeGreaterThan(0);
  await closeTestSession(host, created);
}, 30_000);

it.each([
  { name: 'a token the vendor refuses', token: 'stale-token' },
  { name: 'a sign-in with nothing kept', token: null },
])(
  'leaves the Session and its other servers usable with $name',
  async ({ token }) => {
    const { host, openings, secretStore } = await tokenHost();
    const working = await mcpEndpoint();
    const guarded = await mcpEndpoint({ requireToken: 'the-only-token' });

    const { serverId: workingId } = await signedInServer(host, working, {
      name: 'notes',
      label: 'Notes',
      token: 'notes-token',
    });

    const { serverId: guardedId, signInId } = await signedInServer(
      host,
      guarded,
      { name: 'guarded', label: 'Work', token: 'stale-token' },
    );

    if (token === null) await secretStore.delete(mcpSecretService, signInId);

    const created = await host.caller.session.new(emptySessionInput);
    const opening = openingAt(openings, 0);
    const caller = await brokerCaller(host, opening, 'notes');

    await expect(caller.mcp.tools.query({ server: guardedId })).rejects.toThrow(
      'MCP server guarded failed',
    );
    expect(
      await caller.mcp.callTool.mutate({
        server: workingId,
        tool: 'echo',
        arguments: { text: 'still here' },
      }),
    ).toMatchObject({ content: [{ type: 'text', text: 'still here' }] });
    expect(
      await host.caller.mcp.listForProject({ projectId: 'project-1' }),
    ).toMatchObject([
      { id: workingId, failure: null },
      { id: guardedId, failure: expect.stringContaining('guarded') },
    ]);
    await closeTestSession(host, created);
  },
  30_000,
);

it('carries over neither Project grant nor Secret when the endpoint changes', async () => {
  const { host, openings, secretStore } = await tokenHost();
  const endpoint = await mcpEndpoint({ requireToken: pastedToken });
  const moved = await mcpEndpoint();
  const { serverId } = await signedInServer(host, endpoint);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
  await caller.mcp.tools.query({ server: serverId });

  const changed = await host.caller.mcp.update({
    id: serverId,
    url: moved.url,
  });

  expect(changed).toMatchObject({ url: moved.url, projects: [], signIns: [] });
  expect([...secretStore.entries]).toEqual([]);
  await expect(caller.mcp.tools.query({ server: serverId })).rejects.toThrow(
    'cannot use MCP server',
  );
  expect(moved.requests).toEqual([]);
  await closeTestSession(host, created);
}, 30_000);
