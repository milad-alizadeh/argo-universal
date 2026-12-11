import type { SessionNewInput, SessionStatus } from '@repo/contracts';
import { turn } from '@repo/db/schema';
import type { ScriptedStep } from '@repo/mocks/agent/scripted-types';
import { asc, eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { connectNotificationApp } from '#mocks/notification-app';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

// An async task update as claude-agent-acp writes it to a client that advertises `asyncTasks`.
const asyncTask = (update: Record<string, string>): ScriptedStep => ({
  type: 'raw',
  frame: JSON.stringify({
    jsonrpc: '2.0',
    method: 'session/update',
    params: { sessionId: '$sessionId', update },
  }),
});

const spawned = (asyncTaskId: string, taskType: string): ScriptedStep =>
  asyncTask({
    sessionUpdate: 'async_task_spawned',
    asyncTaskId,
    name: taskType === 'turn' ? 'Claude is working' : 'pnpm test',
    taskType,
  });

const ended = (asyncTaskId: string): ScriptedStep =>
  asyncTask({
    sessionUpdate: 'async_task_state_update',
    asyncTaskId,
    state: 'completed',
  });

const message = (text: string): ScriptedStep => ({
  type: 'update',
  update: {
    sessionUpdate: 'agent_message_chunk',
    messageId: text,
    content: { type: 'text', text },
  },
});

const prompt = (text: string): SessionNewInput => ({
  ...emptySessionInput,
  prompt: [{ type: 'text' as const, text }],
});

// Every status the Session list publishes for the Session, in order, without repeats.
const watchStatuses = (host: Host): SessionStatus[] => {
  const statuses: SessionStatus[] = [];
  const controller = new AbortController();

  void (async (): Promise<void> => {
    const caller = host.createCaller({ signal: controller.signal });

    for await (const update of await caller.session.listUpdates()) {
      if (update.type !== 'changed') continue;
      const { status } = update.session;

      if (statuses.at(-1) !== status) statuses.push(status);
    }
  })().catch(() => {});

  return statuses;
};

const listedStatus = async (
  host: Host,
  sessionId: string,
): Promise<SessionStatus | undefined> =>
  (await host.caller.session.list({ sessionId })).sessions[0]?.status;

// The Session badge: how many Sessions are Unread or wait for input.
const badge = async (host: Host): Promise<number | undefined> => {
  const controller = new AbortController();
  const caller = host.createCaller({ signal: controller.signal });
  const counts = (await caller.session.counts())[Symbol.asyncIterator]();
  const first = await counts.next();

  controller.abort();
  await counts.return?.();

  return first.done ? undefined : first.value.attention;
};

const agentSessionId = 'owned-1';

const bash = 'bash-1';

const autonomousTurn = 'autonomous-turn-1';

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 100));

it('keeps a Session running while its background task runs, and through the Turn Claude starts when it ends', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        {
          steps: [
            message('The suite runs in the background.'),
            spawned(bash, 'shell'),
          ],
        },
      ],
    },
  });

  const app = connectNotificationApp(host.url);
  await app.ready;
  const statuses = watchStatuses(host);
  const { sessionId } = await host.caller.session.new(prompt('Run the suite'));

  await waitForAcpSessionIdle(host, sessionId);
  await settle();

  expect(await listedStatus(host, sessionId)).toBe('running');
  expect(await badge(host)).toBe(0);
  expect(app.notifications).toEqual([]);

  await requireScriptedProcessAt(host.agent.processes).play(
    [
      ended(bash),
      spawned(autonomousTurn, 'turn'),
      message('The suite passed.'),
    ],
    agentSessionId,
  );
  await settle();

  expect(await listedStatus(host, sessionId)).toBe('running');
  expect(await badge(host)).toBe(0);
  expect(app.notifications).toEqual([]);

  await requireScriptedProcessAt(host.agent.processes).play(
    [ended(autonomousTurn)],
    agentSessionId,
  );

  await expect.poll(() => listedStatus(host, sessionId)).toBe('unread');
  await expect.poll(() => app.notifications).toHaveLength(1);
  expect(await badge(host)).toBe(1);
  expect(statuses).toEqual(['running', 'unread']);
});

it('lets a Session go Unread once the grace after its last background task passes with no Turn', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        {
          steps: [
            message('The build runs in the background.'),
            spawned(bash, 'shell'),
          ],
        },
      ],
    },
  });

  const app = connectNotificationApp(host.url);
  await app.ready;
  const statuses = watchStatuses(host);
  const { sessionId } = await host.caller.session.new(prompt('Build it'));

  await waitForAcpSessionIdle(host, sessionId);
  await requireScriptedProcessAt(host.agent.processes).play(
    [ended(bash)],
    agentSessionId,
  );
  await settle();

  expect(await listedStatus(host, sessionId)).toBe('running');
  expect(await badge(host)).toBe(0);
  expect(app.notifications).toEqual([]);

  await expect
    .poll(() => listedStatus(host, sessionId), { timeout: 5000 })
    .toBe('unread');
  await expect.poll(() => app.notifications).toHaveLength(1);
  expect(await badge(host)).toBe(1);
  expect(statuses).toEqual(['running', 'unread']);
});

it('marks a Session running again while Claude continues in a Turn it started itself', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [{ steps: [message('Scheduled the check.')] }],
    },
  });

  const statuses = watchStatuses(host);
  const { sessionId } = await host.caller.session.new(prompt('Check later'));

  await expect.poll(() => listedStatus(host, sessionId)).toBe('unread');

  await requireScriptedProcessAt(host.agent.processes).play(
    [spawned(autonomousTurn, 'turn'), message('Checking now.')],
    agentSessionId,
  );

  await expect.poll(() => listedStatus(host, sessionId)).toBe('running');

  await requireScriptedProcessAt(host.agent.processes).play(
    [ended(autonomousTurn)],
    agentSessionId,
  );

  await expect.poll(() => listedStatus(host, sessionId)).toBe('unread');
  expect(statuses).toEqual(['running', 'unread', 'running', 'unread']);
});

it('sends no done notification for a Turn the queued Prompt follows, only for the last', async () => {
  const firstTurn = Promise.withResolvers<void>();

  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        { steps: [message('First answer')], waitFor: firstTurn.promise },
        { steps: [message('Second answer')] },
      ],
    },
  });

  const app = connectNotificationApp(host.url);
  await app.ready;
  const statuses = watchStatuses(host);
  const { sessionId } = await host.caller.session.new(prompt('First Prompt'));

  await host.caller.session.queue({
    sessionId,
    command: {
      action: 'append',
      prompt: [{ type: 'text', text: 'Next Prompt' }],
    },
  });
  firstTurn.resolve();

  await expect.poll(() => listedStatus(host, sessionId)).toBe('unread');
  await expect.poll(() => app.notifications).toHaveLength(1);
  await settle();

  const turns = host.database
    .select({ id: turn.id })
    .from(turn)
    .where(eq(turn.sessionId, sessionId))
    .orderBy(asc(turn.startedAt))
    .all();

  expect(turns).toHaveLength(2);
  expect(app.notifications).toMatchObject([
    { kind: 'turn_ended', turnId: turns[1]?.id },
  ]);
  expect(statuses).toEqual(['running', 'unread']);
});
