import type { ToolCallUpdate } from '@repo/contracts';
import { recordedFeedMocks } from '@repo/mocks/app';
import { expect, it } from 'vitest';
import {
  firstReadId,
  workMocks,
  commandRow,
} from '../../../../mocks/feed-view.mocks';
import { toFeedView } from './to-feed-view';

const missingThought = 'Recording needs a thought';

it.each(workMocks)(
  'leaves a single command unwrapped while the Live header owns thinking for $agent',
  ({ rows, snapshot }) => {
    const source = recordedFeedMocks
      .flatMap((mock) => mock.rows)
      .find((row) => row.sessionUpdate === 'agent_thought');

    if (!source) throw new Error(missingThought);
    const thought = { ...source, state: 'open' as const };
    const row = commandRow(rows);
    const view = toFeedView([row, thought], snapshot);
    expect(view.items).toEqual([
      { type: 'tool_call', row },
      { type: 'thought', row: thought },
    ]);
  },
);

it.each(workMocks)(
  'combines reads across thoughts for $agent',
  ({ rows, snapshot }) => {
    const source = commandRow(rows);

    const first: ToolCallUpdate = {
      ...source,
      id: firstReadId,
      _meta: {
        argo: {
          commandActions: [{ type: 'read', command: 'read', path: 'a.ts' }],
        },
      },
    };

    const second: ToolCallUpdate = {
      ...first,
      id: 'second-read',
      _meta: {
        argo: {
          commandActions: [{ type: 'read', command: 'read', path: 'b.ts' }],
        },
      },
    };

    const thought = recordedFeedMocks
      .flatMap((mock) => mock.rows)
      .find((row) => row.sessionUpdate === 'agent_thought');

    if (!thought) throw new Error(missingThought);
    const view = toFeedView([first, thought, second], snapshot);
    expect(view.items).toEqual([
      {
        type: 'group',
        id: firstReadId,
        title: 'Read 2 files',
        state: 'settled',
        items: [
          {
            type: 'exploration',
            id: firstReadId,
            state: 'settled',
            toolCalls: [first, second],
          },
          { type: 'thought', row: thought },
        ],
      },
    ]);
  },
);

// A thought before a lone call draws nothing, so the call keys its group: settling alone, it keeps the same row.
it.each(workMocks)(
  'keys a group by its call, not the thought before it, for $agent',
  ({ rows, snapshot }) => {
    const thought = recordedFeedMocks
      .flatMap((mock) => mock.rows)
      .find((row) => row.sessionUpdate === 'agent_thought');

    if (!thought) throw new Error(missingThought);
    const row = commandRow(rows);

    const second: ToolCallUpdate = {
      ...row,
      id: 'second-call',
      toolCallId: 'second-call',
    };

    const [group] = toFeedView([thought, row, second], snapshot).items;

    expect(group).toMatchObject({ type: 'group', id: row.id });
  },
);
