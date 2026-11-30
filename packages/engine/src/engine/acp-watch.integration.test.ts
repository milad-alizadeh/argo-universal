import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAlive, startChild } from '@repo/process';
import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const WorkerExited = z.object({
  type: z.literal('worker-exited'),
  watch: z.string(),
  observation: z.string(),
});

const Observation = z.object({
  workerPid: z.number().int().positive(),
  messages: z.array(z.unknown()),
});

it('keeps Node watch reporting in the Engine and off an ACP Agent’s worker IPC', async () => {
  const home = await mkdtemp(join(tmpdir(), 'argo-acp-watch-'));

  const engine = startChild(
    {
      label: 'Watch test Engine',
      entry: fileURLToPath(
        new URL('../../mocks/acp-watch-engine.ts', import.meta.url),
      ),
      execArgv: ['--import', import.meta.resolve('tsx'), '--watch'],
      args: [home],
      env: { SHELL: '/bin/sh', NODE_OPTIONS: undefined },
    },
    { messages: true, output: 'tail' },
  );

  onTestFinished(async () => {
    await engine.stop(1000);
    await rm(home, { recursive: true, force: true });
  });

  let outcome: z.infer<typeof WorkerExited> | undefined;
  engine.onMessage((message) => {
    const parsed = WorkerExited.safeParse(message);

    if (parsed.success) outcome = parsed.data;
  });
  const result = await engine.waitUntil(() => outcome);
  const worker = Observation.parse(JSON.parse(result.observation));

  expect(result.watch).toBe('1');
  expect(worker.messages).toEqual([{ ready: true }]);
  expect(isAlive(worker.workerPid)).toBe(false);
}, 40_000);
