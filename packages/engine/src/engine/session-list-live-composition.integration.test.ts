import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionInfo } from '@repo/contracts';
import { permissionOptions } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import {
  insertEndedTurn,
  insertSession,
  openTestDatabase,
} from '#mocks/database';
import { startEngineTestHost } from '#mocks/engine';
import {
  hookRecords,
  recordingSource,
  writeHookPlugins,
} from '#mocks/hook-plugins';
import { finishSubscription } from '#mocks/list-observation';
import { nextListChange } from '#mocks/list-observation';
import { watchEngineList } from '#mocks/list-observation';
import { operationCaller, runOperation } from '#mocks/operations';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';
import { scriptedEngineInput } from '#mocks/scripted-engine';
import { TurnInsertJob } from '../sessions';

const writerWriteEvent = 'writer.write';

const gatePlugin = 'queued-prompt-gate';

const gateFile = (home: string): string =>
  join(home, 'plugin-data', gatePlugin, 'release');

const gateQueuedPrompt = (home: string): Promise<void> =>
  writeHookPlugins(home, [
    {
      id: gatePlugin,
      hooks: ['prompt.submit'],
      source: recordingSource(`
      await on('prompt.submit', async (_ctx, event, next) => {
        if (event.prompt[0]?.text === 'Next Prompt') {
          while ((await argo.fs.read('$DATA/release')) !== 'released') {
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        }
        return next(event);
      });
    `),
    },
  ]);

async function expectRunningPublication(
  createCaller: Awaited<ReturnType<typeof startEngineTestHost>>['createCaller'],
  sessionId: string,
): Promise<void> {
  const watch = watchEngineList(createCaller);

  const counts = (await watch.caller.session.counts())[Symbol.asyncIterator]();

  const updates = (await watch.caller.session.listUpdates())[
    Symbol.asyncIterator
  ]();

  expect((await counts.next()).value).toMatchObject({
    running: 1,
    attention: 0,
  });

  const row = await nextListChange(
    updates,
    (update): boolean =>
      update.type === 'changed' && update.session.sessionId === sessionId,
  );

  expect(row).toMatchObject({
    type: 'changed',
    session: { sessionId, startedBySessionId: 'starter', status: 'running' },
  });
  watch.controller.abort();
  await finishSubscription(counts);
  await finishSubscription(updates);
}

it('keeps an unread Agent message out of the status while the Session takes its next Prompt', async (): Promise<void> => {
  const { database, directory, remove } = openTestDatabase({
    id: 'starter',
  });

  onTestFinished(remove);
  insertSession(database, { startedBySessionId: 'starter' });
  insertEndedTurn(database);
  insertEndedTurn(database, 'starter');
  await gateQueuedPrompt(directory);
  await mkdir(join(directory, 'plugin-data', gatePlugin), { recursive: true });
  await writeFile(gateFile(directory), 'waiting');
  const firstTurn = Promise.withResolvers<void>();

  const input = scriptedEngineInput({
    steps: [],
    responses: { 'session/prompt': [{ waitFor: firstTurn.promise }] },
  });

  const host = await startEngineTestHost({ database, ...input });
  const { session } = host.caller;
  const caller = await operationCaller(host);
  const sessionId = 'session-1';

  await session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'First Prompt' }],
  });
  await requireScriptedProcessAt(input.agent.processes).play(
    [
      {
        type: 'update',
        update: {
          sessionUpdate: 'agent_message_chunk',
          messageId: 'answer',
          content: { type: 'text', text: 'First answer' },
        },
      },
    ],
    'owned-1',
  );
  expect((await session.list({ sessionId })).sessions).toMatchObject([
    { sessionId, status: 'running' },
  ]);
  await session.queue({
    sessionId,
    command: {
      action: 'append',
      prompt: [{ type: 'text', text: 'Next Prompt' }],
    },
  });

  firstTurn.resolve();

  try {
    await expect
      .poll(() => hookRecords(host.home, gatePlugin))
      .toContainEqual({
        name: 'prompt.submit',
        event: expect.objectContaining({
          prompt: [{ type: 'text', text: 'Next Prompt' }],
        }),
      });
    expect(await session.get({ sessionId })).toMatchObject({
      state: 'running',
      activeTurnId: null,
    });
    expect(
      await runOperation(caller.operations, {
        id: 'session.list',
        params: { sessionId },
      }),
    ).toMatchObject({ sessions: [{ sessionId, status: 'running' }] });

    await expectRunningPublication(host.createCaller, sessionId);
  } finally {
    await writeFile(gateFile(host.home), 'released');
  }

  await waitForAcpSessionIdle(host, sessionId);
  expect((await session.list({ sessionId })).sessions).toMatchObject([
    { sessionId, status: 'unread' },
  ]);
});

