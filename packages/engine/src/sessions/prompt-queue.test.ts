import { QueuedPrompt, type SentPromptSender } from '@repo/contracts';
import { expect, it } from 'vitest';
import { changePromptQueue } from './prompt-queue';
import type { QueueContext } from './queue-command-types';
import { withdrawRow } from './queue-withdraw';

const conversation: SentPromptSender = { type: 'conversation' };

const followUp = 'Also check the tests';

const plugin: SentPromptSender = {
  type: 'plugin',
  pluginId: 'prompter',
  title: 'Prompter',
};

const waiting = (sender?: SentPromptSender): QueuedPrompt =>
  QueuedPrompt.parse({
    id: 'q1',
    prompt: [{ type: 'text', text: 'Pull the logs' }],
    revision: 0,
    ...(sender && { sender }),
  });

const queueOf = (
  row: QueuedPrompt,
  context: Partial<QueueContext> = {},
): QueueContext => ({
  promptQueue: { items: [row], pauseReason: null },
  queueHolds: {},
  dispatchingQueueId: null,
  ...context,
});

// Where an appended request landed: the row's id, and how many rows the queue then has.
type Landing = { landed: string; rows: number };

// Appends a request from `sender` and answers where it landed.
function append(context: QueueContext, sender: SentPromptSender): Landing {
  let landed = '';

  const change = changePromptQueue(
    context,
    {
      action: 'append',
      prompt: [{ type: 'text', text: followUp }],
      sender,
      queuedId: 'q2',
      landed: (id) => (landed = id),
    },
    { createId: () => 'unused', now: () => 0 },
  );

  return { landed, rows: change.promptQueue.items.length };
}

it('joins a Conversation request to the Conversation Prompt still waiting', () => {
  expect(append(queueOf(waiting(conversation)), conversation)).toEqual({
    landed: 'q1',
    rows: 1,
  });
});

it.each([
  [
    'held for editing',
    queueOf(waiting(conversation), { queueHolds: { q1: 't' } }),
  ],
  ['starting', queueOf(waiting(conversation), { dispatchingQueueId: 'q1' })],
  ['the person’s own', queueOf(waiting())],
  ['a Plugin’s', queueOf(waiting(plugin))],
])(
  'queues a Conversation request on its own when the waiting Prompt is %s',
  (_name, context) => {
    expect(append(context, conversation)).toEqual({ landed: 'q2', rows: 2 });
  },
);

it('keeps a paused queue’s Conversation Prompt as it is and queues new speech on its own', () => {
  const paused = queueOf(waiting(conversation), {
    promptQueue: {
      items: [waiting(conversation)],
      pauseReason: 'Server restarted',
    },
  });

  const change = changePromptQueue(
    paused,
    {
      action: 'append',
      prompt: [{ type: 'text', text: followUp }],
      sender: conversation,
      queuedId: 'q2',
    },
    { createId: () => 'unused', now: () => 0 },
  );

  expect(change.promptQueue.pauseReason).toBe('Server restarted');
  expect(
    change.promptQueue.items.map(({ id, prompt }) => ({ id, prompt })),
  ).toEqual([
    { id: 'q1', prompt: [{ type: 'text', text: 'Pull the logs' }] },
    { id: 'q2', prompt: [{ type: 'text', text: followUp }] },
  ]);
});

it('never joins a Plugin’s request to the Conversation’s Prompt', () => {
  expect(append(queueOf(waiting(conversation)), plugin)).toEqual({
    landed: 'q2',
    rows: 2,
  });
});

it('records when the Server queued a new row', () => {
  const change = changePromptQueue(
    queueOf(waiting()),
    { action: 'append', prompt: [{ type: 'text', text: 'Then deploy' }] },
    { createId: () => 'q2', now: () => 1_700_000_000_000 },
  );

  expect(change.promptQueue.items.at(-1)?.queuedAt).toBe(1_700_000_000_000);
});

const pausedReason = 'Turn stopped';

it('clears pauseReason when deleting the last Prompt from a paused queue', () => {
  const paused = queueOf(waiting(), {
    promptQueue: { items: [waiting()], pauseReason: pausedReason },
  });

  const change = changePromptQueue(
    paused,
    { action: 'delete', id: waiting().id, revision: 0 },
    { createId: () => 'unused', now: () => 0 },
  );

  expect(change.promptQueue).toEqual({ items: [], pauseReason: null });
});

it('keeps pauseReason when deleting one Prompt leaves others in a paused queue', () => {
  const second = QueuedPrompt.parse({
    id: 'q2',
    prompt: [{ type: 'text', text: followUp }],
    revision: 0,
  });

  const paused = queueOf(waiting(), {
    promptQueue: { items: [waiting(), second], pauseReason: pausedReason },
  });

  const change = changePromptQueue(
    paused,
    { action: 'delete', id: waiting().id, revision: 0 },
    { createId: () => 'unused', now: () => 0 },
  );

  expect(change.promptQueue).toEqual({
    items: [second],
    pauseReason: pausedReason,
  });
});

it('clears pauseReason when withdrawing the last Prompt from a paused queue', () => {
  const row = waiting(plugin);

  const paused = queueOf(row, {
    promptQueue: { items: [row], pauseReason: pausedReason },
  });

  const change = withdrawRow(paused, {
    action: 'withdraw',
    id: row.id,
    pluginId: 'prompter',
    decided: () => {},
  });

  expect(change.promptQueue).toEqual({ items: [], pauseReason: null });
});
