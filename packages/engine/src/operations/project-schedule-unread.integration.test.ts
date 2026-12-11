import type { PromptRequest } from '@agentclientprotocol/sdk/unstable';
import type { SessionCounts, SessionInfo } from '@repo/contracts';
import type { ScriptedStep } from '@repo/mocks/agent/scripted-scenario';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

const answer: ScriptedStep = {
  type: 'update',
  update: {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'The build passed.' },
  },
};

// Every count the badges are drawn from, from before the Schedule exists.
async function recordCounts(host: Host): Promise<SessionCounts[]> {
  const controller = new AbortController();
  onTestFinished((): void => controller.abort());

  const counts = await host
    .createCaller({ signal: controller.signal })
    .session.counts();

  const seen: SessionCounts[] = [];

  void (async (): Promise<void> => {
    for await (const value of counts) seen.push(value);
  })().catch((): void => undefined);

  await expect.poll(() => seen.length).toBeGreaterThan(0);

  return seen;
}

it('marks a task Schedule Session Unread when a run ends, never when the Schedule is saved', async (): Promise<void> => {
  const instructions = 'Review the build';
  const received: PromptRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        { prompt: instructions, requests: received, steps: [answer] },
      ],
    },
  });

  const { project, session } = host.caller;

  const counts = await recordCounts(host);

  const schedule = await project.scheduleCreate({
    projectId: 'project-1',
    agent: 'mock',
    instructions,
    cadence: { type: 'interval' as const, intervalSeconds: 3600 },
  });

  // Scheduled reads a task's status from its own Session, listed with the Sessions it started.
  const listed = async (): Promise<SessionInfo[]> =>
    (await session.list({ taskSessions: 'tasks' })).sessions;

  expect(await listed()).toMatchObject([
    { sessionId: schedule.sessionId, status: 'idle' },
  ]);
  expect((await session.list({ taskSessions: 'exclude' })).sessions).toEqual(
    [],
  );
  // The save never reached a badge, not even between its writes.
  expect(counts.map(({ attention }) => attention)).not.toContain(1);

  await project.scheduleRunNow({
    projectId: schedule.projectId,
    id: schedule.id,
  });
  await expect.poll(() => received.length).toBe(1);
  await waitForAcpSessionIdle(host, schedule.sessionId);

  expect(await listed()).toMatchObject([
    { sessionId: schedule.sessionId, status: 'unread' },
  ]);
  // Scheduled lists the task Session, so its badge counts it, not the Sessions one.
  await expect
    .poll(() => counts.at(-1))
    .toMatchObject({ attention: 1, scheduledAttention: 1 });

  const { maxRevision } = await session.get({ sessionId: schedule.sessionId });
  await session.markSeen({
    sessionId: schedule.sessionId,
    revision: maxRevision,
  });

  await expect
    .poll(() => counts.at(-1))
    .toMatchObject({ attention: 0, scheduledAttention: 0 });
}, 30_000);

it('marks a Session Unread when its own Schedule runs after it was seen', async (): Promise<void> => {
  const text = 'Check the build';
  const received: PromptRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        { prompt: 'Start' },
        { prompt: text, requests: received, steps: [answer] },
      ],
    },
  });

  const { session } = host.caller;

  const { sessionId } = await session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Start' }],
  });

  await waitForAcpSessionIdle(host, sessionId);

  const seen = await session.get({ sessionId });
  await session.markSeen({ sessionId, revision: seen.maxRevision });

  const counts = await recordCounts(host);
  expect(counts.at(-1)?.attention).toBe(0);

  await session.schedulePrompt({
    sessionId,
    intervalSeconds: 1,
    prompt: [{ type: 'text', text }],
  });
  await expect.poll(() => received.length, { timeout: 8000 }).toBe(1);
  await waitForAcpSessionIdle(host, sessionId);

  expect(
    (await session.list({ taskSessions: 'exclude' })).sessions,
  ).toMatchObject([{ sessionId, status: 'unread' }]);
  // A Schedule made inside a Session leaves it in Sessions, so Scheduled never counts it.
  await expect
    .poll(() => counts.at(-1))
    .toMatchObject({ attention: 1, scheduledAttention: 0 });
}, 30_000);