function seedListedSessions(
  database: Parameters<typeof insertEndedTurn>[0],
): void {
  insertEndedTurn(database);
  insertSession(database, { id: 'archived', archivedAt: 1, maxRevision: 1 });
  insertEndedTurn(database, 'archived');
  insertSession(database, {
    id: 'subagent',
    parentSessionId: 'session-1',
    maxRevision: 1,
  });
  insertEndedTurn(database, 'subagent');
}

it('sends live list changes and attention/running counts through request and Turn transitions', async (): Promise<void> => {
  const { database, remove } = openTestDatabase();
  onTestFinished(remove);
  seedListedSessions(database);
  const completed = Promise.withResolvers<void>();

  const input = scriptedEngineInput({
    steps: [],
    responses: { 'session/prompt': [{ waitFor: completed.promise }] },
  });

  const { databaseWriter: writer, createCaller } = await startEngineTestHost({
    database,
    ...input,
  });

  const { caller, controller } = watchEngineList(createCaller);
  const counts = (await caller.session.counts())[Symbol.asyncIterator]();
  const updates = (await caller.session.listUpdates())[Symbol.asyncIterator]();
  expect((await counts.next()).value).toEqual({
    attention: 0,
    scheduledAttention: 0,
    running: 0,
  });
  expect((await updates.next()).value).toMatchObject({
    type: 'changed',
    session: { sessionId: 'session-1', status: 'idle' },
  });

  for (const sessionId of ['archived', 'subagent'])
    writer.send({
      type: writerWriteEvent,
      job: new TurnInsertJob({
        turn: { id: `turn-${sessionId}`, sessionId, status: 'running' },
      }),
    });
  await caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Hello' }],
  });
  expect((await counts.next()).value).toEqual({
    attention: 0,
    scheduledAttention: 0,
    running: 1,
  });
  await requireScriptedProcessAt(input.agent.processes).play(
    [
      {
        type: 'permission',
        detached: true,
        request: {
          toolCall: { toolCallId: 'permission', title: 'Run a command' },
          options: permissionOptions,
        },
      },
    ],
    'owned-1',
  );
  expect((await counts.next()).value).toEqual({
    attention: 1,
    scheduledAttention: 0,
    running: 1,
  });
  const pending = await caller.session.list({ archived: false });
  expect(pending.sessions[0]).toMatchObject({
    status: 'needs_input',
    activity: 'Awaiting approval',
  });
  await requireScriptedProcessAt(input.agent.processes).play(
    [
      {
        type: 'update',
        update: {
          sessionUpdate: 'agent_message_chunk',
          messageId: 'answer',
          content: { type: 'text', text: 'All done\nDetails' },
        },
      },
    ],
    'owned-1',
  );
  completed.resolve();
  expect((await counts.next()).value).toEqual({
    attention: 1,
    scheduledAttention: 0,
    running: 0,
  });
  await expect
    .poll(
      async (): Promise<SessionInfo | undefined> =>
        (await caller.session.list({ archived: false })).sessions[0],
    )
    .toMatchObject({
      status: 'unread',
      activity: 'All done',
      activityAt: expect.any(Number),
    });

  const newest = await nextListChange(
    updates,
    (update): boolean =>
      update.type === 'changed' &&
      update.session.status === 'unread' &&
      update.session.activity === 'All done',
  );

  expect(newest).toMatchObject({ session: { activity: 'All done' } });
  controller.abort();
  await finishSubscription(counts);
  await finishSubscription(updates);
});
