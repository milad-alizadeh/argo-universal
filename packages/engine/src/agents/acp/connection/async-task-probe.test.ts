import type { AnyMessage } from '@agentclientprotocol/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advertiseAsyncTasks,
  consumeAsyncTaskUpdate,
  type WriteLine,
} from './async-task-probe';

const update = (sessionUpdate: string): AnyMessage => ({
  jsonrpc: '2.0',
  method: 'session/update',
  params: { sessionId: 's1', update: { sessionUpdate, asyncTaskId: 't1' } },
});

const asyncTaskKinds = [
  'async_task_spawned',
  'async_task_progress',
  'async_task_state_update',
];

const enable = (): void => {
  vi.stubEnv('ARGO_ASYNC_TASKS', '1');
};

// A faithful log: every written line, in order.
interface MemoryLog {
  write: WriteLine;
  kept: () => unknown[];
}

const memoryLog = (): MemoryLog => {
  const lines: string[] = [];

  return {
    write: (line) => lines.push(line),
    kept: () => lines.map((line) => JSON.parse(line).message),
  };
};

const fullDisk: WriteLine = () => {
  throw new Error('ENOSPC');
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('advertiseAsyncTasks', () => {
  it('leaves the capabilities alone unless ARGO_ASYNC_TASKS is 1', () => {
    const capabilities = { _meta: { terminal_output_delta: true } };

    expect(advertiseAsyncTasks(capabilities)).toBe(capabilities);
  });

  it('advertises JetBrains AIR asyncTasks next to the existing meta', () => {
    enable();

    expect(
      advertiseAsyncTasks({ _meta: { terminal_output_delta: true } }),
    ).toEqual({
      _meta: {
        terminal_output_delta: true,
        jetbrains: { air: { version: 1, capabilities: ['asyncTasks'] } },
      },
    });
  });
});

describe('consumeAsyncTaskUpdate', () => {
  it('passes async task updates through while the flag is off', () => {
    const log = memoryLog();

    expect(
      consumeAsyncTaskUpdate(update('async_task_spawned'), log.write),
    ).toBe(false);
    expect(log.kept()).toEqual([]);
  });

  it('keeps every async task update in the log and holds it back', () => {
    enable();
    const log = memoryLog();

    for (const kind of asyncTaskKinds)
      expect(consumeAsyncTaskUpdate(update(kind), log.write)).toBe(true);

    expect(log.kept()).toEqual(asyncTaskKinds.map(update));
  });

  it('passes every other message through', () => {
    enable();
    const log = memoryLog();

    expect(consumeAsyncTaskUpdate(update('tool_call'), log.write)).toBe(false);
    expect(
      consumeAsyncTaskUpdate({ jsonrpc: '2.0', id: 1, result: {} }, log.write),
    ).toBe(false);
  });

  it('still holds the update back when the log cannot be written', () => {
    enable();

    const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(
      consumeAsyncTaskUpdate(update('async_task_progress'), fullDisk),
    ).toBe(true);
    expect(reported).toHaveBeenCalledOnce();
  });
});
