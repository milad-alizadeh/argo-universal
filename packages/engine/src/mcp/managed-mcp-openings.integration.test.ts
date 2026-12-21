import type {
  McpServerStdio,
  NewSessionRequest,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { assert, expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { plain } from '#mocks/plain-feed';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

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

  expect(named(opening, 'notes')).toMatchObject({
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
  await closeTestSession(host, created);
}, 30_000);

it('reports a server against an Installed Agent that cannot take MCP servers', async () => {
  const host = await startAcpEngine({
    steps: [],
    mcpNetwork: { fetch: await fixtureMcpFetch() },
  });

  const serverId = await enabledServer(host);
  const { mcpServers } = host.engine.getSnapshot().context;

  expect(
    mcpServers.entries({
      sessionId: 'session-1',
      projectId: 'project-1',
      agentId: 'pi',
      cwd: host.home,
      environment: { token: 'token', home: host.home, cliDirectory: host.home },
      takesMcpServers: false,
    }),
  ).toEqual([]);
  expect(mcpServers.failure(serverId)).toContain('pi cannot use');
}, 30_000);
