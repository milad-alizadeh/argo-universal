import { RequestError } from '@agentclientprotocol/sdk/unstable';
import { argoInstructionsMarkdown } from '@repo/contracts/agents/argo-instructions';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { connectAsDevice } from '#mocks/engine-channel';
import { plain } from '#mocks/plain-feed';
import {
  requireScriptedProcessAt,
  type ScriptedProcess,
} from '#mocks/scripted-agent';

const newSession = 'session/new';

const takesSystemPrompt = {
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: true,
    sessionCapabilities: { close: {}, resume: {}, systemPrompt: {} },
  },
};

// The test Engine's Server Device is the computer the tests run on: a Mac locally, Linux on CI.
const serverKind =
  process.platform === 'darwin'
    ? { long: 'a Mac', short: 'Mac' }
    : { long: 'a Linux computer', short: 'computer' };

// What the test Engine's own App start says, after the Argo instructions.
const fromServerDevice = (serverName: string): string =>
  `## Devices\n\nArgo's Server runs on "${serverName}", ${serverKind.long}. The person started this Session on that same ${serverKind.short}. That is where the Session started; the person may move to another Device later.`;

const systemPromptOf = (text: string): z.infer<typeof SystemPrompt> => ({
  mode: 'append',
  content: [{ type: 'text', text }],
});

const argoSystemPrompt = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
  instructions = argoInstructionsMarkdown(),
): Promise<z.infer<typeof SystemPrompt>> =>
  systemPromptOf(
    `${instructions}\n\n${fromServerDevice((await host.caller.system.info()).name)}`,
  );

const SystemPrompt = z.object({
  mode: z.string(),
  content: z.array(z.object({ type: z.string(), text: z.string() })),
});

const SentOpening = z.object({
  method: z.string(),
  params: z.object({
    systemPrompt: SystemPrompt.optional(),
    _meta: z.object({ rules: z.string().optional() }).loose().optional(),
  }),
});

type SentParams = z.infer<typeof SentOpening>['params'];

// The scripted Agent parses with an SDK that drops `systemPrompt`, so read the request as it crossed the wire.
async function sentOpening(
  process: ScriptedProcess,
  method: string,
): Promise<SentParams> {
  const sent = SentOpening.safeParse(await process.receive());

  if (sent.success && sent.data.method === method) return sent.data.params;

  return sentOpening(process, method);
}

const sentSystemPrompt = async (
  process: ScriptedProcess,
  method: string,
): Promise<z.infer<typeof SystemPrompt> | undefined> =>
  (await sentOpening(process, method)).systemPrompt;

const startHost = (
  initialization?: typeof takesSystemPrompt | typeof takesNoSystemPrompt,
  agentId?: string,
): ReturnType<typeof startAcpEngine> =>
  startAcpEngine(
    {
      steps: [],
      responses: initialization
        ? { initialize: [{ result: initialization }] }
        : {},
    },
    undefined,
    agentId,
  );

// Grok Build's initialize: resume and load, but no systemPrompt.
const takesNoSystemPrompt = {
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: true,
    sessionCapabilities: { close: {}, resume: {} },
  },
};

const grokBuild = 'grok-build';

const argoRules = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
): Promise<string | undefined> =>
  (await argoSystemPrompt(host)).content[0]?.text;

const firstProcess = (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
): ScriptedProcess => requireScriptedProcessAt(host.agent.processes);

it('appends the Argo instructions to the system prompt of an Agent that takes one', async () => {
  const host = await startHost(takesSystemPrompt);
  const created = await host.caller.session.new(emptySessionInput);

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toEqual(await argoSystemPrompt(host));

  await closeTestSession(host, created);
}, 30_000);

it('tells the Agent which paired Device the person started the Session from', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: { initialize: [{ result: takesSystemPrompt }] },
  });

  const phone = await connectAsDevice(host, {
    ticket: (await host.caller.pairing.mint()).invite.ticket,
    name: "Milad's iPhone",
    platform: 'ios',
  });

  const { name } = await host.caller.system.info();

  const created = await phone.caller.session.new.mutate(emptySessionInput);

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toEqual(
    systemPromptOf(
      `${argoInstructionsMarkdown()}\n\n## Devices\n\nArgo's Server runs on "${name}", ${serverKind.long}. The person started this Session from "Milad's iPhone", an iPhone or iPad, not from the Server's computer. That is where the Session started; the person may move to another Device later.`,
    ),
  );

  await closeTestSession(host, created);
}, 30_000);

it('sends no system prompt to an Agent that does not take one', async () => {
  const host = await startHost();
  const created = await host.caller.session.new(emptySessionInput);

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toBeUndefined();

  await closeTestSession(host, created);
}, 30_000);

it('sends no system prompt when Agent access is disabled', async () => {
  const host = await startHost(takesSystemPrompt);

  await host.caller.agent.setAccess({ enabled: false });

  const created = await host.caller.session.new(emptySessionInput);

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toBeUndefined();

  await closeTestSession(host, created);
}, 30_000);

it('leaves the Todo list out of the system prompt when the person turned the Todo list off', async () => {
  const host = await startHost(takesSystemPrompt);

  await host.caller.agent.setTodoList({ enabled: false });

  const created = await host.caller.session.new(emptySessionInput);

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toEqual(
    await argoSystemPrompt(host, argoInstructionsMarkdown({ todoList: false })),
  );

  await closeTestSession(host, created);
}, 30_000);

