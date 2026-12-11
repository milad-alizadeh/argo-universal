import type { SessionUpdate, ToolCallUpdate } from '@repo/contracts';
import { operationFeedRowId } from '@repo/contracts/operations';
import { expect, it } from 'vitest';
import { recordedAcpContent } from '../../../lib/product/acp-feed-content.mocks';
import { call } from './feed-row-facts.mocks';
import { toFeedView } from './to-feed-view';

const { snapshot } = recordedAcpContent('agent-1');

const turnId = 'turn-1';

// The Engine's row for a `session.new` call; once it completes its result names the Session it started.
const startCall = (
  n: number,
  status: ToolCallUpdate['status'],
  turn = turnId,
): ToolCallUpdate =>
  call({
    id: operationFeedRowId(`start-${n}`),
    toolCallId: `start-${n}`,
    turnId: turn,
    position: n,
    name: 'session.new',
    title: 'Start Session',
    kind: 'other',
    state: status === 'in_progress' ? 'open' : 'settled',
    status,
    rawInput: { prompt: [{ type: 'text', text: `Fix ${n}` }] },
    ...(status === 'completed' && { rawOutput: { sessionId: `started-${n}` } }),
  });

const readCall = (n: number): ToolCallUpdate =>
  call({
    id: `read-${n}`,
    toolCallId: `read-${n}`,
    turnId,
    position: n,
    kind: 'read',
    title: 'Read file',
    state: 'settled',
    status: 'completed',
  });

const startedIds = (rows: SessionUpdate[]): string[][] =>
  toFeedView(rows, snapshot).items.flatMap((item) =>
    item.type === 'started_sessions'
      ? [item.sessions.map(({ sessionId }) => sessionId)]
      : [],
  );

type Item = ReturnType<typeof toFeedView>['items'][number];

// The Tool calls an item draws: its own, an Exploration's, or a group's.
const callsOf = (item: Item): string[] => {
  if (item.type === 'tool_call') return [item.row.id];

  if (item.type === 'exploration') return item.toolCalls.map(({ id }) => id);

  return item.type === 'group' ? item.items.flatMap(callsOf) : [];
};

const toolCallIds = (rows: SessionUpdate[]): string[] =>
  toFeedView(rows, snapshot).items.flatMap(callsOf);

it('draws a started Session as its row, not a Tool call', () => {
  const items = toFeedView([startCall(1, 'completed')], snapshot).items;

  expect(items).toEqual([
    expect.objectContaining({ type: 'started_sessions' }),
  ]);
  expect(startedIds([startCall(1, 'completed')])).toEqual([['started-1']]);
});

it('puts Sessions started one after another together, in the order they started', () => {
  expect(
    startedIds([
      startCall(1, 'completed'),
      startCall(2, 'completed'),
      startCall(3, 'completed'),
    ]),
  ).toEqual([['started-1', 'started-2', 'started-3']]);
});

it('starts again after other work comes between two starts', () => {
  expect(
    startedIds([
      startCall(1, 'completed'),
      readCall(2),
      startCall(3, 'completed'),
    ]),
  ).toEqual([['started-1'], ['started-3']]);
});

it('keeps starts together across a thought, which draws nothing', () => {
  const thought: SessionUpdate = {
    id: 'thought-2',
    sessionId: 'session',
    turnId,
    position: 2,
    revision: 1,
    state: 'settled',
    sessionUpdate: 'agent_thought',
    messageId: 'thought-2',
    content: [{ type: 'text', text: 'One more.' }],
  };

  expect(
    startedIds([startCall(1, 'completed'), thought, startCall(3, 'completed')]),
  ).toEqual([['started-1', 'started-3']]);
});

it('never joins starts from two Turns', () => {
  expect(
    startedIds([
      startCall(1, 'completed', 'turn-1'),
      startCall(2, 'completed', 'turn-2'),
    ]),
  ).toEqual([['started-1'], ['started-2']]);
});

it.each(['in_progress', 'failed', 'cancelled'] as const)(
  'keeps a %s start as its Tool call, since it names no Session',
  (status) => {
    expect(startedIds([startCall(1, status)])).toEqual([]);
    expect(toolCallIds([startCall(1, status)])).toEqual([
      operationFeedRowId('start-1'),
    ]);
  },
);

it("keeps each start's call, to draw where no Session row can", () => {
  const item = toFeedView(
    [startCall(1, 'completed'), startCall(2, 'completed')],
    snapshot,
  ).items[0];

  expect(item).toMatchObject({
    type: 'started_sessions',
    id: operationFeedRowId('start-1'),
    sessions: [
      { sessionId: 'started-1', row: { id: operationFeedRowId('start-1') } },
      { sessionId: 'started-2', row: { id: operationFeedRowId('start-2') } },
    ],
  });
});

it('draws a start between Tool calls outside their group, keeping both calls', () => {
  const rows = [readCall(1), startCall(2, 'completed'), readCall(3)];

  expect(startedIds(rows)).toEqual([['started-2']]);
  expect(toolCallIds(rows)).toEqual(['read-1', 'read-3']);
});

it('carries the destination Server on a Session started through a paired Connection', () => {
  const remote = { ...startCall(2, 'completed'), rawInput: { server: 'mini' } };
  const items = toFeedView([startCall(1, 'completed'), remote], snapshot).items;

  expect(items).toMatchObject([
    {
      type: 'started_sessions',
      sessions: [
        { sessionId: 'started-1' },
        { sessionId: 'started-2', serverId: 'mini' },
      ],
    },
  ]);
});
