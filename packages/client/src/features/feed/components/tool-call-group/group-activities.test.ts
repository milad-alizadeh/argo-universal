import { expect, it } from 'vitest';
import type { FeedGroup } from '../../view/feed-view';
import { runningRead, toolCallGroupMock } from '../tool-call.mocks';
import {
  bodyLiveCall,
  headerLiveCall,
  liveHeaderOf,
  liveToolCall,
  titledLiveCall,
  visibleActivities,
} from './group-activities';
import { awaitingApprovalGroup } from './tool-call-group-fixtures';

const { group } = awaitingApprovalGroup;

if (group.state !== 'open' || !group.live?.awaitingApproval)
  throw new Error('Recorded catalog needs a live Tool call awaiting approval');

const withHeader = {
  ...group,
  liveHeader: {
    text: group.live.toolCall.title,
    source: {
      type: 'tool_call' as const,
      toolCallId: group.live.toolCall.toolCallId,
    },
    startedAt: null,
  },
};

it('keeps approval ownership when a Tool call live header is still present', () => {
  expect(liveToolCall(withHeader)?.awaitingApproval).toBe(true);
  expect(liveHeaderOf(withHeader)).toBeUndefined();
});

const describedRead: FeedGroup = {
  type: 'group',
  id: runningRead.id,
  title: 'Read 1 file',
  state: 'open',
  live: { toolCall: runningRead, awaitingApproval: false },
  liveHeader: {
    text: 'Inspecting the greeting',
    source: { type: 'tool_call', toolCallId: runningRead.toolCallId },
    startedAt: null,
  },
  items: [
    {
      type: 'exploration',
      id: runningRead.id,
      state: 'open',
      toolCalls: [runningRead],
    },
  ],
};

it('keeps a read disclosure when the live header adds a different description', () => {
  expect(titledLiveCall(describedRead)).toBeUndefined();
  expect(visibleActivities(describedRead)).toEqual(describedRead.items);
});

const { running } = toolCallGroupMock;

if (running.items.filter((item) => item.type !== 'thought').length < 2)
  throw new Error('Recorded catalog needs a running call behind other rows');

it('keeps a running call behind other rows as a row of its own', () => {
  expect(headerLiveCall(running)).toBeDefined();
  expect(bodyLiveCall(running)).toBeUndefined();
  expect(visibleActivities(running)).toEqual(
    running.items.filter((item) => item.type !== 'thought'),
  );
});

it('keeps expandable details for a leading MCP call with only its identity', () => {
  const row = {
    ...runningRead,
    name: 'get_screenshot',
    title: 'figma-a4f29d83: get_screenshot',
    kind: 'other' as const,
    content: [],
    rawInput: undefined,
    rawOutput: undefined,
  };

  const item = { type: 'tool_call' as const, row };

  const group: FeedGroup = {
    type: 'group',
    id: row.id,
    title: 'Called 1 tool',
    state: 'open',
    live: { toolCall: row, awaitingApproval: false },
    liveHeader: {
      text: row.title,
      source: { type: 'tool_call', toolCallId: row.toolCallId },
      startedAt: null,
    },
    items: [item],
  };

  expect(headerLiveCall(group)?.toolCall).toBe(row);
  expect(visibleActivities(group)).toEqual([item]);
});
