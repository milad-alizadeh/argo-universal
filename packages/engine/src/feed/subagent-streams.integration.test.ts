import type {
  AnyMessage,
  InitializeRequest,
} from '@agentclientprotocol/sdk/unstable';
import { expect, it, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

// Any update an Agent sends, including the drafts and vendor shapes the SDK does not type.
type WireUpdate = { sessionUpdate: string };

// The Agent's notification of one update in the scripted parent session.
const parentUpdate = (update: WireUpdate): AnyMessage => ({
  jsonrpc: '2.0',
  method: 'session/update',
  params: { sessionId: 'owned-1', update },
});

const childThread = '01a17a8a-925f-7fe2-b03d-b82baeae507e';

const task = 'Audit the naming inconsistencies against the glossary';

// What codex-acp 2.3.0 sends a client that advertises `subagents`: the draft updates.
const codexDraftUpdates = [
  {
    sessionUpdate: 'subagent_spawned',
    subagentSessionId: childThread,
    name: 'naming_audit',
    task,
    capabilities: {},
  },
  {
    sessionUpdate: 'subagent_state_update',
    subagentSessionId: childThread,
    state: 'completed',
  },
];

// What claude-agent-acp 0.97.0 sends the same client: the standard updates.
const claudeStandardUpdates = [
  {
    sessionUpdate: 'subagent_update',
    sessionId: childThread,
    title: 'naming_audit',
    capabilities: { cancel: {} },
    state: { state: 'running' },
  },
  {
    sessionUpdate: 'session_message',
    messageId: 'toolu_01',
    senderSessionId: 'owned-1',
    recipientSessionId: childThread,
    content: [{ type: 'text', text: task }],
  },
  {
    sessionUpdate: 'subagent_update',
    sessionId: childThread,
    state: { state: 'idle', stopReason: 'end_turn' },
  },
];

it.each([
  { agent: 'codex-acp 2.3.0', updates: codexDraftUpdates },
  { agent: 'claude-agent-acp 0.97.0', updates: claudeStandardUpdates },
])(
  'lists the child Session $agent sends as a finished child of its Session',
  async ({ updates }) => {
    const received = Promise.withResolvers<InitializeRequest>();

    const host = await startAcpEngine({
      steps: [],
      initialize: {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: { close: {} } },
      },
      responses: { initialize: [{ received }] },
    });

    const created = await host.caller.session.new(emptySessionInput);

    expect((await received.promise).clientCapabilities?.subagents).toEqual({});

    await requireScriptedProcessAt(host.agent.processes).send(
      updates.map(parentUpdate),
    );

    const snapshot = await waitForAcpSnapshot(
      host,
      created.sessionId,
      (value) => value.subagents.some(({ state }) => state === 'idle'),
    );

    expect(snapshot.subagents).toEqual([
      expect.objectContaining({
        title: 'naming_audit',
        parentSessionId: created.sessionId,
        state: 'idle',
        stopReason: 'end_turn',
      }),
    ]);
  },
);

it('carries the role in a standard description from the notification to the Session snapshot', async () => {
  const host = await startAcpEngine({
    steps: [],
    initialize: {
      protocolVersion: 1,
      agentCapabilities: { sessionCapabilities: { close: {} } },
    },
  });

  const created = await host.caller.session.new(emptySessionInput);

  const updates = [
    {
      sessionUpdate: 'subagent_update',
      sessionId: childThread,
      description: 'Plan',
      state: { state: 'running' },
    },
    {
      sessionUpdate: 'subagent_update',
      sessionId: childThread,
      state: { state: 'idle', stopReason: 'end_turn' },
    },
  ] as const;

  await requireScriptedProcessAt(host.agent.processes).send(
    updates.map(parentUpdate),
  );

  const snapshot = await waitForAcpSnapshot(host, created.sessionId, (value) =>
    value.subagents.some(({ state }) => state === 'idle'),
  );

  expect(snapshot.subagents).toEqual([
    expect.objectContaining({ role: 'Plan', state: 'idle' }),
  ]);
});

const auditTitle = 'Naming audit';

// What cursor-agent 2026.12.04 sends for its Task tool, even to a client that advertises `subagents`.
const cursorTaskCall = [
  {
    sessionUpdate: 'tool_call',
    toolCallId: 'toolu_01',
    title: 'Task: Naming audit',
    kind: 'other',
    status: 'pending',
    rawInput: { _toolName: 'task', prompt: task, description: auditTitle },
  },
  {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'toolu_01',
    status: 'in_progress',
  },
  {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'toolu_01',
    status: 'completed',
    rawOutput: { durationMs: 1949, isBackground: false },
  },
];

const startedCursorTask = async (): Promise<{
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  created: { sessionId: string };
  snapshot: Awaited<ReturnType<typeof waitForAcpSnapshot>>;
}> => {
  const host = await startAcpEngine(
    {
      steps: [],
      initialize: {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: { close: {} } },
      },
    },
    undefined,
    'cursor',
  );

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: 'cursor',
  });

  await requireScriptedProcessAt(host.agent.processes).send(
    cursorTaskCall.map(parentUpdate),
  );

  const snapshot = await waitForAcpSnapshot(host, created.sessionId, (value) =>
    value.subagents.some(({ state }) => state === 'idle'),
  );

  return { host, created, snapshot };
};

