import type { AnyMessage } from '@agentclientprotocol/sdk/unstable';
import { createRejectionCounter } from '@repo/machine-log';
import { describe, expect, it, vi } from 'vitest';
import { advertiseAsyncTasks, createAsyncTaskReader } from './async-tasks';

// An update as the Agent writes it, before any reader has checked it.
type WireUpdate = {
  sessionUpdate: string;
  asyncTaskId?: string;
  [field: string]: WireValue;
};

type WireValue = string | number | boolean | undefined | WireUpdateValue;

type WireUpdateValue = { [field: string]: WireValue } | WireValue[];

const notification = (update: WireUpdate): AnyMessage => ({
  jsonrpc: '2.0',
  method: 'session/update',
  params: { sessionId: 'session-1', update },
});

// What claude-agent-acp 0.113.0 sent for a real two-agent workflow.
const spawned = {
  sessionUpdate: 'async_task_spawned',
  asyncTaskId: 'wxxy405gg',
  name: 'alpha-beta',
  taskType: 'workflow',
  description: 'Two tiny haiku agents reply alpha and beta in parallel',
  showInTranscript: false,
  canStop: true,
  toolCallId: 'toolu_01Y7BxATa92WjJRVDnykt7QD',
};

const progress = {
  sessionUpdate: 'async_task_progress',
  asyncTaskId: 'wxxy405gg',
  description: 'Reply: alpha',
  lastToolName: 'alpha',
  usage: { totalTokens: 38_447, toolUses: 0, durationMs: 816 },
};

const ended = {
  sessionUpdate: 'async_task_state_update',
  asyncTaskId: 'wxxy405gg',
  state: 'completed',
  outputFilePath: 'tasks/wxxy405gg.output',
};

const read = (
  message: AnyMessage,
): ReturnType<ReturnType<typeof createAsyncTaskReader>> & {
  rejected: number;
} => {
  using _log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const rejections = createRejectionCounter('async tasks');

  return {
    ...createAsyncTaskReader(rejections)(message),
    rejected: rejections.count(),
  };
};

describe('advertiseAsyncTasks', () => {
  it('adds the JetBrains AIR asyncTasks capability and keeps other metadata', () => {
    expect(
      advertiseAsyncTasks({ terminal: true, _meta: { other: true } }),
    ).toEqual({
      terminal: true,
      _meta: {
        other: true,
        jetbrains: { air: { version: 1, capabilities: ['asyncTasks'] } },
      },
    });
  });
});

describe('createAsyncTaskReader', () => {
  it.each([spawned, progress, ended])(
    'holds back $sessionUpdate and hands it on',
    (update) => {
      const result = read(notification(update));

      expect(result).toMatchObject({
        held: true,
        notification: {
          sessionId: 'session-1',
          update: {
            sessionUpdate: update.sessionUpdate,
            asyncTaskId: 'wxxy405gg',
          },
        },
        rejected: 0,
      });
    },
  );

  it('holds back, reports and counts a malformed async task update', () => {
    const result = read(notification({ ...spawned, asyncTaskId: undefined }));

    expect(result).toEqual({ held: true, rejected: 1 });
  });

  it('lets every other message through', () => {
    const result = read(
      notification({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'Hello' },
      }),
    );

    expect(result).toEqual({ held: false, rejected: 0 });
  });
});
