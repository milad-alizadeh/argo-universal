import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  McpServerStdio,
  NewSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { pollUntil, stopLimitMs } from '@repo/process';
import { shellEnvironment } from '@repo/process/login-environment';
import { assert, expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { operationCaller } from '#mocks/operations';
import { addOtherProject } from '#mocks/session-access';
import { processIsRunning } from '#mocks/shell-process';
import { mcpSecretService } from './mcp-secrets';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

// The one variable name the fixture command reports, which a Secret is kept and cleared under.
const fixtureValue = 'FIXTURE_VALUE';

// What the person sets behind that name, which only the process may ever see.
const vendorKey = 'the-vendor-key';

const commandEntry = fileURLToPath(
  new URL('../../mocks/mcp-command-fixture.mjs', import.meta.url),
);

// What the fixture's one tool answers, so a test can tell one process from another.
const Report = z.strictObject({
  cwd: z.string(),
  pid: z.number(),
  descendant: z.number(),
  value: z.string().nullable(),
  other: z.string().nullable(),
  token: z.string().nullable(),
  home: z.string().nullable(),
  calls: z.number(),
});

type Report = z.infer<typeof Report>;

type Recorded = {
  host: AcpHost;
  openings: NewSessionRequest[];
  secrets: MemorySecretStore;
};

async function recordedHost(): Promise<Recorded> {
  const openings: NewSessionRequest[] = [];
  const secrets = new MemorySecretStore();

  const host = await startAcpEngine({
    steps: [],
    secretStore: secrets,
    responses: { 'session/new': [{ requests: openings }] },
  });

  return { host, openings, secrets };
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
    (item): item is McpServerStdio => 'command' in item && item.name === name,
  );

  assert(server);

  return server;
}

// The Session's broker-scoped token, as its broker process presents it over the control connection.
const brokerCaller = (
  host: AcpHost,
  request: NewSessionRequest,
  name = 'local',
): ReturnType<typeof operationCaller> => {
  const token = serverNamed(request, name).env.find(
    ({ name: variable }) => variable === 'ARGO_TOKEN',
  );

  assert(token);

  return operationCaller(host, token.value);
};

const addCommandServer = async (
  host: AcpHost,
  options: { name?: string; env?: string[]; command?: string } = {},
): Promise<string> => {
  const added = await host.caller.mcp.add({
    name: options.name ?? 'local',
    kind: 'command',
    command: options.command ?? process.execPath,
    args: options.command ? [] : [commandEntry],
    env: options.env ?? [],
  });

  return added.id;
};

const reportFrom = async (
  caller: Awaited<ReturnType<typeof operationCaller>>,
  serverId: string,
): Promise<Report> => {
  const result = await caller.mcp.callTool.mutate({
    server: serverId,
    tool: 'report',
  });

  const [block] = z
    .strictObject({
      content: z.array(
        z.strictObject({ type: z.literal('text'), text: z.string() }),
      ),
    })
    .parse(result).content;

  assert(block);

  return Report.parse(JSON.parse(block.text));
};

it("starts a Session's own process in its Checkout with the configured environment", async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host);

  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const caller = await brokerCaller(host, opening);

  const tools = await caller.mcp.tools.query({ server: serverId });

  expect(tools).toMatchObject({
    name: 'local',
    tools: [expect.objectContaining({ name: 'report' })],
  });
  expect(await reportFrom(caller, serverId)).toMatchObject({
    cwd: realpathSync(opening.cwd),
  });
  await closeTestSession(host, created);
}, 30_000);

/*
 * What the Agent is handed for a local command, exactly: where this Server is and the Session's own broker token,
 * and nothing else. The variable names are part of the command the person approved and their values are Secrets
 * this Server keeps, so neither may ride along in the entry — the Agent reaches the server through the broker or
 * not at all (#2620, ADR-0065).
 */
it('hands the Agent a broker entry carrying none of the command’s configured environment', async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host, { env: [fixtureValue] });

  await host.caller.mcp.setSecret({
    id: serverId,
    name: fixtureValue,
    value: 'given',
  });
  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const entry = serverNamed(opening, 'local');

  expect(entry).toEqual({
    name: 'local',
    command: join(host.home, 'cli', 'bin', 'argo'),
    args: ['mcp-broker', serverId],
    env: [
      { name: 'ARGO_HOME', value: host.home },
      { name: 'ARGO_TOKEN', value: expect.any(String) },
    ],
  });

  // Not the value, and not the name it is kept under either: the entry says nothing about what the command is given.
  expect(JSON.stringify(entry)).not.toContain('given');
  expect(JSON.stringify(entry)).not.toContain(fixtureValue);
  expect(JSON.stringify(entry)).not.toContain(commandEntry);
  await closeTestSession(host, created);
}, 30_000);

