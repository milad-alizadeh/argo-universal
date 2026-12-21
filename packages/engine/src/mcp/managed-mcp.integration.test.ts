import { join } from 'node:path';
import type {
  McpServerStdio,
  NewSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import type { McpServerRow } from '@repo/contracts/operations';
import { sessionMcpServerName } from '@repo/contracts/product-identity';
import { assert, expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { echoTool, fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { operationCaller, runOperation } from '#mocks/operations';
import { addOtherProject } from '#mocks/session-access';
import { vendorRegistryIds } from '../agents';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type Recorded = { host: AcpHost; openings: NewSessionRequest[] };

const projectList = { id: 'project.list', params: {} } as const;

const project = 'project-1';

const brokeredText = 'through the Server';

const vendorRefusal = 'the vendor refused it';

// What a Project that never enabled a server is told when one of its brokers asks for it.
const notGranted = 'cannot use MCP server';

const brokerRequired = 'broker token is required';

async function mcpHost(agent?: string): Promise<Recorded> {
  const openings: NewSessionRequest[] = [];

  const host = await startAcpEngine(
    {
      steps: [],
      responses: { 'session/new': [{ requests: openings }] },
      mcpNetwork: { fetch: await fixtureMcpFetch() },
    },
    undefined,
    agent,
  );

  return { host, openings };
}

// One HTTPS server the person configured, under the name their Agents will see.
const addServer = (
  host: AcpHost,
  name: string,
  url: string,
): Promise<McpServerRow> => host.caller.mcp.add({ name, kind: 'https', url });

const enabledFor = async (
  host: AcpHost,
  projectId: string,
  serverId: string,
): Promise<void> => {
  await host.caller.mcp.enable({ projectId, serverId });
};

function openingAt(
  openings: NewSessionRequest[],
  index: number,
): NewSessionRequest {
  const request = openings.at(index);

  assert(request);

  return request;
}

const stdioServers = (request: NewSessionRequest): McpServerStdio[] =>
  (request.mcpServers ?? []).filter(
    (server): server is McpServerStdio => 'command' in server,
  );

const managedServers = (request: NewSessionRequest): McpServerStdio[] =>
  stdioServers(request).filter((server) => !server.name.startsWith('argo-'));

const argoServers = (request: NewSessionRequest): McpServerStdio[] =>
  stdioServers(request).filter((server) => server.name.startsWith('argo-'));

function serverNamed(request: NewSessionRequest, name: string): McpServerStdio {
  const server = managedServers(request).find((item) => item.name === name);

  assert(server);

  return server;
}

// Argo's own MCP server for this Session, which carries the Session token every Operation accepts.
function argoServerOf(request: NewSessionRequest): McpServerStdio {
  const server = argoServers(request).at(0);

  assert(server);

  return server;
}

const tokenOf = (server: McpServerStdio): string => {
  const token = server.env.find(({ name }) => name === 'ARGO_TOKEN');

  assert(token);

  return token.value;
};

// The broker's own token, as the broker process would present it over the control connection.
const brokerCaller = (
  host: AcpHost,
  request: NewSessionRequest,
  name: string,
): ReturnType<typeof operationCaller> =>
  operationCaller(host, tokenOf(serverNamed(request, name)));

it('leaves an added MCP server off in every Project until one enables it', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);

  expect(added).toMatchObject({ name: 'notes', projects: [], failure: null });
  expect(
    await host.caller.mcp.listForProject({ projectId: project }),
  ).toMatchObject([{ id: added.id, enabled: false, signInId: null }]);
}, 30_000);

/*
 * Both Agents #2618 names, so neither vendor's opening loses its managed servers. The entry sits beside Argo's own
 * MCP server rather than replacing the list, and carries the Session's broker token, never the Session's own.
 */
it.each([vendorRegistryIds.claude, vendorRegistryIds.codex])(
  'gives an enabled Project a named broker in a %s Session, beside Argo’s own server',
  async (agent) => {
    const { host, openings } = await mcpHost(agent);
    const endpoint = await mcpEndpoint();

    const added = await addServer(host, 'notes', endpoint.url);
    await enabledFor(host, project, added.id);

    const created = await host.caller.session.new({
      ...emptySessionInput,
      agent,
    });

    const opening = openingAt(openings, 0);
    const broker = serverNamed(opening, 'notes');

    expect(broker).toEqual({
      name: 'notes',
      command: join(host.home, 'cli', 'bin', 'argo'),
      args: ['mcp-broker', added.id],
      env: [
        { name: 'ARGO_HOME', value: host.home },
        { name: 'ARGO_TOKEN', value: expect.any(String) },
      ],
    });
    expect(argoServers(opening).map(({ name }) => name)).toEqual([
      sessionMcpServerName(created.sessionId),
    ]);
    expect(tokenOf(broker)).not.toBe(tokenOf(argoServerOf(opening)));
    expect(JSON.stringify(broker)).not.toContain(endpoint.url);
    await closeTestSession(host, created);
  },
  30_000,
);

// The token a broker holds is scoped to brokering: an Agent that reads it out of its own MCP configuration gains no Operation.
it('refuses every Operation to the token a broker holds', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const broker = await brokerCaller(host, opening, 'notes');
  const session = await operationCaller(host, tokenOf(argoServerOf(opening)));

  await expect(
    runOperation(broker.operations, projectList),
  ).rejects.toMatchObject({ data: { code: 'UNAUTHORIZED' } });
  await expect(broker.operations.list.query()).rejects.toMatchObject({
    data: { code: 'UNAUTHORIZED' },
  });
  expect(await runOperation(session.operations, projectList)).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: project })]),
  );
  await closeTestSession(host, created);
}, 30_000);

