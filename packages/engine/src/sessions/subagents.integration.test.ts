import type { SubagentState, SubagentUpdate } from '@repo/contracts';
import { feedRow, turn } from '@repo/db/schema';
import { subagentSessionId } from '@repo/mocks/agent/subagent-scenarios';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { insertSession } from '#mocks/database';
import { associate, onTranscript, played } from '#mocks/subagent-steps';
import { toFeedRowWrite } from '../feed';

const latestTurn = {
  id: 'latest',
  sessionId: 'child',
  status: 'ended',
  model: 'small',
  startedAt: 10,
  endedAt: 24,
  stopReason: 'end_turn',
  usage: { totalTokens: 10, inputTokens: 2, outputTokens: 8 },
} as const;

it('reads Subagents with only their latest Turn metrics through the stored Feed snapshot', async (): Promise<void> => {
  const host = await startAcpEngine();
  insertSession(host.database, {
    id: 'child',
    parentSessionId: 'session-1',
    title: 'Review',
  });
  insertSession(host.database, { id: 'other', parentSessionId: null });
  host.database
    .insert(turn)
    .values([
      { ...latestTurn, id: 'older', startedAt: 0, endedAt: 2, model: 'large' },
      latestTurn,
    ])
    .run();

  const snapshot = await waitForAcpSnapshot(host, 'session-1', () => true);

  expect(snapshot.subagents).toEqual([
    {
      sessionId: 'child',
      parentSessionId: 'session-1',
      title: 'Review',
      toolCallId: null,
      role: null,
      state: 'idle',
      model: 'small',
      stopReason: 'end_turn',
      startedAt: 10,
      endedAt: 24,
      durationMs: 14,
      tokens: 10,
    },
  ]);
  expect(
    await host.caller.session.listAgents({ sessionId: 'session-1' }),
  ).toEqual(snapshot.subagents);
  expect(host.agent.processes).toHaveLength(0);
});

it.each(['running', 'idle', 'requires_action'] satisfies SubagentState[])(
  'preserves ACP %s even when a later association update omits state',
  async (subagentState): Promise<void> => {
    const host = await startAcpEngine();
    insertSession(host.database, { id: 'child', parentSessionId: 'session-1' });
    host.database.insert(turn).values(latestTurn).run();

    const update: SubagentUpdate = {
      id: 'association',
      sessionId: 'session-1',
      position: 1,
      revision: 1,
      turnId: null,
      state: 'settled',
      sessionUpdate: 'subagent_update',
      subagentSessionId: 'child',
      subagentState,
    };

    host.database
      .insert(feedRow)
      .values([
        { ...toFeedRowWrite(update), sessionId: 'session-1' },
        {
          ...toFeedRowWrite({
            ...update,
            id: 'title',
            position: 2,
            revision: 2,
            subagentState: undefined,
            title: 'Review',
          }),
          sessionId: 'session-1',
        },
      ])
      .run();

    const snapshot = await waitForAcpSnapshot(host, 'session-1', () => true);

    expect(snapshot.subagents).toMatchObject([
      { sessionId: 'child', state: subagentState },
    ]);
  },
);

it('shows a new Subagent with unknown metrics rather than invented work', async (): Promise<void> => {
  const host = await startAcpEngine();
  insertSession(host.database, { id: 'child', parentSessionId: 'session-1' });

  const snapshot = await waitForAcpSnapshot(host, 'session-1', () => true);

  expect(snapshot.subagents).toMatchObject([
    {
      state: 'idle',
      model: null,
      stopReason: null,
      startedAt: null,
      endedAt: null,
      durationMs: null,
      tokens: null,
    },
  ]);
});

it('shows the latest running child Turn without changing parent prompt readiness', async (): Promise<void> => {
  const host = await startAcpEngine();
  insertSession(host.database, { id: 'child', parentSessionId: 'session-1' });
  host.database
    .insert(turn)
    .values([
      { ...latestTurn, id: 'older', startedAt: 0 },
      {
        ...latestTurn,
        status: 'running',
        endedAt: null,
        stopReason: null,
        usage: null,
      },
    ])
    .run();

  const snapshot = await waitForAcpSnapshot(host, 'session-1', () => true);

  expect(snapshot).toMatchObject({
    state: 'idle',
    activeTurnId: null,
    subagents: [
      { state: 'running', stopReason: null, durationMs: null, tokens: null },
    ],
  });
});

it('rejects a malformed child Turn without hiding a healthy Subagent', async (): Promise<void> => {
  const host = await startAcpEngine();
  insertSession(host.database, { id: 'child', parentSessionId: 'session-1' });
  insertSession(host.database, {
    id: 'bad-child',
    parentSessionId: 'session-1',
  });
  host.database
    .insert(turn)
    .values([
      latestTurn,
      {
        ...latestTurn,
        id: 'bad',
        sessionId: 'bad-child',
        usage: { invalid: true },
      },
    ])
    .run();

  const snapshot = await waitForAcpSnapshot(host, 'session-1', () => true);

  expect(snapshot.subagents).toMatchObject([{ sessionId: 'child' }]);
  expect(snapshot.subagents).toHaveLength(1);
});

it('rejects Subagent queries for an unknown parent Session', async (): Promise<void> => {
  const { caller } = await startAcpEngine();

  await expect(
    caller.session.listAgents({ sessionId: 'missing' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('keeps the concrete default model reported before the child starts its Turn', async () => {
  const { database, childId } = await played([
    associate(subagentSessionId),
    onTranscript(
      {
        sessionUpdate: 'config_option_update',
        configOptions: [
          {
            id: 'model',
            type: 'select',
            category: 'model',
            name: 'Model',
            currentValue: 'default',
            options: [
              { value: 'default', name: 'Default', description: 'Opus 5.5' },
              { value: 'opus', name: 'Opus 5.5' },
            ],
          },
        ],
      },
      subagentSessionId,
    ),
    onTranscript({
      sessionUpdate: 'subagent_update',
      sessionId: subagentSessionId,
      state: { state: 'running' },
    }),
  ]);

  const stored = database
    .select()
    .from(turn)
    .where(eq(turn.sessionId, childId(subagentSessionId)))
    .get();

  expect(stored).toMatchObject({ status: 'running', model: 'opus' });
});