it('gives the process the environment values the person set for it', async () => {
  const { host, openings } = await recordedHost();

  const serverId = await addCommandServer(host, {
    env: [fixtureValue, 'FIXTURE_OTHER'],
  });

  await host.caller.mcp.setSecret({
    id: serverId,
    name: fixtureValue,
    value: 'given',
  });
  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  // A name with no Secret is left out, so a command that needs no credentials runs with no MCP sign-in at all.
  expect(await reportFrom(caller, serverId)).toMatchObject({
    value: 'given',
    other: null,
  });
  await closeTestSession(host, created);
}, 30_000);

/*
 * A local MCP command is not an Argo caller: whatever the login shell printed, it is given neither the Session's
 * token nor where this Server keeps its data. The Server is started from an environment that carries both, as a
 * Server launched from a Session's own terminal is, so their absence in the process is the two deletes rather than
 * the names never having been there (#2620, and the #1696 loopback door `login-environment` leaves open when a
 * login shell times out and this process's environment is used instead).
 */
it('keeps Argo’s own token and home out of the process, having had both itself', async () => {
  vi.stubEnv('ARGO_TOKEN', 'the-session-own-token');
  vi.stubEnv('ARGO_HOME', '/the/session/argo/home');
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host, { env: [fixtureValue] });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const caller = await brokerCaller(host, opening);

  expect(await reportFrom(caller, serverId)).toMatchObject({
    token: null,
    home: null,
    value: null,
  });

  /*
   * The same environment the process was laid over, read from the same cache: it carried both names, so the nulls
   * above are the deletes doing their work and this test can fail.
   */
  expect(await shellEnvironment(opening.cwd)).toMatchObject({
    ARGO_TOKEN: 'the-session-own-token',
    ARGO_HOME: '/the/session/argo/home',
  });
  await closeTestSession(host, created);
}, 30_000);

it('runs a separate process, with its own state, for each Project using the same command', async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host);
  const otherProject = await addOtherProject(host);

  for (const projectId of ['project-1', otherProject])
    await host.caller.mcp.enable({ projectId, serverId });

  const created = await host.caller.session.new(emptySessionInput);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  const here = await brokerCaller(host, openingAt(openings, 0));
  const there = await brokerCaller(host, openingAt(openings, 1));

  await reportFrom(here, serverId);
  const second = await reportFrom(here, serverId);
  const other = await reportFrom(there, serverId);

  expect(second.calls).toEqual(2);
  expect(other.calls).toEqual(1);
  expect(other.pid).not.toEqual(second.pid);
  expect(other.cwd).not.toEqual(second.cwd);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 30_000);

it("stops the Session's process and its descendants when its access ends", async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host);

  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));
  const running = await reportFrom(caller, serverId);

  expect(processIsRunning(running.pid)).toBe(true);
  await closeTestSession(host, created);

  await pollUntil(
    () =>
      [running.pid, running.descendant].every(
        (pid) => !processIsRunning(pid),
      ) || undefined,
    'the Session’s MCP process and its descendant to be gone',
    stopLimitMs,
  );
  await expect(
    caller.mcp.callTool.mutate({ server: serverId, tool: 'report' }),
  ).rejects.toThrow('token is required');
}, 30_000);

it('leaves the Session and its other servers usable when a command cannot start', async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host);

  const brokenId = await addCommandServer(host, {
    name: 'broken',
    command: '/nonexistent/argo-mcp-server',
  });

  for (const id of [serverId, brokenId])
    await host.caller.mcp.enable({ projectId: 'project-1', serverId: id });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await expect(caller.mcp.tools.query({ server: brokenId })).rejects.toThrow(
    'MCP server broken failed',
  );
  expect(await reportFrom(caller, serverId)).toMatchObject({ calls: 1 });

  const listed = await host.caller.mcp.listForProject({
    projectId: 'project-1',
  });

  expect(listed.map(({ id, failure }) => [id, failure])).toEqual(
    expect.arrayContaining([
      [serverId, null],
      [brokenId, expect.stringContaining('ENOENT')],
    ]),
  );
  await closeTestSession(host, created);
}, 30_000);

it('drops the grants, the Secrets and the running process when the command changes', async () => {
  const { host, openings, secrets } = await recordedHost();
  const serverId = await addCommandServer(host, { env: [fixtureValue] });
  const account = `${serverId}/FIXTURE_VALUE`;

  await host.caller.mcp.setSecret({
    id: serverId,
    name: fixtureValue,
    value: 'given',
  });
  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));
  const running = await reportFrom(caller, serverId);

  const changed = await host.caller.mcp.update({
    id: serverId,
    command: process.execPath,
    args: [commandEntry, 'again'],
  });

  expect(changed.projects).toEqual([]);
  expect(await secrets.get(mcpSecretService, account)).toBeNull();
  await pollUntil(
    () => !processIsRunning(running.pid) || undefined,
    'the replaced server’s process to be gone',
    stopLimitMs,
  );
  await expect(
    caller.mcp.callTool.mutate({ server: serverId, tool: 'report' }),
  ).rejects.toThrow('cannot use MCP server');
  await closeTestSession(host, created);
}, 30_000);

