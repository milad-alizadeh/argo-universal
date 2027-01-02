import type { PromptRequest } from '@agentclientprotocol/sdk/unstable';
import { expect, it, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { runOperation } from '#mocks/operations';
import { delegationJourney } from '#mocks/session-delegation';

const fiveMinutes = 300;

const fifteenMinutes = 900;

const text = 'Check the started Sessions';

const promptOf = (value: string): { type: 'text'; text: string }[] => [
  { type: 'text', text: value },
];

it('changes 5 minutes to 15 on the one existing Schedule when an Agent edits it', async () => {
  const journey = await delegationJourney();
  const { sessionId, caller } = journey.caller;
  const { session } = journey.host.caller;

  const original = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    prompt: promptOf(text),
  });

  const operation = {
    id: 'session.manageSchedule' as const,
    params: {
      sessionId,
      id: original.id,
      action: 'edit',
      intervalSeconds: fifteenMinutes,
    },
  };

  const before = Date.now();
  await runOperation(caller.operations, operation);

  const list = await session.listSchedules({ sessionId });
  expect(list).toEqual([
    {
      ...original,
      intervalSeconds: fifteenMinutes,
      nextAt: expect.any(Number),
    },
  ]);
  expect(list[0]?.nextAt).toBeGreaterThanOrEqual(
    before + fifteenMinutes * 1000,
  );
  expect(list[0]?.nextAt).toBeLessThanOrEqual(
    Date.now() + fifteenMinutes * 1000,
  );

  // An Agent that lost the answer sends the same edit again.
  await runOperation(caller.operations, operation);
  expect(await session.listSchedules({ sessionId })).toEqual(list);
}, 30_000);

it('keeps the next occurrence when only the Prompt changes', async () => {
  const journey = await delegationJourney();
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const original = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    prompt: promptOf(text),
  });

  await session.manageSchedule({
    sessionId,
    id: original.id,
    action: 'edit',
    prompt: promptOf('Summarize them'),
    intervalSeconds: fiveMinutes,
  });

  expect(await session.listSchedules({ sessionId })).toEqual([
    { ...original, prompt: promptOf('Summarize them') },
  ]);
}, 30_000);

it('keeps a paused Schedule paused, with its last delivery, through an edit', async () => {
  const journey = await delegationJourney({ replies: [{ prompt: text }] });
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const { id } = await session.schedulePrompt({
    sessionId,
    intervalSeconds: 1,
    prompt: promptOf(text),
  });

  const target = { sessionId, id };
  await expect
    .poll(
      async () => (await session.listSchedules({ sessionId }))[0]?.lastQueuedAt,
      { timeout: 8000 },
    )
    .toEqual(expect.any(Number));
  await session.manageSchedule({ ...target, action: 'pause' });
  const [paused] = await session.listSchedules({ sessionId });

  await session.manageSchedule({
    ...target,
    action: 'edit',
    intervalSeconds: fifteenMinutes,
  });

  const [edited] = await session.listSchedules({ sessionId });
  expect(edited).toMatchObject({
    id,
    paused: true,
    state: 'paused',
    lastQueuedAt: paused?.lastQueuedAt,
  });

  await session.manageSchedule({ ...target, action: 'resume' });
  expect(await session.listSchedules({ sessionId })).toMatchObject([
    { id, paused: false, nextAt: edited?.nextAt },
  ]);
}, 30_000);

it('sends a completed one-time Schedule again on its new date', async () => {
  const received: PromptRequest[] = [];

  const journey = await delegationJourney({
    replies: [
      { prompt: text, requests: received },
      { prompt: text, requests: received },
    ],
  });

  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const { id } = await session.schedulePrompt({
    sessionId,
    onceAt: Date.now() + 500,
    prompt: promptOf(text),
  });

  const state = async (): Promise<string | undefined> =>
    (await session.listSchedules({ sessionId }))[0]?.state;

  await expect.poll(state, { timeout: 8000 }).toBe('completed');

  const onceAt = Date.now() + 2000;
  await session.manageSchedule({ sessionId, id, action: 'edit', onceAt });
  expect(await session.listSchedules({ sessionId })).toMatchObject([
    { id, nextAt: onceAt, state: 'active', lastQueuedAt: expect.any(Number) },
  ]);

  await expect.poll(state, { timeout: 8000 }).toBe('completed');
  await expect.poll(() => received.length, { timeout: 8000 }).toBe(2);
}, 30_000);

