import type {
  AnyMessage,
  SessionNotification,
} from '@agentclientprotocol/sdk/unstable';
import { createRejectionCounter } from '@repo/machine-log';
import { expect, it, vi } from 'vitest';
import { CursorTaskSubagents } from './cursor-task-subagents';

// What Cursor may send for a tool call, including the shapes the translator must reject.
type Wire = {
  sessionUpdate: string;
  toolCallId?: string;
  title?: string;
  kind?: string;
  status?: string;
  rawInput?: { _toolName: string; prompt?: string; description?: string };
  rawOutput?: { durationMs: number; isBackground: boolean };
};

const notification = (
  update: Wire | SessionNotification['update'],
  sessionId = 'parent',
): AnyMessage => ({
  jsonrpc: '2.0',
  method: 'session/update',
  params: { sessionId, update },
});

const pongPrompt = 'Reply with the single word pong';

const pongDescription = 'Reply with pong';

const childUuid = 'child-uuid';

// What cursor-agent 2026.12.04 sends for its Task tool, captured over ACP.
const started = {
  sessionUpdate: 'tool_call',
  toolCallId: 'task-1',
  title: 'Task: Reply with pong',
  kind: 'other',
  status: 'pending',
  rawInput: {
    _toolName: 'task',
    prompt: pongPrompt,
    description: pongDescription,
  },
};

const status = (
  value: string,
  extra: Pick<Wire, 'rawOutput'> = {},
): AnyMessage =>
  notification({
    sessionUpdate: 'tool_call_update',
    toolCallId: 'task-1',
    status: value,
    ...extra,
  });

const running = notification({
  sessionUpdate: 'subagent_update',
  sessionId: 'task-1',
  title: pongDescription,
  state: { state: 'running' },
});

const taskUpdate = {
  sessionUpdate: 'session_message',
  messageId: 'task-1:task',
  senderSessionId: 'parent',
  recipientSessionId: 'task-1',
  content: [{ type: 'text', text: pongPrompt }],
} as const;

// The parent copy attaches the prompt to the Started row. The child copy is the Feed row.
const task = notification(taskUpdate);

const childTask = notification(taskUpdate, 'task-1');

const ended = (stopReason: string): AnyMessage =>
  notification({
    sessionUpdate: 'subagent_update',
    sessionId: 'task-1',
    state: { state: 'idle', stopReason },
  });

type Translator = {
  translate: (message: AnyMessage) => AnyMessage[];
  subagents: CursorTaskSubagents;
  rejected: () => number;
};

const translator = (): Translator => {
  const rejections = createRejectionCounter('cursor tasks');
  const subagents = new CursorTaskSubagents(rejections);

  return {
    translate: (message): AnyMessage[] => subagents.received(message),
    subagents,
    rejected: (): number => rejections.count(),
  };
};

const prompt: AnyMessage = {
  jsonrpc: '2.0',
  id: 7,
  method: 'session/prompt',
  params: { sessionId: 'parent', prompt: [] },
};

const promptEnded = (stopReason: string): AnyMessage => ({
  jsonrpc: '2.0',
  id: 7,
  result: { stopReason },
});

it('turns a Task tool call into a running Subagent and its prompt into the task', () => {
  const { translate } = translator();

  expect(translate(notification(started))).toEqual([running, task, childTask]);
});

it('ends the Subagent when the Task completes and drops the tool call updates', () => {
  const { translate } = translator();

  translate(notification(started));

  expect(translate(status('in_progress'))).toEqual([]);
  expect(
    translate(
      status('completed', {
        rawOutput: { durationMs: 1949, isBackground: false },
      }),
    ),
  ).toEqual([ended('end_turn')]);
});

it('ends a failed Task with the error stop reason', () => {
  const { translate } = translator();

  translate(notification(started));

  expect(translate(status('failed'))).toEqual([ended('error')]);
});

it('starts and ends a Task that arrives already completed, as a replay does', () => {
  const { translate } = translator();

  expect(translate(notification({ ...started, status: 'completed' }))).toEqual([
    running,
    task,
    ended('end_turn'),
    childTask,
  ]);
});

