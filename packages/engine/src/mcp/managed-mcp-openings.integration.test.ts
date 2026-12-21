import type {
  McpServerStdio,
  NewSessionRequest,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { sessionMcpServerName } from '@repo/contracts/product-identity';
import { assert, expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { operationCaller, runOperation } from '#mocks/operations';
import { plain } from '#mocks/plain-feed';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';
import { vendorRegistryIds } from '../agents';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type Opening = NewSessionRequest | ResumeSessionRequest;

const named = (request: Opening, name: string): McpServerStdio | undefined =>
  (request.mcpServers ?? []).find(
    (server): server is McpServerStdio =>
      'command' in server && server.name === name,
  );

const argoServers = (request: Opening): string[] =>
  (request.mcpServers ?? [])
    .map(({ name }) => name)
    .filter((name) => name.startsWith('argo-'));

const tokenOf = (server: McpServerStdio): string => {
  const token = server.env.find(({ name }) => name === 'ARGO_TOKEN');

  assert(token);

  return token.value;
};

function brokerIn(request: Opening, name: string): McpServerStdio {
  const server = named(request, name);

  assert(server);

  return server;
}

function requestAt<T extends Opening>(requests: T[], index: number): T {
  const request = requests.at(index);

  assert(request);

  return request;
}

const enabledServer = async (
  host: AcpHost,
  name = 'notes',
): Promise<string> => {
  const endpoint = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name,
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({
    projectId: 'project-1',
    serverId: added.id,
  });

  return added.id;
};

it('makes a server enabled after a Session opened available when it resumes', async () => {
  const openings: NewSessionRequest[] = [];
  const resumes: ResumeSessionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    mcpNetwork: { fetch: await fixtureMcpFetch() },
    responses: {
      'session/new': [{ requests: openings }],
      'session/resume': [{ requests: resumes }],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);

  expect(named(requestAt(openings, 0), 'notes')).toBeUndefined();
  const serverId = await enabledServer(host);

  const events = await plain(
    host.caller.feed.subscribe({ ...created, after: null }),
  );

  requireScriptedProcessAt(host.agent.processes).exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;

  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);

  expect(named(requestAt(resumes, 0), 'notes')).toMatchObject({
    args: ['mcp-broker', serverId],
  });
  expect(argoServers(requestAt(resumes, 0))).toEqual([
    sessionMcpServerName(created.sessionId),
  ]);
}, 30_000);

it('brokers a Project’s servers with Agent access off and gives the Agent no Argo tools', async () => {
  const openings: NewSessionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    mcpNetwork: { fetch: await fixtureMcpFetch() },
    responses: { 'session/new': [{ requests: openings }] },
  });

  await host.caller.agent.setAccess({ enabled: false });
  const serverId = await enabledServer(host);

  const created = await host.caller.session.new(emptySessionInput);
  const opening = requestAt(openings, 0);

  expect(brokerIn(opening, 'notes')).toMatchObject({
    args: ['mcp-broker', serverId],
    env: [
      { name: 'ARGO_HOME', value: host.home },
      { name: 'ARGO_TOKEN', value: expect.any(String) },
    ],
  });
  expect(argoServers(opening)).toEqual([]);
  expect(opening._meta).toBeUndefined();
  expect(
    requireScriptedProcessAt(host.agent.processes).launch.sessionAccess,
  ).toBeUndefined();

  /*
   * The one token Agent access off hands out is the broker's, and it runs no Operation: the Agent cannot read it
   * out of its own MCP configuration and reach what Agent access governs (ADR-0065).
   */
  const broker = await operationCaller(
    host,
    tokenOf(brokerIn(opening, 'notes')),
  );

  await expect(
    runOperation(broker.operations, { id: 'project.list', params: {} }),
  ).rejects.toMatchObject({ data: { code: 'UNAUTHORIZED' } });
  await expect(
    runOperation(broker.operations, {
      id: 'agent.setAccess',
      params: { enabled: true },
    }),
  ).rejects.toMatchObject({ data: { code: 'UNAUTHORIZED' } });
  expect(await host.caller.agent.getAccess()).toEqual({ enabled: false });
  await closeTestSession(host, created);
}, 30_000);

/*
 * pi takes no MCP servers from its Client (ADR-0053), so a Session on it opens without the Project's enabled
 * servers and they are reported against that Agent instead. The Session itself still opens and works.
 */
it('reports a server against an Installed Agent that cannot take MCP servers', async () => {
  const openings: NewSessionRequest[] = [];
  const agent = vendorRegistryIds.pi;

  const host = await startAcpEngine(
    {
      steps: [],
      mcpNetwork: { fetch: await fixtureMcpFetch() },
      responses: { 'session/new': [{ requests: openings }] },
    },
    undefined,
    agent,
  );

  const serverId = await enabledServer(host);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent,
  });

  const opening = requestAt(openings, 0);

  expect(named(opening, 'notes')).toBeUndefined();
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([
    { id: serverId, enabled: true, failure: expect.stringContaining(agent) },
  ]);
  await closeTestSession(host, created);
}, 30_000);
