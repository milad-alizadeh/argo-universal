import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workflow } from '@repo/db/schema';
import type { ScriptedStep } from '@repo/mocks/agent/scripted-types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle, waitForAcpSnapshot } from '#mocks/acp-feed';
import { startEngineTestHost } from '#mocks/engine';

// An update as the Agent writes it, before any reader has checked it.
type WireUpdate = {
  sessionUpdate: string;
  asyncTaskId?: string;
  [field: string]: WireValue;
};

type WireValue = string | number | boolean | undefined | WireUpdateValue;

type WireUpdateValue = { [field: string]: WireValue } | WireValue[];

const raw = (update: WireUpdate): ScriptedStep => ({
  type: 'raw',
  frame: JSON.stringify({
    jsonrpc: '2.0',
    method: 'session/update',
    params: { sessionId: '$sessionId', update },
  }),
});

const taskId = 'wxxy405gg';

const runPrompt = {
  ...emptySessionInput,
  prompt: [{ type: 'text' as const, text: 'Run a workflow' }],
};

// Where Claude Code would write the workflow's file, removed when the test finishes.
const outputPath = (): string => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-')));

  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));

  return join(folder, `${taskId}.output`);
};

const spawned = (taskType: string, id = taskId): ScriptedStep =>
  raw({
    sessionUpdate: 'async_task_spawned',
    asyncTaskId: id,
    name: 'alpha-beta',
    taskType,
    description: 'Two agents reply alpha and beta',
    showInTranscript: false,
    canStop: true,
    toolCallId: 'tool-workflow',
  });

const progress = (label: string, totalTokens: number): ScriptedStep =>
  raw({
    sessionUpdate: 'async_task_progress',
    asyncTaskId: taskId,
    description: `Reply: ${label}`,
    lastToolName: label,
    usage: { totalTokens, toolUses: 0, durationMs: 100 },
  });

const outputFile = {
  totalTokens: 76_893,
  workflowProgress: [
    { type: 'workflow_phase', index: 1, title: 'Reply' },
    ...['alpha', 'beta'].map((label, index) => ({
      type: 'workflow_agent',
      index: index + 1,
      label,
      phaseIndex: 1,
      model: 'claude-haiku-5-5',
      state: 'done',
      tokens: 38_000 + index,
      durationMs: 600 + index,
    })),
  ],
};

it('a workflow the Agent reports in the background reaches the Session snapshot and is stored', async () => {
  const path = outputPath();
  await writeFile(path, JSON.stringify(outputFile));

  const host = await startAcpEngine({
    steps: [
      spawned('turn', 'autonomous-turn'),
      spawned('workflow'),
      progress('alpha', 0),
      progress('beta', 38_447),
      raw({
        sessionUpdate: 'async_task_state_update',
        asyncTaskId: taskId,
        state: 'completed',
        outputFilePath: path,
      }),
    ],
  });

  const created = await host.caller.session.new(runPrompt);

  const snapshot = await waitForAcpSnapshot(
    host,
    created.sessionId,
    (value) => value.workflows[0]?.tokens === 76_893,
  );

  expect(snapshot.workflows).toHaveLength(1);
  expect(snapshot.workflows[0]).toMatchObject({
    id: taskId,
    toolCallId: 'tool-workflow',
    name: 'alpha-beta',
    state: 'completed',
    phases: [{ index: 1, title: 'Reply' }],
    agents: [
      {
        label: 'alpha',
        state: 'done',
        model: 'claude-haiku-5-5',
        durationMs: 600,
      },
      { label: 'beta', state: 'done', tokens: 38_001 },
    ],
  });
  expect(snapshot.workflows[0]?.endedAt).not.toBeNull();
});

it('a running workflow shows each agent its steps name as running', async () => {
  const host = await startAcpEngine({
    steps: [spawned('workflow'), progress('alpha', 10)],
  });

  const created = await host.caller.session.new(runPrompt);

  const snapshot = await waitForAcpSnapshot(
    host,
    created.sessionId,
    (value) =>
      value.state === 'idle' && value.workflows[0]?.agents.length === 1,
  );

  expect(snapshot.workflows[0]).toMatchObject({
    state: 'running',
    tokens: 10,
    endedAt: null,
    phases: [{ index: 1, title: 'Reply' }],
    agents: [{ label: 'alpha', state: 'running', phaseIndex: 1 }],
  });
});

it('a workflow an earlier Agent process left running is lost when the Session opens again', async () => {
  const host = await startAcpEngine({ steps: [] });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Keep' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  host.database
    .insert(workflow)
    .values({
      ...created,
      id: 'interrupted',
      toolCallId: null,
      name: 'council-review',
      state: 'running',
      tokens: 5,
      startedAt: Date.now() - 1000,
      progress: {
        phases: [{ index: 1, title: 'Review' }],
        agents: [
          {
            label: 'security',
            phaseIndex: 1,
            model: null,
            state: 'running',
            tokens: null,
            durationMs: null,
          },
        ],
      },
    })
    .run();
  await host.stop();

  const restarted = await startEngineTestHost({
    home: host.home,
    acp: host.agent,
  });

  await restarted.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });

  await expect
    .poll(async () => (await restarted.caller.session.get(created)).workflows)
    .toMatchObject([
      { id: 'interrupted', state: 'lost', agents: [{ state: 'stopped' }] },
    ]);
});

const endedAt = (path: string): ScriptedStep[] => [
  spawned('workflow'),
  progress('alpha', 10),
  raw({
    sessionUpdate: 'async_task_state_update',
    asyncTaskId: taskId,
    state: 'completed',
    outputFilePath: path,
  }),
];

// Claude Code reports the end before it writes the file (a real run read an empty one).
it('reads the output file Claude Code writes after it reports the end', async () => {
  const path = outputPath();
  const host = await startAcpEngine({ steps: endedAt(path) });
  const created = await host.caller.session.new(runPrompt);
  await waitForAcpSnapshot(
    host,
    created.sessionId,
    (value) => value.workflows[0]?.state === 'completed',
  );

  await writeFile(path, JSON.stringify(outputFile));

  const snapshot = await waitForAcpSnapshot(
    host,
    created.sessionId,
    (value) => value.workflows[0]?.tokens === 76_893,
  );

  expect(snapshot.workflows[0]?.agents.map(({ label }) => label)).toEqual([
    'alpha',
    'beta',
  ]);
});

it('an output file that never reads keeps the reported progress and the Session storing', async () => {
  const host = await startAcpEngine({ steps: endedAt(outputPath()) });
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const created = await host.caller.session.new(runPrompt);

  await expect
    .poll(() => log.mock.calls.length, { timeout: 8000 })
    .toBeGreaterThan(0);

  expect(log.mock.calls[0]?.[0]).toBe('Workflow output file did not read');
  const snapshot = await host.caller.session.get(created);
  expect(snapshot.workflows[0]).toMatchObject({
    state: 'completed',
    tokens: 10,
    agents: [{ label: 'alpha', state: 'done' }],
  });
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Still storing' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);
});