it('names the Subagent after the tool call when the Task has no description', () => {
  const { translate } = translator();
  const { description: _, ...input } = started.rawInput;

  expect(translate(notification({ ...started, rawInput: input }))[0]).toEqual(
    notification({
      sessionUpdate: 'subagent_update',
      sessionId: 'task-1',
      title: 'Task: Reply with pong',
      state: { state: 'running' },
    }),
  );
});

it('sends no task message when the Task has no prompt', () => {
  const { translate } = translator();
  const { prompt: _, ...input } = started.rawInput;

  expect(translate(notification({ ...started, rawInput: input }))).toEqual([
    running,
  ]);
});

it.each([
  notification({
    sessionUpdate: 'tool_call',
    toolCallId: 'read-1',
    title: 'Read file',
    kind: 'read',
    status: 'pending',
    rawInput: { path: 'a.ts' },
  }),
  status('completed'),
  notification({
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'Hello' },
  }),
  {
    jsonrpc: '2.0',
    id: 0,
    method: 'cursor/task',
    params: { toolCallId: 'task-1' },
  } satisfies AnyMessage,
])('passes every other message through unchanged', (message) => {
  const { translate, rejected } = translator();

  expect(translate(message)).toEqual([message]);
  expect(rejected()).toBe(0);
});

it('rejects, reports and counts a Task without a tool call id', () => {
  using _ = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { translate, rejected } = translator();

  expect(
    translate(notification({ ...started, toolCallId: undefined })),
  ).toEqual([]);
  expect(rejected()).toBe(1);
});

it('ends a Task its cancelled Turn leaves open, before the prompt response', () => {
  const { translate, subagents } = translator();

  subagents.sent(prompt);
  translate(notification(started));
  translate(status('in_progress'));

  expect(translate(promptEnded('cancelled'))).toEqual([
    ended('cancelled'),
    promptEnded('cancelled'),
  ]);
});

it('ends no Task twice when its Turn ends after it completed', () => {
  const { translate, subagents } = translator();

  subagents.sent(prompt);
  translate(notification(started));
  translate(status('completed'));

  expect(translate(promptEnded('end_turn'))).toEqual([promptEnded('end_turn')]);
  expect(translate(status('completed'))).toEqual([status('completed')]);
});

it('ends no Task twice when Cursor repeats its completion', () => {
  const { translate } = translator();

  translate(notification(started));
  translate(status('completed'));

  expect(translate(status('completed'))).toEqual([]);
});

it('drops duplicate Task tool calls and enriches streamed subagent_spawned when Cursor advertises subagents', () => {
  const { translate, subagents } = translator();

  subagents.enableNativeSubagents();
  subagents.sent(prompt);

  expect(translate(notification(started))).toEqual([]);
  expect(translate(status('in_progress'))).toEqual([]);

  const spawnedUpdate = {
    sessionUpdate: 'subagent_spawned',
    subagentSessionId: childUuid,
    name: 'generalPurpose',
    task: pongPrompt,
    capabilities: {},
    _meta: { cursor: { toolCallId: 'task-1', agentId: childUuid } },
  };

  const spawned: AnyMessage = {
    jsonrpc: '2.0',
    method: 'session/update',
    params: { sessionId: 'parent', update: spawnedUpdate },
  };

  expect(translate(spawned)).toEqual([
    {
      ...spawned,
      params: {
        sessionId: 'parent',
        update: { ...spawnedUpdate, name: pongDescription },
      },
    },
    notification(
      {
        sessionUpdate: 'session_message',
        messageId: `${childUuid}:task`,
        senderSessionId: 'parent',
        recipientSessionId: childUuid,
        content: [{ type: 'text', text: pongPrompt }],
      },
      childUuid,
    ),
  ]);

  expect(translate(status('completed'))).toEqual([]);
  expect(translate(promptEnded('end_turn'))).toEqual([promptEnded('end_turn')]);
});
