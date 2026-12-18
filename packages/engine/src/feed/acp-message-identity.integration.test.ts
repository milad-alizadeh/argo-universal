import { feedScenario } from '@repo/mocks/agent/feed-scenarios';
import { assert, expect, it, vi } from 'vitest';
import {
  openAcpFeedSession,
  waitForAcpSessionIdle,
  type AcpFeedUpdates,
} from '#mocks/acp-feed';

it('an explicit message identity preserves its settled Turn and reports a later content update', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

  const updates: AcpFeedUpdates = [
    {
      sessionUpdate: 'agent_message_chunk',
      messageId: 'shared',
      content: { type: 'text', text: 'First 😀' },
    },
  ];

  const scenario = feedScenario(updates);
  const { host, sessionId } = await openAcpFeedSession(scenario);
  const first = await host.caller.feed.page({ sessionId, direction: 'tail' });
  const firstMessage = first.rows[1];
  assert(firstMessage);
  scenario.steps = feedScenario([
    {
      sessionUpdate: 'agent_message_chunk',
      messageId: 'shared',
      content: { type: 'text', text: ' continued' },
    },
  ]).steps;
  await host.caller.session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'Continue the entity' }],
  });
  await waitForAcpSessionIdle(host, sessionId);
  const second = await host.caller.feed.page({ sessionId, direction: 'tail' });
  expect(
    second.rows.filter((row) => row.sessionUpdate === 'agent_message'),
  ).toMatchObject([
    {
      id: firstMessage.id,
      messageId: 'shared',
      turnId: firstMessage.turnId,
      position: 1,
      revision: firstMessage.revision,
      state: 'settled',
      content: [{ type: 'text', text: 'First 😀' }],
    },
  ]);
  expect(
    second.rows.filter((row) => row.sessionUpdate === 'user_message'),
  ).toHaveLength(2);
  expect(errors.mock.calls).toEqual([
    [expect.stringContaining('ACP update belongs to a settled Turn')],
  ]);
});

// Cursor sends every text segment of a Turn with no message id, with its Tool calls between them.
const cursorTurn: AcpFeedUpdates = [
  {
    sessionUpdate: 'agent_thought_chunk',
    content: { type: 'text', text: 'Reading the history first.' },
  },
  {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: "I'll wait a few minutes" },
  },
  {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: ' and check again.' },
  },
  {
    sessionUpdate: 'tool_call',
    toolCallId: 'toolu_vrtx_01LRGDcRaDjNjNfPN7dRuQh2',
    title: '`uptime`',
    kind: 'execute',
    status: 'pending',
  },
  {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'toolu_vrtx_01LRGDcRaDjNjNfPN7dRuQh2',
    status: 'completed',
  },
  {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'While the load drops, I read the code.' },
  },
  {
    sessionUpdate: 'tool_call',
    toolCallId: 'toolu_vrtx_01F5fMLj1HytUD6yFNzWFtnv',
    title: 'Read AGENTS.md',
    kind: 'read',
    status: 'completed',
  },
  {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'The audit is finished.\n\n**What' },
  },
  {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: ' I added.**\n\n- A new section' },
  },
];

it('idless text segments separated by Tool calls become messages in their places', async () => {
  const { host, sessionId } = await openAcpFeedSession(cursorTurn);

  const { rows } = await host.caller.feed.page({
    sessionId,
    direction: 'tail',
  });

  expect(
    rows.map((row) =>
      row.sessionUpdate === 'agent_message'
        ? row.content.map((block) => block.type === 'text' && block.text)
        : row.sessionUpdate,
    ),
  ).toEqual([
    'user_message',
    'agent_thought',
    ["I'll wait a few minutes and check again."],
    'tool_call_update',
    ['While the load drops, I read the code.'],
    'tool_call_update',
    ['The audit is finished.\n\n**What I added.**\n\n- A new section'],
    'notice',
  ]);
});

it('equal idless replies in successive Turns remain distinct messages', async () => {
  const { host, sessionId } = await openAcpFeedSession([
    {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'Equal' },
    },
  ]);

  await host.caller.session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'Again' }],
  });
  await waitForAcpSessionIdle(host, sessionId);

  const messages = (
    await host.caller.feed.page({ sessionId, direction: 'tail' })
  ).rows.filter((row) => row.sessionUpdate === 'agent_message');

  expect(messages).toMatchObject([
    { position: 1, content: [{ text: 'Equal' }] },
    { position: 4, content: [{ text: 'Equal' }] },
  ]);
  const [first, second] = messages;
  assert(first);
  assert(second);
  expect(first.id).not.toBe(second.id);
  expect(first.turnId).not.toBe(second.turnId);
});
