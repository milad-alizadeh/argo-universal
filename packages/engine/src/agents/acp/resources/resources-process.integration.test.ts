import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionNotification } from '@agentclientprotocol/sdk/unstable';
import { scriptedAgentCommand } from '@repo/mocks/agent/scripted-agent-launch';
import { isAlive } from '@repo/process';
import { expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
import {
  createResourceDestination,
  createResourceOpening,
  deferLaunch,
  resourceLaunch,
} from '#mocks/acp-resource';
import { processIsRunning } from '#mocks/shell-process';
import { createAcpResources, type SessionProcessAccess } from '../index';

const promptMethod = 'session/prompt';

const readProcessId = (sessionId: string): number =>
  Number(sessionId.split(':')[0]);

it('the production launch port owns a real stdio process and observes its final exit', async () => {
  const base = createResourceOpening();
  const resources = createAcpResources();
  onTestFinished(() => resources.shutdown());
  vi.stubEnv('ARGO_AMBIENT_VALUE', 'ambient');
  vi.stubEnv('NODE_ENV', 'test');

  const lease = await resources.open({
    ...base,
    launch: deferLaunch({
      ...resourceLaunch,
      ...scriptedAgentCommand('reply'),
      cwd: process.cwd(),
      env: { ARGO_LAUNCH_VALUE: 'captured' },
    }),
  });

  expect(lease.initialization.protocolVersion).toBe(1);
  const environment = lease.initialization._meta?.['environment'];
  expect(environment).toMatchObject({ ARGO_LAUNCH_VALUE: 'captured' });
  expect(process.kill(readProcessId(lease.sessionId), 0)).toBe(true);
  await lease.close();
  await lease.released;
  expect(process.kill(readProcessId(lease.sessionId), 0)).toBe(true);
  await resources.shutdown();
  expect(() => process.kill(readProcessId(lease.sessionId), 0)).toThrow(
    'ESRCH',
  );
});

it.each([1, 4, 8])(
  '%i concurrent Sessions share one real Agent process, each receives only its own updates, and the last close keeps it alive',
  async (count) => {
    const resources = createAcpResources();
    onTestFinished(() => resources.shutdown());
    const base = createResourceOpening();

    const launch = deferLaunch({
      ...resourceLaunch,
      ...scriptedAgentCommand('reply'),
      cwd: process.cwd(),
    });

    const updates = Array.from(
      { length: count },
      (): SessionNotification[] => [],
    );

    const leases = await Promise.all(
      updates.map((received) =>
        resources.open({
          ...base,
          launch,
          destination: createResourceDestination(received),
        }),
      ),
    );

    await Promise.all(
      leases.map((lease) =>
        lease.agent.request(promptMethod, {
          sessionId: lease.sessionId,
          prompt: [{ type: 'text', text: 'Start' }],
        }),
      ),
    );
    const [last, ...others] = leases;

    if (!last) throw new Error('No Session opened');
    const agentProcess = readProcessId(last.sessionId);
    await Promise.all(others.map((lease) => lease.close()));
    const aliveWithOneSession = process.kill(agentProcess, 0);
    await last.close();
    expect({
      processes: new Set(leases.map((lease) => readProcessId(lease.sessionId)))
        .size,
      updates: updates.map((received) =>
        received.map((update) => update.sessionId),
      ),
      aliveWithOneSession,
    }).toEqual({
      processes: 1,
      updates: leases.map((lease) => [lease.sessionId]),
      aliveWithOneSession: true,
    });
    expect(process.kill(agentProcess, 0)).toBe(true);
    await resources.shutdown();
    expect(() => process.kill(agentProcess, 0)).toThrow('ESRCH');
  },
);

it('a real Agent exit reports its status and final stderr block', async () => {
  const resources = createAcpResources();
  onTestFinished(() => resources.shutdown());
  const failure = Promise.withResolvers<unknown>();

  const base = createResourceOpening({
    ...createResourceDestination(),
    failed: failure.resolve,
  });

  const lease = await resources.open({
    ...base,
    launch: deferLaunch({
      ...resourceLaunch,
      ...scriptedAgentCommand('exit-with-stderr'),
      cwd: process.cwd(),
    }),
  });

  const prompt = lease.agent.request(promptMethod, {
    sessionId: lease.sessionId,
    prompt: [{ type: 'text', text: 'Exit' }],
  });

  void prompt.catch(() => {});
  await expect(failure.promise).resolves.toMatchObject({
    message: 'Agent exited with status 17',
    stderr: 'Agent fixture failed',
  });
  await expect(prompt).rejects.toThrow(/closed|exit|stream/i);
});

it.each(['close', 'exit'] as const)(
  'reaps an Agent’s worker on %s and preserves a sibling Session’s Agent',
  async (ending) => {
    const home = await mkdtemp(join(tmpdir(), 'argo-acp-process-'));
    const marker = join(home, 'term');

    const resources = createAcpResources({
      sessionAccess: (id): SessionProcessAccess => ({
        environment: { token: id, home, cliDirectory: home },
        release: () => {},
        brokerToken: () => `broker-${id}`,
      }),
    });

    const pids: number[] = [];
    onTestFinished(async () => {
      for (const pid of pids)
        if (processIsRunning(pid)) process.kill(pid, 'SIGKILL');
      await resources.shutdown();
      await rm(home, { recursive: true, force: true });
    });
    const base = createResourceOpening();

    const first = await resources.open({
      ...base,
      sessionId: 'first',
      launch: deferLaunch({
        ...resourceLaunch,
        cwd: home,
        executable: process.execPath,
        args: [
          fileURLToPath(
            new URL('../../../../mocks/acp-process-agent.ts', import.meta.url),
          ),
          marker,
        ],
      }),
    });

    const worker = z
      .number()
      .int()
      .positive()
      .parse(first.initialization._meta?.['workerPid']);

    const agent = readProcessId(first.sessionId);
    pids.push(agent, worker);

    const sibling = await resources.open({
      ...base,
      sessionId: 'sibling',
      launch: deferLaunch({
        ...resourceLaunch,
        ...scriptedAgentCommand('reply'),
        cwd: home,
      }),
    });

    const siblingAgent = readProcessId(sibling.sessionId);
    expect(siblingAgent).not.toBe(agent);
    expect(isAlive(worker)).toBe(true);

    if (ending === 'close') await first.close();
    else process.kill(agent, 'SIGKILL');

    await expect
      .poll(() => processIsRunning(worker), { timeout: 5_000 })
      .toBe(false);
    expect(await readFile(marker, 'utf8')).toBe('SIGTERM');
    await expect.poll(() => isAlive(agent)).toBe(false);
    expect(isAlive(siblingAgent)).toBe(true);
    await expect(
      sibling.agent.request(promptMethod, {
        sessionId: sibling.sessionId,
        prompt: [{ type: 'text', text: 'Still running' }],
      }),
    ).resolves.toMatchObject({ stopReason: 'end_turn' });
  },
  15_000,
);