it("lists Cursor's Task tool call as a finished child of its Session instead of a tool call", async () => {
  const { created, snapshot } = await startedCursorTask();

  expect(snapshot.subagents).toEqual([
    expect.objectContaining({
      title: auditTitle,
      parentSessionId: created.sessionId,
      state: 'idle',
      stopReason: 'end_turn',
    }),
  ]);
});

it("stores the Task prompt as a row of that Agent's Feed", async () => {
  const { host, created, snapshot } = await startedCursorTask();
  const childId = snapshot.subagents[0]?.sessionId;

  if (!childId) throw new Error("Expected the Task's Session");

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
    ]);
  });

  const parentPage = await host.caller.feed.page({
    sessionId: created.sessionId,
    direction: 'tail',
  });

  expect(
    parentPage.rows.some((row) => row.sessionUpdate === 'session_message'),
  ).toBe(false);
  expect(parentPage.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sessionUpdate: 'subagent_update',
        _meta: {
          argo: { action: 'message', prompt: [{ type: 'text', text: task }] },
        },
      }),
    ]),
  );
});

const childReadToolCallId = 'child-read-1';

// What cursor-agent 2026.12.10 sends when the client advertises `_meta.subagents`: the Task tool call plus draft subagent updates and the child's stream.
const cursorStreamingFrames = [
  {
    sessionId: 'owned-1',
    update: {
      sessionUpdate: 'tool_call',
      toolCallId: 'toolu_01',
      title: 'Task: Naming audit',
      kind: 'other',
      status: 'pending',
      rawInput: { _toolName: 'task', prompt: task, description: auditTitle },
    },
  },
  {
    sessionId: 'owned-1',
    update: {
      sessionUpdate: 'subagent_spawned',
      subagentSessionId: childThread,
      name: 'generalPurpose',
      task,
      capabilities: {},
      _meta: {
        cursor: {
          toolCallId: 'toolu_01',
          agentId: childThread,
          model: 'gemini-4-neon-high',
        },
      },
    },
  },
  {
    sessionId: 'owned-1',
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'toolu_01',
      status: 'in_progress',
    },
  },
  {
    sessionId: childThread,
    update: {
      sessionUpdate: 'tool_call',
      toolCallId: childReadToolCallId,
      title: 'Read GLOSSARY.md',
      kind: 'read',
      status: 'pending',
    },
  },
  {
    sessionId: childThread,
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId: childReadToolCallId,
      status: 'completed',
    },
  },
  {
    sessionId: childThread,
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'Audit complete.' },
    },
  },
  {
    sessionId: 'owned-1',
    update: {
      sessionUpdate: 'subagent_state_update',
      subagentSessionId: childThread,
      state: 'completed',
      _meta: { cursor: { toolCallId: 'toolu_01', agentId: childThread } },
    },
  },
  {
    sessionId: 'owned-1',
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'toolu_01',
      status: 'completed',
      rawOutput: { durationMs: 1949, isBackground: false },
    },
  },
];

const cursorStreamingUpdates: AnyMessage[] = cursorStreamingFrames.map(
  (params) => ({
    jsonrpc: '2.0',
    method: 'session/update',
    params,
  }),
);

it('advertises _meta.subagents and stores Cursor 2026.12.10 streamed subagent messages without duplicating the Task tool call', async () => {
  const received = Promise.withResolvers<InitializeRequest>();
  const subagentCapabilities = { list: {}, subagents: {} };

  const host = await startAcpEngine(
    {
      steps: [],
      initialize: {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: subagentCapabilities },
      },
      responses: { initialize: [{ received }] },
    },
    undefined,
    'cursor',
  );

  const created = await host.caller.session.new({
    ...emptySessionInput,
    agent: 'cursor',
  });

  expect(
    (await received.promise).clientCapabilities?._meta?.['subagents'],
  ).toEqual({});

  await requireScriptedProcessAt(host.agent.processes).send(
    cursorStreamingUpdates,
  );

  const snapshot = await waitForAcpSnapshot(host, created.sessionId, (value) =>
    value.subagents.some(({ state }) => state === 'idle'),
  );

  expect(snapshot.subagents).toHaveLength(1);
  expect(snapshot.subagents[0]).toEqual(
    expect.objectContaining({
      title: auditTitle,
      parentSessionId: created.sessionId,
      state: 'idle',
      stopReason: 'end_turn',
    }),
  );

  const childId = snapshot.subagents[0]?.sessionId;

  if (!childId) throw new Error('Expected the streamed Cursor Subagent');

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
        sessionUpdate: 'tool_call_update',
        toolCallId: childReadToolCallId,
        status: 'completed',
      }),
      expect.objectContaining({
        sessionUpdate: 'agent_message',
        content: [{ type: 'text', text: 'Audit complete.' }],
      }),
    ]);
  });

  const parentPage = await host.caller.feed.page({
    sessionId: created.sessionId,
    direction: 'tail',
  });

  expect(
    parentPage.rows.some((row) => row.sessionUpdate === 'tool_call_update'),
  ).toBe(false);
});
