import type { AnyMessage } from '@agentclientprotocol/sdk/unstable';
import { expect, it, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

const child = 'child-1';

const task = 'List the projects and return their names.';

const output = 'Listed two projects.';

const title = 'List the projects';

const spawnName = 'spawn_subagent';

const sessionMethod = 'session/update';

const vendorMethod = '_x.ai/session/update';

const toolUpdate = 'tool_call_update';

const toolMeta = { 'x.ai/tool': { name: spawnName, kind: 'task' } };

type Wire = {
  sessionUpdate: string;
  toolCallId?: string;
  title?: string;
  status?: string;
  rawInput?: {
    description?: string;
    prompt?: string;
    background?: boolean;
    variant?: string;
  };
  rawOutput?: { output?: string; subagent_id?: string; subagent_type?: string };
  _meta?: { 'x.ai/tool': { name: string; kind?: string } };
  child_session_id?: string;
  description?: string;
  subagent_type?: string;
  output?: string;
  will_wake?: boolean;
};

const notice = (method: string, update: Wire): AnyMessage => ({
  jsonrpc: '2.0',
  method,
  params: { sessionId: 'owned-1', update },
});

// What grok-build 1.0.106 writes for one spawn: a tool call, then the vendor child id and result.
const spawnWire: AnyMessage[] = [
  notice(sessionMethod, {
    sessionUpdate: 'tool_call',
    toolCallId: 'call-1',
    title: spawnName,
    rawInput: {
      description: title,
      prompt: task,
      background: false,
    },
    _meta: toolMeta,
  }),
  notice(sessionMethod, {
    sessionUpdate: toolUpdate,
    toolCallId: 'call-1',
    title,
    rawInput: {
      variant: 'Task',
      description: title,
      prompt: task,
    },
    _meta: toolMeta,
  }),
  notice(vendorMethod, {
    sessionUpdate: 'subagent_spawned',
    child_session_id: child,
    description: title,
    subagent_type: 'general-purpose',
  }),
  notice(vendorMethod, {
    sessionUpdate: 'subagent_finished',
    child_session_id: child,
    status: 'completed',
    output,
    will_wake: false,
  }),
  notice(sessionMethod, {
    sessionUpdate: toolUpdate,
    toolCallId: 'call-1',
    status: 'completed',
    rawOutput: { output, subagent_id: child, subagent_type: 'general-purpose' },
  }),
];

it("stores a Grok spawn's prompt and result as rows of that Agent's Feed", async () => {
  const host = await startAcpEngine(
    {
      steps: [],
      initialize: {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: { close: {} } },
      },
    },
    undefined,
    'grok-build',
  );

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: 'grok-build',
  });

  await requireScriptedProcessAt(host.agent.processes).send(spawnWire);

  const snapshot = await waitForAcpSnapshot(host, created.sessionId, (value) =>
    value.subagents.some(({ state }) => state === 'idle'),
  );

  const childId = snapshot.subagents[0]?.sessionId;

  expect(snapshot.subagents).toEqual([
    expect.objectContaining({
      title,
      parentSessionId: created.sessionId,
      state: 'idle',
      stopReason: 'end_turn',
    }),
  ]);

  if (!childId) throw new Error("Expected the spawn's Session");

  await vi.waitFor(async () => {
    const page = await host.caller.feed.page({
      sessionId: childId,
      direction: 'tail',
    });

    expect(page.rows).toEqual([
      expect.objectContaining({
        sessionUpdate: 'session_message',
        content: [{ type: 'text', text: task }],
      }),
      expect.objectContaining({
        sessionUpdate: 'session_message',
        content: [{ type: 'text', text: output }],
      }),
    ]);
  });

  const parentPage = await host.caller.feed.page({
    sessionId: created.sessionId,
    direction: 'tail',
  });

  expect(
    parentPage.rows.some(
      (row) =>
        row.sessionUpdate === 'session_message' ||
        row.sessionUpdate === toolUpdate,
    ),
  ).toBe(false);
  expect(parentPage.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sessionUpdate: 'subagent_update',
        _meta: {
          argo: { action: 'message', prompt: [{ type: 'text', text: task }] },
        },
      }),
      expect.objectContaining({
        sessionUpdate: 'subagent_update',
        _meta: expect.objectContaining({
          argo: expect.objectContaining({
            result: [{ type: 'text', text: output }],
          }),
        }),
      }),
    ]),
  );
});
