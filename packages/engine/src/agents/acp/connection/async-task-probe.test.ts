import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordAsyncTask, withAsyncTaskProbe } from './async-task-probe';

const update = (sessionUpdate: string) => ({
  jsonrpc: '2.0' as const,
  method: 'session/update',
  params: { sessionId: 's1', update: { sessionUpdate, asyncTaskId: 't1' } },
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('withAsyncTaskProbe', () => {
  it('leaves the capabilities alone unless ARGO_ASYNC_TASKS is 1', () => {
    const capabilities = { _meta: { terminal_output_delta: true } };

    expect(withAsyncTaskProbe(capabilities)).toBe(capabilities);
  });

  it('advertises JetBrains AIR asyncTasks next to the existing meta', () => {
    vi.stubEnv('ARGO_ASYNC_TASKS', '1');

    expect(
      withAsyncTaskProbe({ _meta: { terminal_output_delta: true } }),
    ).toEqual({
      _meta: {
        terminal_output_delta: true,
        jetbrains: { air: { version: 1, capabilities: ['asyncTasks'] } },
      },
    });
  });
});

describe('recordAsyncTask', () => {
  it('holds back async task updates and appends them to the log', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'async-tasks-')), 'log.jsonl');
    vi.stubEnv('ARGO_ASYNC_TASKS_LOG', log);

    expect(recordAsyncTask(update('async_task_spawned'))).toBe(true);
    expect(recordAsyncTask(update('async_task_state_update'))).toBe(true);

    const lines = readFileSync(log, 'utf8').trim().split('\n');
    expect(lines.map((line) => JSON.parse(line).message)).toEqual([
      update('async_task_spawned'),
      update('async_task_state_update'),
    ]);
  });

  it('passes every other message through', () => {
    expect(recordAsyncTask(update('tool_call'))).toBe(false);
    expect(recordAsyncTask({ jsonrpc: '2.0', id: 1, result: {} })).toBe(false);
  });
});
