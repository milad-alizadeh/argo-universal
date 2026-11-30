import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAlive, startChild } from '@repo/process';
import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';
import { processIsRunning } from '#mocks/shell-process';

const WorkerObserved = z.object({
  type: z.literal('worker-observed'),
  enginePid: z.number().int().positive(),
  agentPid: z.number().int().positive(),
  watch: z.string(),
  workerPid: z.number().int().positive(),
  messages: z.array(z.unknown()),
});

async function observeWorker(
  holdWorker = false,
): Promise<z.infer<typeof WorkerObserved>> {
  const home = await mkdtemp(join(tmpdir(), 'argo-acp-watch-'));
  const engine = startChild(
    {
      label: 'Watch test Engine',
      entry: fileURLToPath(
        new URL('../../mocks/acp-watch-engine.ts', import.meta.url),
      ),
      execArgv: ['--import', import.meta.resolve('tsx'), '--watch'],
      args: [home, ...(holdWorker ? ['--hold-worker'] : [])],
      env: { SHELL: '/bin/sh', NODE_OPTIONS: undefined },
    },
    { messages: true, output: 'tail' },
  );
  let outcome: z.infer<typeof WorkerObserved> | undefined;
  onTestFinished(async () => {
    await engine.stop(1000);
    if (holdWorker && outcome) {
      for (const pid of [outcome.agentPid, outcome.workerPid])
        if (processIsRunning(pid)) process.kill(pid, 'SIGKILL');
    }
    await rm(home, { recursive: true, force: true });
  });

  engine.onMessage((message) => {
    const parsed = WorkerObserved.safeParse(message);
    if (parsed.success) outcome = parsed.data;
  });
  return engine.waitUntil(() => outcome);
}

it('keeps Node watch reporting in the Engine and off an ACP Agent’s worker IPC', async () => {
  const result = await observeWorker();

  expect(result.watch).toBe('1');
  expect(result.messages).toEqual([{ ready: true }]);
  expect(isAlive(result.workerPid)).toBe(false);
}, 40_000);

it('reaps the Agent group when a watched Engine dies before shutdown', async () => {
  const { agentPid, enginePid, workerPid } = await observeWorker(true);
  expect(isAlive(agentPid)).toBe(true);
  expect(isAlive(workerPid)).toBe(true);

  process.kill(enginePid, 'SIGKILL');

  await expect
    .poll(() => [processIsRunning(agentPid), processIsRunning(workerPid)])
    .toEqual([false, false]);
}, 40_000);
