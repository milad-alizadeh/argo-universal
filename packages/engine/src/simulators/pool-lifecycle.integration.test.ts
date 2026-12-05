import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { promptedArchiveSession } from '#mocks/archive';
import { createFakeSimulators, iphone } from '#mocks/fake-simulators';
import { createFakeTerminals, FakeTerminal } from '#mocks/fake-terminals';
import { operationCaller, runOperation } from '#mocks/operations';
import type { RunCheckout } from '../runs';
import type { DevicePool } from './simulator-ports';

// A pool that lends every Checkout a device and records whose lease ended.
function recordingPool(): DevicePool & { released: string[] } {
  const released: string[] = [];

  return {
    released,
    lease: async () => iphone.udid,
    leased: async () => iphone.udid,
    holder: () => Promise.resolve(void 0),
    owns: async () => true,
    release: async ({ checkoutPath }: RunCheckout) => {
      released.push(checkoutPath);

      return iphone.udid;
    },
    sweep: async () => {},
  };
}

interface PoolEngine {
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  terminals: ReturnType<typeof createFakeTerminals>;
  pool: ReturnType<typeof recordingPool>;
}

async function startEngine(): Promise<PoolEngine> {
  const terminals = createFakeTerminals();
  const pool = recordingPool();

  const simulators = createFakeSimulators([iphone], {
    bundleId: 'dev.argo.fixture',
    build: 'installed',
    metro: { runName: 'expo', ready: true },
  });

  const host = await startAcpEngine({
    steps: [],
    terminalSpawner: async (launch) => {
      const terminal = await terminals.spawn(launch);

      if (!(terminal instanceof FakeTerminal))
        throw new Error('The test spawner did not create a fake Terminal');

      return terminal;
    },
    simulatorPorts: { ...simulators.input, pool },
  });

  onTestFinished(terminals.end);

  return { host, terminals, pool };
}

const configure = async (directory: string): Promise<void> => {
  await mkdir(join(directory, '.argo'), { recursive: true });
  await writeFile(
    join(directory, '.argo', 'run.json'),
    JSON.stringify({
      configurations: ['expo', 'web'].map((name) => ({
        name,
        command: `pnpm ${name}`,
        ready: { pattern: 'Ready' },
      })),
    }),
  );
};

it("ends the Checkout's Simulator lease when its Session is archived", async () => {
  const { host, pool } = await startEngine();
  const created = await promptedArchiveSession(host);

  await host.caller.session.archive({ sessionId: created.sessionId });

  await expect.poll(() => pool.released).toEqual([created.path]);
});

it("ends the lease when the app's Run stops, not when another Run does", async () => {
  const { host, terminals, pool } = await startEngine();
  const created = await host.caller.session.new(emptySessionInput);
  const { checkout } = await host.caller.session.get(created);
  const { operations } = await operationCaller(host);

  await configure(checkout.path);

  const call = (
    id: 'run.start' | 'run.stop',
    name: string,
  ): ReturnType<typeof runOperation> =>
    runOperation(operations, {
      id,
      params: { sessionId: created.sessionId, name },
    });

  for (const name of ['expo', 'web']) {
    const started = call('run.start', name);
    (await terminals.next()).print('Ready');
    await started;
  }

  await call('run.stop', 'web');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(pool.released).toEqual([]);

  await call('run.stop', 'expo');
  await expect.poll(() => pool.released).toEqual([checkout.path]);
});
