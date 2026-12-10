import type {
  AnyMessage,
  SessionNotification,
} from '@agentclientprotocol/sdk/unstable';
import { createRejectionCounter } from '@repo/machine-log';
import { expect, it, vi } from 'vitest';
import { createCursorTaskTranslator } from './cursor-task-subagents';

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
): AnyMessage => ({
  jsonrpc: '2.0',
  method: 'session/update',
  params: { sessionId: 'parent', update },
});

// What cursor-agent 2026.12.04 sends for its Task tool, captured over ACP.
const started = {
  sessionUpdate: 'tool_call',
  toolCallId: 'task-1',
  title: 'Task: Reply with pong',
  kind: 'other',
  status: 'pending',
  rawInput: {
    _toolName: 'task',
    prompt: 'Reply with the single word pong',
    description: 'Reply with pong',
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
  title: 'Reply with pong',
  state: { state: 'running' },
});

const task = notification({
  sessionUpdate: 'session_message',
  messageId: 'task-1:task',
  senderSessionId: 'parent',
  recipientSessionId: 'task-1',
  content: [{ type: 'text', text: 'Reply with the single word pong' }],
});

const ended = (stopReason: string): AnyMessage =>
  notification({
    sessionUpdate: 'subagent_update',
    sessionId: 'task-1',
    state: { state: 'idle', stopReason },
  });

type Translator = {
  translate: ReturnType<typeof createCursorTaskTranslator>;
  rejected: () => number;
};

const translator = (): Translator => {
  const rejections = createRejectionCounter('cursor tasks');
  const translate = createCursorTaskTranslator(rejections);

  return { translate, rejected: (): number => rejections.count() };
};

it('turns a Task tool call into a running Subagent and its prompt into the task', () => {
  const { translate } = translator();

  expect(translate(notification(started))).toEqual([running, task]);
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
