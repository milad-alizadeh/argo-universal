import type { AnyMessage } from '@agentclientprotocol/sdk/unstable';
import { createRejectionCounter } from '@repo/machine-log';
import { expect, it, vi } from 'vitest';
import { GrokSpawnSubagents } from './grok-spawn-subagents';

const child = 'child-1';

const parent = 'parent';

const prompt = 'List the projects and return their names.';

const output = 'Listed two projects.';

const title = 'List the projects';

const spawnName = 'spawn_subagent';

const sessionMethod = 'session/update';

const vendorMethod = '_x.ai/session/update';

const subagentUpdate = 'subagent_update';

const toolMeta = { 'x.ai/tool': { name: spawnName, kind: 'task' } };

type Wire = {
  sessionUpdate: string;
  toolCallId?: string;
  title?: string;
  status?: string;
  kind?: string;
  rawInput?: {
    description?: string;
    prompt?: string;
    background?: boolean;
    variant?: string;
    path?: string;
  };
  rawOutput?: { output?: string; subagent_id?: string; subagent_type?: string };
  _meta?: { 'x.ai/tool': { name: string; kind?: string } };
  content?: { type: 'text'; text: string } | { type: 'text'; text: string }[];
  child_session_id?: string;
  description?: string;
  subagent_type?: string;
  output?: string;
  will_wake?: boolean;
  tool_name?: string;
  messageId?: string;
  senderSessionId?: string;
  recipientSessionId?: string;
  sessionId?: string;
  state?: { state: string; stopReason?: string };
};

const notification = (
  method: string,
  update: Wire,
  sessionId = parent,
): AnyMessage => ({
  jsonrpc: '2.0',
  method,
  params: { sessionId, update },
});

const spawnTool = (
  description: string,
  task = prompt,
  toolCallId = 'call-1',
): AnyMessage =>
  notification(sessionMethod, {
    sessionUpdate: 'tool_call',
    toolCallId,
    title: spawnName,
    rawInput: { description, prompt: task, background: false },
    _meta: toolMeta,
  });

const spawned = (
  description: string,
  sessionId = child,
  subagentType = 'general-purpose',
): AnyMessage =>
  notification(vendorMethod, {
    sessionUpdate: 'subagent_spawned',
    child_session_id: sessionId,
    description,
    subagent_type: subagentType,
  });

const finished = (text = output, extra: Partial<Wire> = {}): AnyMessage =>
  notification(vendorMethod, {
    ...extra,
    sessionUpdate: 'subagent_finished',
    child_session_id: child,
    status: extra.status ?? 'completed',
    output: text,
    will_wake: extra.will_wake ?? false,
  });

const running = notification(sessionMethod, {
  sessionUpdate: subagentUpdate,
  sessionId: child,
  title,
  state: { state: 'running' },
});

const sessionMessage = ({
  kind,
  sessionId,
  childId = child,
  text = kind === 'task' ? prompt : output,
}: {
  kind: 'task' | 'result';
  sessionId: string;
  childId?: string;
  text?: string;
}): AnyMessage =>
  notification(
    sessionMethod,
    {
      sessionUpdate: 'session_message',
      messageId: `${childId}:${kind}`,
      senderSessionId: kind === 'result' ? childId : parent,
      recipientSessionId: kind === 'result' ? parent : childId,
      content: [{ type: 'text', text }],
    },
    sessionId,
  );

const task = sessionMessage({ kind: 'task', sessionId: parent });

const childTask = sessionMessage({ kind: 'task', sessionId: child });

const result = sessionMessage({ kind: 'result', sessionId: parent });

const childResult = sessionMessage({ kind: 'result', sessionId: child });

const ended = (stopReason: string): AnyMessage =>
  notification(sessionMethod, {
    sessionUpdate: subagentUpdate,
    sessionId: child,
    state: { state: 'idle', stopReason },
  });

type Translator = {
  translate: (message: AnyMessage) => AnyMessage[];
  rejected: () => number;
};

const translator = (): Translator => {
  const rejections = createRejectionCounter('grok spawns');
  const subagents = new GrokSpawnSubagents(rejections);

  return {
    translate: (update): AnyMessage[] => subagents.received(update),
    rejected: (): number => rejections.count(),
  };
};

