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

// What a running Session is told of a server it was not given when it opened.
const notGiven = 'was connected after this Session opened';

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

/*
 * Both Agents #2618 names, so neither vendor's opening loses its managed servers. The entry sits beside Argo's own
 * MCP server rather than replacing the list, and carries the Session's broker token, never the Session's own.
 */
it.each([vendorRegistryIds.claude, vendorRegistryIds.codex])(
  'gives a %s Session a named broker, beside Argo’s own server',
  async (agent) => {
    const { host, openings } = await mcpHost(agent);
    const endpoint = await mcpEndpoint();

    const added = await addServer(host, 'notes', endpoint.url);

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

  await addServer(host, 'notes', endpoint.url);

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

// One list for the whole Server (ADR-0065): a Session in any Project is given the same servers and the same sign-ins.
it('answers brokered calls from a Session in every Project', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const added = await addServer(host, 'notes', endpoint.url);
  const otherProject = await addOtherProject(host);
  const created = await host.caller.session.new(emptySessionInput);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  for (const index of [0, 1]) {
    const caller = await brokerCaller(
      host,
      openingAt(openings, index),
      'notes',
    );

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
  }

  expect(endpoint.calls).toHaveLength(2);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 30_000);

/*
 * A broker token proves its Session, and a Session reaches what it was given when it opened: naming another server by
 * its id gains nothing until the Session is resumed and its Agent is told of it.
 */
it('refuses a server the Session was not given when it opened', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const later = await mcpEndpoint();
  await addServer(host, 'notes', endpoint.url);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
  const added = await addServer(host, 'ledger', later.url);

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    notGiven,
  );
  expect(later.requests).toEqual([]);
  await closeTestSession(host, created);
}, 30_000);

it('blocks the next brokered call once the person removes the server', async () => {
  const { host, openings } = await mcpHost();
  const endpoint = await mcpEndpoint();
  const added = await addServer(host, 'notes', endpoint.url);
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');
  await caller.mcp.tools.query({ server: added.id });

  await host.caller.mcp.remove({ id: added.id });

  await expect(
    caller.mcp.callTool.mutate({
      server: added.id,
      tool: 'echo',
      arguments: { text: 'after' },
    }),
  ).rejects.toThrow('This Server has no MCP server');
  expect(endpoint.calls).toEqual([]);
  await closeTestSession(host, created);
}, 30_000);

/*
 * The fixture fetch follows a redirect as a real fetch does, so the client's own `same-origin` policy is the only
 * thing that can refuse this one: with `redirectPolicy: 'follow'` the endpoint elsewhere is reached and answers.
 */
it('refuses an MCP endpoint that redirects to another origin', async () => {
  const { host, openings } = await mcpHost();
  const elsewhere = await mcpEndpoint();
  const moved = await mcpEndpoint({ redirectTo: elsewhere.url });

  const added = await addServer(host, 'moved', moved.url);

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'moved');

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    'not followed',
  );
  expect(elsewhere.requests).toEqual([]);
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: added.id, failure: expect.stringContaining('moved') },
  ]);
  await closeTestSession(host, created);
}, 30_000);

it('leaves the Session and its other servers usable when one server fails', async () => {
  const { host, openings } = await mcpHost();
  const working = await mcpEndpoint();

  const added = await addServer(host, 'notes', working.url);
  const broken = await addServer(host, 'broken', 'https://127.0.0.1:1/mcp');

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

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), 'notes');

  await expect(caller.mcp.tools.query({ server: added.id })).rejects.toThrow(
    'MCP server notes failed',
  );
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: added.id, failure: expect.stringContaining('notes') },
  ]);

  endpoint.refuse(false);

  expect(await caller.mcp.tools.query({ server: added.id })).toMatchObject({
    name: 'notes',
    tools: [expect.objectContaining({ name: echoTool.name })],
  });
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: added.id, failure: null },
  ]);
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
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: added.id, failure: null },
  ]);
  await closeTestSession(host, created);
}, 30_000);

// The person's own control token is not a Session, so it reaches no broker and no endpoint hears from it.
it('brokers nothing for the person’s control token', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  const added = await addServer(host, 'notes', endpoint.url);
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

it('refuses a managed server that takes the name of Argo’s own MCP server', async () => {
  const { host } = await mcpHost();
  const endpoint = await mcpEndpoint();

  await expect(
    host.caller.mcp.add({ name: 'argo', kind: 'https', url: endpoint.url }),
  ).rejects.toThrow('choose another name');

  // The name a well-known server takes when it is connected is kept for it.
  await expect(addServer(host, 'argo-sentry', endpoint.url)).rejects.toThrow(
    'choose another name',
  );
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
