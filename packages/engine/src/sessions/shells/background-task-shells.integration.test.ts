import { expect, it, onTestFinished, vi } from 'vitest';
import { launchedResult, reportedCommand } from '#mocks/acp-terminal-output';
import { sender, writeTaskFile } from '#mocks/adapter-shells';
import { openMemoryShells, type MemoryShells } from '#mocks/memory-shells';

const call = 'toolu-1';

const task = 'b1';

const launch = async (
  beforeResult: (memory: MemoryShells) => void = () => {},
): Promise<MemoryShells> => {
  const memory = openMemoryShells();
  // The command still runs when a test ends, so its output is no longer read.
  onTestFinished(() => memory.shells.close('lost'));
  const send = sender(memory.notify);
  const path = await writeTaskFile('');
  send(reportedCommand(call, { command: 'sleep 90', run_in_background: true }));
  memory.report({
    sessionUpdate: 'async_task_spawned',
    asyncTaskId: task,
    name: 'Sleep',
    taskType: 'shell',
    toolCallId: call,
    canStop: true,
  });
  beforeResult(memory);
  send(launchedResult(call, path));

  return memory;
};

function ending(memory: MemoryShells, state: string): void {
  memory.report({
    sessionUpdate: 'async_task_state_update',
    asyncTaskId: task,
    state,
  });
}

// Longer than a reported exit waits for the task file's exit line.
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 1500));

it('keeps a background command running past the exit its launch reports', async (): Promise<void> => {
  const memory = await launch();

  await settle();

  expect(memory.changes.at(-1)).toMatchObject({ status: 'running' });
});

it.each([
  ['completed', 'exited'],
  ['stopped', 'stopped'],
])(
  'ends the Shell when its task is %s',
  async (state, status): Promise<void> => {
    const memory = await launch();

    ending(memory, state);

    await vi.waitFor(
      () => expect(memory.changes.at(-1)).toMatchObject({ status }),
      { timeout: 3000 },
    );
  },
);

it('stops the command through its task', async (): Promise<void> => {
  const memory = await launch();

  await memory.shells.stop(call);

  expect(memory.stoppedTasks).toEqual([task]);
});

it('can stop the command only while its task runs', async (): Promise<void> => {
  const memory = await launch();
  expect(memory.shells.canStop(call)).toBe(true);

  ending(memory, 'stopped');

  expect(memory.shells.canStop(call)).toBe(false);
});

it('records a task that ends before its launch result is read as stopped', async (): Promise<void> => {
  const memory = await launch((reported) => ending(reported, 'stopped'));

  await vi.waitFor(
    () => expect(memory.changes.at(-1)).toMatchObject({ status: 'stopped' }),
    { timeout: 3000 },
  );
});
