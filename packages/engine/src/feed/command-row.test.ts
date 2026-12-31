import { FeedUpdate } from '@repo/contracts';
import { expect, it } from 'vitest';
import { commandFeedRow } from './command-row';

const verify = 'pnpm verify';

const running = {
  rowId: 'row-1',
  command: verify,
  cwd: '/checkout',
  output: 'running tests',
  startedAt: 10,
};

it('writes a row the Feed draws as a Shell card, open while the command runs', () => {
  const row = commandFeedRow(running);

  expect(FeedUpdate.parse(row)).toMatchObject({
    id: 'row-1',
    sessionUpdate: 'tool_call_update',
    toolCallId: 'row-1',
    kind: 'execute',
    status: 'in_progress',
    state: 'open',
    title: verify,
    content: [
      {
        type: 'terminal',
        command: verify,
        cwd: '/checkout',
        output: 'running tests',
      },
    ],
  });
});

it('says the person ran it, so the row never reads as the Agent’s own command', () => {
  expect(commandFeedRow(running)._meta?.argo).toMatchObject({
    ranByPerson: true,
    startedAt: 10,
  });
});

it('settles a command that exited well as completed', () => {
  const row = commandFeedRow({
    ...running,
    output: 'done',
    exitCode: 0,
    endedAt: 40,
  });

  expect(row).toMatchObject({ status: 'completed', state: 'settled' });
  expect(row.content[0]).toMatchObject({ exitStatus: { exitCode: 0 } });
  expect(row._meta?.argo).toMatchObject({ endedAt: 40 });
});

it('settles a command that exited badly as failed', () => {
  expect(
    commandFeedRow({ ...running, exitCode: 127, endedAt: 40 }),
  ).toMatchObject({ status: 'failed', state: 'settled' });
});

// A block runs whole, so its first line names it and its card holds all of it.
it('titles a block by its first line and keeps every line in the card', () => {
  const row = commandFeedRow({ ...running, command: 'cd apps\npnpm build' });

  expect(row.title).toBe('cd apps');
  expect(row.content[0]).toMatchObject({ command: 'cd apps\npnpm build' });
});
