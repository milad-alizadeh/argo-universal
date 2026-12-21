import { join } from 'node:path';
import type {
  McpServerStdio,
  NewSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { assert, expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { echoTool, fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { operationCaller } from '#mocks/operations';
import { addOtherProject } from '#mocks/session-access';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type Recorded = { host: AcpHost; openings: NewSessionRequest[] };

async function mcpHost(): Promise<Recorded> {
  const openings: NewSessionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    responses: { 'session/new': [{ requests: openings }] },
    mcpNetwork: { fetch: await fixtureMcpFetch() },
  });

  return { host, openings };
}

function openingAt(
  openings: NewSessionRequest[],
  index: number,
): NewSessionRequest {
  const request = openings.at(index);

  assert(request);

  return request;
}

const managedServers = (request: NewSessionRequest): McpServerStdio[] =>
  (request.mcpServers ?? []).filter(
    (server): server is McpServerStdio =>
      'command' in server && !server.name.startsWith('argo-'),
  );

function serverNamed(request: NewSessionRequest, name: string): McpServerStdio {
  const server = managedServers(request).find((item) => item.name === name);

  assert(server);

  return server;
}

const tokenOf = (server: McpServerStdio): string => {
  const token = server.env.find(({ name }) => name === 'ARGO_TOKEN');

  assert(token);

  return token.value;
};

// The Session's own token, as the broker process would present it over the control connection.
const brokerCaller = (
  host: AcpHost,
  request: NewSessionRequest,
  name: string,
): ReturnType<typeof operationCaller> =>
  operationCaller(host, tokenOf(serverNamed(request, name)));

it('leaves an added MCP server off in every Project until one enables it', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  expect(added).toMatchObject({ name: 'notes', projects: [], failure: null });
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([{ id: added.id, enabled: false, signInId: null }]);
}, 30_000);

it('gives an enabled Project a named broker for the server, carrying no credential', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({
    projectId: 'project-1',
    serverId: added.id,
  });

  const created = await host.caller.session.new(emptySessionInput);
  const broker = serverNamed(openingAt(openings, 0), 'notes');

  expect(broker).toEqual({
    name: 'notes',
    command: join(host.home, 'cli', 'bin', 'argo'),
    args: ['mcp-broker', added.id],
    env: [
      { name: 'ARGO_HOME', value: host.home },
      { name: 'ARGO_TOKEN', value: expect.any(String) },
    ],
  });
  expect(JSON.stringify(broker)).not.toContain(endpoint.url);
  await closeTestSession(host, created);
}, 30_000);

it("answers a brokered tool call for the Session's own Project and refuses another's", async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId: added.id });
  const otherProject = await addOtherProject(host);

  const created = await host.caller.session.new(emptySessionInput);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  expect(await caller.mcp.tools.query({ server: added.id })).toMatchObject({
    name: 'notes',
    tools: [expect.objectContaining({ name: echoTool.name })],
  });
  expect(
    await caller.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'through the Server' },
    }),
  ).toMatchObject({ content: [{ type: 'text', text: 'through the Server' }] });
  expect(managedServers(openingAt(openings, 1))).toEqual([]);
  expect(endpoint.calls).toMatchObject([{ tool: 'echo' }]);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 30_000);

it.each(['disable', 'remove'] as const)(
  'blocks the next brokered call once the person chooses %s',
  async (change) => {
    const { host, openings } = await mcpHost();
    const endpoint = await mcpEndpoint();

    const added = await host.caller.mcp.add({
      name: 'notes',
      kind: 'https',
      url: endpoint.url,
    });

    await host.caller.mcp.enable({
      projectId: 'project-1',
      serverId: added.id,
    });

    const created = await host.caller.session.new(emptySessionInput);
    const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
    await caller.mcp.tools.query({ server: added.id });

    await (change === 'remove'
      ? host.caller.mcp.remove({ id: added.id })
      : host.caller.mcp.disable({
          projectId: 'project-1',
          serverId: added.id,
        }));

    await expect(
      caller.mcp.callTool.mutate({
        server: added.id,
        tool: 'echo',
        arguments: { text: 'after' },
      }),
    ).rejects.toThrow('cannot use MCP server');
    expect(endpoint.calls).toEqual([]);
    await closeTestSession(host, created);
  },
  30_000,
);

it('refuses an MCP endpoint that redirects to another origin', async () => {
  const { host, openings } = await mcpHost();
  const elsewhere = await mcpEndpoint();
  const moved = await mcpEndpoint({ redirectTo: elsewhere.url });

  const added = await host.caller.mcp.add({
    name: 'moved',
    kind: 'https',
    url: moved.url,
  });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId: added.id });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'moved');

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    'not followed',
  );
  expect(elsewhere.calls).toEqual([]);
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([
    { id: added.id, failure: expect.stringContaining('moved') },
  ]);
  await closeTestSession(host, created);
}, 30_000);

it('leaves the Session and its other servers usable when one server fails', async () => {
  const { host, openings } = await mcpHost();
  const working = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: working.url,
  });

  const broken = await host.caller.mcp.add({
    name: 'broken',
    kind: 'https',
    url: 'https://127.0.0.1:1/mcp',
  });

  for (const serverId of [added.id, broken.id])
    await host.caller.mcp.enable({ projectId: 'project-1', serverId });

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

it('drops every Project grant when the person points a server somewhere else', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const moved = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId: added.id });

  const enabled = await host.caller.mcp.list();

  expect(enabled).toMatchObject([
    { id: added.id, projects: [{ projectId: 'project-1', signInId: null }] },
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