/*
 * The other half of the same scope: a Session's own token runs Operations, so it must reach no managed server. Only
 * the broker token Argo put in the broker's entry brokers, and nothing it is refused reaches the vendor.
 */
it('brokers nothing for the Session’s own token', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);

  const created = await host.caller.session.new(emptySessionInput);

  const session = await operationCaller(
    host,
    tokenOf(argoServerOf(openingAt(openings, 0))),
  );

  await expect(session.mcp.tools.query({ server: added.id })).rejects.toThrow(
    brokerRequired,
  );
  await expect(
    session.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'as the Session' },
    }),
  ).rejects.toThrow(brokerRequired);
  expect(endpoint.requests).toEqual([]);
  await closeTestSession(host, created);
}, 30_000);

it('answers a brokered tool call for the Session’s own Project and refuses another Project’s broker', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const foreignEndpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  const foreign = await addServer(host, 'ledger', foreignEndpoint.url);
  await enabledFor(host, project, added.id);
  const otherProject = await addOtherProject(host);
  await enabledFor(host, otherProject, foreign.id);

  const created = await host.caller.session.new(emptySessionInput);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
  const outsider = await brokerCaller(host, openingAt(openings, 1), 'ledger');

  expect(await caller.mcp.tools.query({ server: added.id })).toMatchObject({
    name: 'notes',
    tools: [expect.objectContaining({ name: echoTool.name })],
  });
  expect(
    await caller.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: brokeredText },
    }),
  ).toMatchObject({ content: [{ type: 'text', text: brokeredText }] });
  await expect(outsider.mcp.tools.query({ server: added.id })).rejects.toThrow(
    notGranted,
  );
  await expect(
    outsider.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'not mine' },
    }),
  ).rejects.toThrow(notGranted);
  expect(
    managedServers(openingAt(openings, 1)).map(({ name }) => name),
  ).toEqual(['ledger']);
  expect(endpoint.calls).toEqual([
    {
      tool: 'echo',
      arguments: { text: brokeredText },
      authorization: undefined,
    },
  ]);
  expect(foreignEndpoint.calls).toEqual([]);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 30_000);

it.each(['disable', 'remove'] as const)(
  'blocks the next brokered call once the person chooses %s',
  async (change) => {
    const { host, openings } = await mcpHost();
    const endpoint = await mcpEndpoint();

    const added = await addServer(host, 'notes', endpoint.url);
    await enabledFor(host, project, added.id);

    const created = await host.caller.session.new(emptySessionInput);
    const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
    await caller.mcp.tools.query({ server: added.id });

    await (change === 'remove'
      ? host.caller.mcp.remove({ id: added.id })
      : host.caller.mcp.disable({
          projectId: project,
          serverId: added.id,
        }));

    await expect(
      caller.mcp.callTool.mutate({
        server: added.id,
        tool: 'echo',
        arguments: { text: 'after' },
      }),
    ).rejects.toThrow(notGranted);
    expect(endpoint.calls).toEqual([]);
    await closeTestSession(host, created);
  },
  30_000,
);

/*
 * The fixture fetch follows a redirect as a real fetch does, so the client's own `same-origin` policy is the only
 * thing that can refuse this one: with `redirectPolicy: 'follow'` the endpoint elsewhere is reached and answers.
 */
it('refuses an MCP endpoint that redirects to another origin', async () => {
  const { host, openings } = await mcpHost();
  const elsewhere = await mcpEndpoint();
  const moved = await mcpEndpoint({ redirectTo: elsewhere.url });

  const added = await addServer(host, 'moved', moved.url);
  await enabledFor(host, project, added.id);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'moved');

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    'not followed',
  );
  expect(elsewhere.requests).toEqual([]);
  expect(
    await host.caller.mcp.listForProject({ projectId: project }),
  ).toMatchObject([
    { id: added.id, failure: expect.stringContaining('moved') },
  ]);
  await closeTestSession(host, created);
}, 30_000);