it('appends the Argo instructions again when a Session resumes on a new process', async () => {
  const host = await startHost(takesSystemPrompt);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);

  const events = await plain(
    host.caller.feed.subscribe({ ...created, after: null }),
  );

  firstProcess(host).exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);

  await expect(
    sentSystemPrompt(
      requireScriptedProcessAt(host.agent.processes, 1),
      'session/resume',
    ),
  ).resolves.toEqual(await argoSystemPrompt(host));
}, 30_000);

it("tells a Schedule's Agent that no person's Device started its Session", async () => {
  const host = await startHost(takesSystemPrompt);
  const { name } = await host.caller.system.info();

  const schedule = await host.caller.project.scheduleCreate({
    projectId: emptySessionInput.projectId,
    agent: emptySessionInput.agent,
    instructions: 'Review the build',
    cadence: { type: 'interval', intervalSeconds: 3600 },
  });

  await host.caller.project.scheduleRunNow({
    projectId: schedule.projectId,
    id: schedule.id,
  });

  await expect(
    sentSystemPrompt(firstProcess(host), newSession),
  ).resolves.toEqual(
    systemPromptOf(
      `${argoInstructionsMarkdown()}\n\n## Devices\n\nArgo's Server runs on "${name}", ${serverKind.long}. A Schedule started this Session, so no person's Device started it.`,
    ),
  );
}, 30_000);

it('sends the Argo instructions to Grok Build as session rules, which it appends to its system prompt', async () => {
  const host = await startHost(takesNoSystemPrompt, grokBuild);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: grokBuild,
  });

  const sent = await sentOpening(firstProcess(host), newSession);

  expect(sent.systemPrompt).toBeUndefined();
  expect(sent._meta?.rules).toBe(await argoRules(host));

  await closeTestSession(host, created);
}, 30_000);

it('sends no session rules when Grok Build resumes a Session, as it keeps the rules it started with', async () => {
  const host = await startHost(takesNoSystemPrompt, grokBuild);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: grokBuild,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);

  const events = await plain(
    host.caller.feed.subscribe({ ...created, after: null }),
  );

  firstProcess(host).exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);

  const resumed = await sentOpening(
    requireScriptedProcessAt(host.agent.processes, 1),
    'session/resume',
  );

  expect(resumed.systemPrompt).toBeUndefined();
  expect(resumed._meta?.rules).toBeUndefined();
}, 30_000);

it('sends no session rules to another Agent that takes no system prompt', async () => {
  const host = await startHost(takesNoSystemPrompt);
  const created = await host.caller.session.new(emptySessionInput);

  await expect(
    sentOpening(firstProcess(host), newSession),
  ).resolves.not.toHaveProperty('_meta.rules');

  await closeTestSession(host, created);
}, 30_000);

const cursor = 'cursor';

const SentPrompt = z.object({
  method: z.literal('session/prompt'),
  params: z.object({
    prompt: z.array(z.object({ type: z.string(), text: z.string() })),
  }),
});

// The prompt blocks of the next `session/prompt` the Engine sent, as they crossed the wire.
async function sentPrompt(
  process: ScriptedProcess,
): Promise<z.infer<typeof SentPrompt>['params']['prompt']> {
  const sent = SentPrompt.safeParse(await process.receive());

  if (sent.success) return sent.data.params.prompt;

  return sentPrompt(process);
}

// Cursor's own block: the Argo instructions and the Devices section, marked as Argo's.
const cursorInstructions = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
): Promise<string> =>
  `<argo-instructions>\nArgo's instructions for this Session. They come from Argo, not from the person.\n\n${await argoRules(host)}\n</argo-instructions>`;

it("appends the Argo instructions to a Cursor Session's first prompt, after the person's own words", async () => {
  const host = await startHost(takesNoSystemPrompt, cursor);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: cursor,
    prompt: [{ type: 'text', text: '/code-review main' }],
  });

  await expect(sentPrompt(firstProcess(host))).resolves.toEqual([
    { type: 'text', text: '/code-review main' },
    { type: 'text', text: await cursorInstructions(host) },
  ]);

  await closeTestSession(host, created);
}, 30_000);

it("sends a Cursor Session's later prompts as written, and keeps no rules or system prompt", async () => {
  const host = await startHost(takesNoSystemPrompt, cursor);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: cursor,
    prompt: [{ type: 'text', text: 'First' }],
  });

  const process = firstProcess(host);
  const opening = await sentOpening(process, newSession);

  expect(opening.systemPrompt).toBeUndefined();
  expect(opening._meta?.rules).toBeUndefined();
  await sentPrompt(process);
  await waitForAcpSessionIdle(host, created.sessionId);

  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });

  await expect(sentPrompt(process)).resolves.toEqual([
    { type: 'text', text: 'Again' },
  ]);

  await closeTestSession(host, created);
}, 30_000);

it('adds no Argo instructions to the prompt of an Agent that takes no system prompt but is not Cursor', async () => {
  const host = await startHost(takesNoSystemPrompt);

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await expect(sentPrompt(firstProcess(host))).resolves.toEqual([
    { type: 'text', text: 'First' },
  ]);

  await closeTestSession(host, created);
}, 30_000);

it('keeps the Argo instructions for the next prompt when Cursor fails the first one', async () => {
  const host = await startAcpEngine(
    {
      steps: [],
      responses: {
        initialize: [{ result: takesNoSystemPrompt }],
        'session/prompt': [
          { error: RequestError.internalError().toErrorResponse() },
        ],
      },
    },
    undefined,
    cursor,
  );

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: cursor,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });

  const process = firstProcess(host);

  await sentPrompt(process);

  await expect(sentPrompt(process)).resolves.toEqual([
    { type: 'text', text: 'Again' },
    { type: 'text', text: await cursorInstructions(host) },
  ]);

  await closeTestSession(host, created);
}, 30_000);