const start = (translate: Translator['translate']): void => {
  translate(spawnTool(title));
  translate(spawned(title));
};

it('turns a spawn into a running Subagent and posts the prompt on the child session', () => {
  const { translate } = translator();

  expect(translate(spawnTool(title))).toEqual([]);
  expect(
    translate(
      notification(sessionMethod, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call-1',
        title,
        rawInput: { variant: 'Task', description: title, prompt },
        _meta: toolMeta,
      }),
    ),
  ).toEqual([]);
  expect(translate(spawned(title))).toEqual([running, task, childTask]);
});

it('posts the result on the child session and drops the completed tool call', () => {
  const { translate } = translator();

  start(translate);

  expect(translate(finished())).toEqual([
    result,
    ended('end_turn'),
    childResult,
  ]);
  expect(
    translate(
      notification(sessionMethod, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call-1',
        status: 'completed',
        rawOutput: {
          output,
          subagent_id: child,
          subagent_type: 'general-purpose',
        },
      }),
    ),
  ).toEqual([]);
});

it('matches each spawn to the tool call with the same description', () => {
  const { translate } = translator();
  const spec = 'Spec review';
  const specChild = 'child-spec';
  const specPrompt = 'Review the spec.';

  translate(
    spawnTool('Standards review', 'Review the standards.', 'call-standards'),
  );
  translate(spawnTool(spec, specPrompt, 'call-spec'));

  expect(translate(spawned(spec, specChild))).toEqual([
    notification(sessionMethod, {
      sessionUpdate: subagentUpdate,
      sessionId: specChild,
      title: spec,
      state: { state: 'running' },
    }),
    sessionMessage({
      kind: 'task',
      sessionId: parent,
      childId: specChild,
      text: specPrompt,
    }),
    sessionMessage({
      kind: 'task',
      sessionId: specChild,
      childId: specChild,
      text: specPrompt,
    }),
  ]);
});

it('names an explore spawn with that role', () => {
  const { translate } = translator();

  translate(spawnTool(title));

  expect(translate(spawned(title, child, 'explore'))[0]).toEqual(
    notification(sessionMethod, {
      sessionUpdate: subagentUpdate,
      sessionId: child,
      title,
      description: 'Explore',
      state: { state: 'running' },
    }),
  );
});

it('ends a failed spawn with the error stop reason', () => {
  const { translate } = translator();

  start(translate);

  expect(translate(finished(output, { status: 'failed' }))).toEqual([
    result,
    ended('error'),
    childResult,
  ]);
});

it('leaves a spawn that will wake running', () => {
  const { translate } = translator();

  start(translate);

  expect(translate(finished(output, { will_wake: true }))).toEqual([
    result,
    childResult,
  ]);
});

it('sends no prompt when the spawn has none', () => {
  const { translate } = translator();

  expect(
    translate(
      notification(sessionMethod, {
        sessionUpdate: 'tool_call',
        toolCallId: 'call-1',
        title: spawnName,
        rawInput: { description: title },
        _meta: toolMeta,
      }),
    ),
  ).toEqual([]);
  expect(translate(spawned(title))).toEqual([running]);
});

it.each([
  notification(sessionMethod, {
    sessionUpdate: 'tool_call',
    toolCallId: 'read-1',
    title: 'Read file',
    rawInput: { path: 'a.ts' },
  }),
  notification(sessionMethod, {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'Hello' },
  }),
  notification(vendorMethod, {
    sessionUpdate: 'hook_execution',
    tool_name: spawnName,
  }),
])('passes every other message through unchanged', (update) => {
  const { translate, rejected } = translator();

  expect(translate(update)).toEqual([update]);
  expect(rejected()).toBe(0);
});

it('rejects, reports and counts a spawn without a child session id', () => {
  using _ = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { translate, rejected } = translator();

  expect(
    translate(
      notification(vendorMethod, {
        sessionUpdate: 'subagent_spawned',
        description: title,
      }),
    ),
  ).toEqual([]);
  expect(rejected()).toBe(1);
});
