import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { expect, it, onTestFinished, vi } from 'vitest';
import { RunUpdates } from './run-updates';

function status(name: string): RunStatusResult {
  return {
    configurations: [
      {
        name,
        command: 'pnpm dev',
        status: 'stopped',
        port: null,
        url: null,
        exitCode: null,
        startedAt: null,
      },
    ],
  };
}

it('reads an atomic configuration replacement once for two Checkout watchers', async () => {
  const checkoutPath = await mkdtemp(join(tmpdir(), 'run-updates-'));
  const directory = join(checkoutPath, '.argo');
  const config = join(directory, 'run.json');
  const temporary = join(directory, 'run.next.json');
  const checkout = { projectId: 'project', checkoutPath };
  const abort = new AbortController();
  const updates = new RunUpdates();

  await mkdir(directory);
  await writeFile(config, 'web');

  const read = vi.fn<() => Promise<RunStatusResult>>(async () =>
    status(await readFile(config, 'utf8')),
  );

  const first = updates.watch(checkout, read, abort.signal);
  const second = updates.watch(checkout, read, abort.signal);

  onTestFinished(async () => {
    abort.abort();
    await Promise.all([first.return(null), second.return(null)]);
    await rm(checkoutPath, { recursive: true, force: true });
  });

  await expect(Promise.all([first.next(), second.next()])).resolves.toEqual([
    { value: status('web'), done: false },
    { value: status('web'), done: false },
  ]);
  expect(read).toHaveBeenCalledTimes(1);

  const changed = Promise.all([first.next(), second.next()]);
  await writeFile(temporary, 'docs');
  await rename(temporary, config);

  await expect(changed).resolves.toEqual([
    { value: status('docs'), done: false },
    { value: status('docs'), done: false },
  ]);
  expect(read).toHaveBeenCalledTimes(2);
});