it('changes between Once and Interval in place and keeps the change after a restart', async () => {
  const journey = await delegationJourney();
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;
  const onceAt = Date.now() + 7_200_000;

  const { id } = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    prompt: promptOf(text),
  });

  const edit = { sessionId, id, action: 'edit' as const };
  await session.manageSchedule({ ...edit, onceAt });
  expect(await session.listSchedules({ sessionId })).toMatchObject([
    { id, intervalSeconds: null, nextAt: onceAt, endsAt: null },
  ]);

  await session.manageSchedule({ ...edit, intervalSeconds: fifteenMinutes });
  const [interval] = await session.listSchedules({ sessionId });
  // Interval defaults to one day, as a new one does.
  expect(interval).toMatchObject({
    id,
    intervalSeconds: fifteenMinutes,
    endsAt: expect.any(Number),
  });

  await journey.host.stop();

  const restored = await startAcpEngine({
    steps: [],
    restartOver: journey.host.home,
  });

  expect(await restored.caller.session.listSchedules({ sessionId })).toEqual([
    interval,
  ]);
}, 30_000);

it('refuses an edit that could never run and leaves the Schedule as it was', async () => {
  const journey = await delegationJourney();
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const original = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    endsAt: Date.now() + 600_000,
    prompt: promptOf(text),
  });

  const edit = { sessionId, id: original.id, action: 'edit' as const };

  await expect(
    session.manageSchedule({ ...edit, intervalSeconds: fifteenMinutes }),
  ).rejects.toThrow('Choose an end time after the first occurrence');
  await expect(
    session.manageSchedule({ ...edit, onceAt: Date.now() - 1000 }),
  ).rejects.toThrow('Choose a future delivery time');
  await expect(
    session.manageSchedule({ ...edit, prompt: promptOf(' ') }),
  ).rejects.toThrow('Enter a Prompt');
  await expect(session.manageSchedule(edit)).rejects.toThrow(
    'Provide what to change',
  );
  await expect(
    session.manageSchedule({
      ...edit,
      action: 'pause',
      intervalSeconds: fifteenMinutes,
    }),
  ).rejects.toThrow('only with edit');

  expect(await session.listSchedules({ sessionId })).toEqual([original]);
}, 30_000);

it('refuses an edit in an archived Session, where it could never run', async () => {
  const journey = await delegationJourney();
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const { id } = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    prompt: promptOf(text),
  });

  await session.archive({ sessionId });
  const archived = await session.listSchedules({ sessionId });

  await expect(
    session.manageSchedule({
      sessionId,
      id,
      action: 'edit',
      intervalSeconds: fifteenMinutes,
    }),
  ).rejects.toThrow('An archived Session is read-only');
  expect(await session.listSchedules({ sessionId })).toEqual(archived);
}, 30_000);

it('leaves a task Schedule to project.scheduleEdit', async () => {
  const { host } = await delegationJourney();
  const { project, session } = host.caller;

  const { id, sessionId } = await project.scheduleCreate({
    projectId: 'project-1',
    agent: 'mock',
    instructions: text,
    cadence: { type: 'interval', intervalSeconds: 3600 },
  });

  const before = await session.listSchedules({ sessionId });
  await expect(
    session.manageSchedule({
      sessionId,
      id,
      action: 'edit',
      intervalSeconds: fifteenMinutes,
    }),
  ).rejects.toThrow('project.scheduleEdit');
  expect(await session.listSchedules({ sessionId })).toEqual(before);
}, 30_000);

it('moves an expired Interval to a future occurrence when its end is extended', async () => {
  const journey = await delegationJourney();
  const { sessionId } = journey.caller;
  const { session } = journey.host.caller;

  const original = await session.schedulePrompt({
    sessionId,
    intervalSeconds: fiveMinutes,
    endsAt: Date.now() + 600_000,
    prompt: promptOf(text),
  });

  await session.manageSchedule({
    sessionId,
    id: original.id,
    action: 'pause',
  });

  const later = original.nextAt + 1_000_000;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(later);

  try {
    await session.manageSchedule({
      sessionId,
      id: original.id,
      action: 'edit',
      endsAt: later + 3_600_000,
    });

    const [edited] = await session.listSchedules({ sessionId });
    expect(edited).toMatchObject({ id: original.id, state: 'paused' });
    expect(edited?.nextAt).toBeGreaterThan(later);
  } finally {
    clock.mockRestore();
  }
}, 30_000);