/*
 * A refusal drops only the calling Session's own process. Another Project working on the same command keeps the
 * process it already started, with the state that process holds: the fixture's pid and its per-process call count
 * both carry on, which a restarted process could not report (#2620).
 */
it("leaves another Project's process running when a refused call drops the caller's own", async () => {
  const { host, openings } = await recordedHost();
  const serverId = await addCommandServer(host);
  const otherProject = await addOtherProject(host);

  for (const projectId of ['project-1', otherProject])
    await host.caller.mcp.enable({ projectId, serverId });

  const created = await host.caller.session.new(emptySessionInput);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  const refused = await brokerCaller(host, openingAt(openings, 0));
  const surviving = await brokerCaller(host, openingAt(openings, 1));

  const started = await reportFrom(refused, serverId);
  const kept = await reportFrom(surviving, serverId);

  expect(kept.pid).not.toEqual(started.pid);

  await host.caller.mcp.disable({ projectId: 'project-1', serverId });

  await expect(
    refused.mcp.callTool.mutate({ server: serverId, tool: 'report' }),
  ).rejects.toThrow('cannot use MCP server');

  // The refused Project's own process goes with its grant, so nothing of it is left running.
  await pollUntil(
    () =>
      [started.pid, started.descendant].every(
        (pid) => !processIsRunning(pid),
      ) || undefined,
    'the refused Project’s MCP process and its descendant to be gone',
    stopLimitMs,
  );

  // The other Project is answered by the same process it started, whose count continues rather than resetting.
  const again = await reportFrom(surviving, serverId);

  expect(again.pid).toEqual(kept.pid);
  expect(again.descendant).toEqual(kept.descendant);
  expect([kept.calls, again.calls]).toEqual([1, 2]);
  expect(processIsRunning(kept.pid)).toBe(true);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 30_000);

/*
 * Setting the value behind a variable name is the person's own action (ADR-0065): nothing else could write one, so
 * a local command that needs a credential could be configured and never given it. The value reaches the process
 * and nothing else — not the answer, not the entry, and not a Project's or a Session's read of the server (#2620,
 * ADR-0051).
 */
it('gives the command a Secret the person set, and answers nobody its value', async () => {
  const { host, openings, secrets } = await recordedHost();

  const serverId = await addCommandServer(host, {
    env: [fixtureValue, 'FIXTURE_OTHER'],
  });

  const answered = await host.caller.mcp.setSecret({
    id: serverId,
    name: fixtureValue,
    value: vendorKey,
  });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  expect(await reportFrom(caller, serverId)).toMatchObject({
    value: vendorKey,
    other: null,
  });

  // It is kept where Secrets live, under this server's own name for it, and said nowhere else.
  expect(await secrets.get(mcpSecretService, `${serverId}/FIXTURE_VALUE`)).toBe(
    vendorKey,
  );
  expect(JSON.stringify(answered)).not.toContain(vendorKey);
  expect(
    JSON.stringify(
      await host.caller.mcp.listForProject({ projectId: 'project-1' }),
    ),
  ).not.toContain(vendorKey);
  expect(JSON.stringify(openingAt(openings, 0))).not.toContain(vendorKey);
  await closeTestSession(host, created);
}, 30_000);

/*
 * Clearing it leaves no empty value behind: the command runs as one that was never given it, and the Secret is gone
 * from this computer rather than kept as an empty string.
 */
it('clears a Secret the person set, and starts the next process without it', async () => {
  const { host, openings, secrets } = await recordedHost();
  const serverId = await addCommandServer(host, { env: [fixtureValue] });

  await host.caller.mcp.setSecret({
    id: serverId,
    name: fixtureValue,
    value: vendorKey,
  });
  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  expect(await reportFrom(caller, serverId)).toMatchObject({
    value: vendorKey,
  });

  await host.caller.mcp.setSecret({ id: serverId, name: fixtureValue });

  expect(await reportFrom(caller, serverId)).toMatchObject({ value: null });
  expect(
    await secrets.get(mcpSecretService, `${serverId}/FIXTURE_VALUE`),
  ).toBeNull();
  await closeTestSession(host, created);
}, 30_000);

// A value kept under a name the command is never given would sit on this computer unread and unaccounted for.
it('refuses a name the server was not configured with', async () => {
  const { host, secrets } = await recordedHost();
  const serverId = await addCommandServer(host, { env: [fixtureValue] });

  await expect(
    host.caller.mcp.setSecret({
      id: serverId,
      name: 'FIXTURE_OTHER',
      value: 'nowhere',
    }),
  ).rejects.toThrow('not configured with an environment variable named');
  expect([...secrets.entries]).toEqual([]);
}, 30_000);