it('leaves the Session and its other servers usable when one server fails', async () => {
  const { host, openings } = await mcpHost();
  const working = await mcpEndpoint();

  const added = await addServer(host, 'notes', working.url);
  const broken = await addServer(host, 'broken', 'https://127.0.0.1:1/mcp');

  for (const serverId of [added.id, broken.id])
    await enabledFor(host, project, serverId);

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const caller = await brokerCaller(host, opening, 'notes');

  expect(managedServers(opening).map(({ name }) => name)).toEqual([
    'broken',
    'notes',
  ]);
  await expect(caller.mcp.tools.query({ server: broken.id })).rejects.toThrow(
    'MCP server broken failed',
  );
  expect(
    await caller.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'still here' },
    }),
  ).toMatchObject({ content: [{ type: 'text', text: 'still here' }] });
  await closeTestSession(host, created);
}, 30_000);

// A server that comes back is usable again without reopening the Session: the next call drops the failure it reported.
it('clears a reported failure once the server answers again', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();
  endpoint.refuse(true);

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    'MCP server notes failed',
  );
  expect(
    await host.caller.mcp.listForProject({ projectId: project }),
  ).toMatchObject([
    { id: added.id, failure: expect.stringContaining('notes') },
  ]);

  endpoint.refuse(false);

  expect(await caller.mcp.tools.query({ server: added.id })).toMatchObject({
    name: 'notes',
    tools: [expect.objectContaining({ name: echoTool.name })],
  });
  expect(
    await host.caller.mcp.listForProject({ projectId: project }),
  ).toMatchObject([{ id: added.id, failure: null }]);
  await closeTestSession(host, created);
}, 30_000);

// A tool the vendor itself refuses is the Agent's answer to read, not a server Argo reports as failing.
it('passes a vendor tool’s own error to the Agent without reporting the server as failing', async () => {
  const { host, openings } = await mcpHost();

  const endpoint = await mcpEndpoint({
    answer: () => ({
      isError: true,
      content: [{ type: 'text', text: vendorRefusal }],
    }),
  });

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  expect(
    await caller.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'this' },
    }),
  ).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: vendorRefusal }],
  });
  expect(
    await host.caller.mcp.listForProject({ projectId: project }),
  ).toMatchObject([{ id: added.id, failure: null }]);
  await closeTestSession(host, created);
}, 30_000);

// The person's own control token is not a Session, so it reaches no broker and no endpoint hears from it.
it('brokers nothing for the person’s control token', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);
  const user = await operationCaller(host);

  await expect(user.mcp.tools.query({ server: added.id })).rejects.toThrow(
    brokerRequired,
  );
  await expect(
    user.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'as the person' },
    }),
  ).rejects.toThrow(brokerRequired);
  expect(endpoint.requests).toEqual([]);
}, 30_000);

it('drops every Project grant when the person points a server somewhere else', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const moved = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  await enabledFor(host, project, added.id);

  const enabled = await host.caller.mcp.list();

  expect(enabled).toMatchObject([
    { id: added.id, projects: [{ projectId: project, signInId: null }] },
  ]);
  expect(
    await host.caller.mcp.update({ id: added.id, url: moved.url }),
  ).toMatchObject({ url: moved.url, projects: [] });
}, 30_000);

it('refuses a managed server that takes the name of Argo’s own MCP server', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  await expect(
    host.caller.mcp.add({ name: 'argo', kind: 'https', url: endpoint.url }),
  ).rejects.toThrow('choose another name');
}, 30_000);

// A name is what the Agent sees each server by, so the person is told which name is taken rather than shown SQLite's refusal.
it('refuses a second server that takes a configured server’s name', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const other = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
  const second = await addServer(host, 'ledger', other.url);

  await expect(addServer(host, 'notes', other.url)).rejects.toThrow(
    'An MCP server named notes exists',
  );
  await expect(
    host.caller.mcp.update({ id: second.id, name: 'notes' }),
  ).rejects.toThrow('An MCP server named notes exists');
  /*
   * Two servers added in the same millisecond share a `createdAt`, and the name breaks that tie, so which one
   * `mcp.list` answers first is not this test's subject: it asserts the configured servers as a set.
   */
  expect(
    (await host.caller.mcp.list())
      .map(({ id, name }) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  ).toEqual([
    { id: second.id, name: 'ledger' },
    { id: added.id, name: 'notes' },
  ]);
}, 30_000);

/*
 * ADR-0065 keeps a remote server's Secrets on the Server; brokering over plain http would carry them, and every
 * call Argo makes for a Session, in clear. Argo refuses the endpoint instead of brokering it.
 */
it('refuses a plain http endpoint rather than brokering it in clear', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  await expect(
    host.caller.mcp.add({
      name: 'plain',
      kind: 'https',
      url: 'http://localhost:4000/mcp',
    }),
  ).rejects.toThrow('over HTTPS only');

  const added = await addServer(host, 'notes', endpoint.url);

  await expect(
    host.caller.mcp.update({ id: added.id, url: 'http://localhost:4000/mcp' }),
  ).rejects.toThrow('over HTTPS only');
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: added.id, url: endpoint.url },
  ]);
}, 30_000);
