import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
  createResourceOpening,
  deferLaunch,
  resourceLaunch,
} from '#mocks/acp-resource';
import { openTestDatabase } from '#mocks/database';
import { createScriptedAgentProcess } from '#mocks/scripted-agent';
import { writeJobs } from '../../storage';
import { createAcpResources } from '../acp';
import type { AcpSessionLease } from '../acp/resources/resource-types';
import { vendorRegistryIds } from '../vendor';

const accountServer = `
  require('node:fs').appendFileSync(process.argv[1], 'read\\n');
  const { createInterface } = require('node:readline');
  const input = createInterface({ input: process.stdin });
  input.on('line', (line) => {
    const request = JSON.parse(line);
    if (request.method === 'initialized') return;
    if (request.method === 'initialize') {
      console.log(JSON.stringify({ id: request.id, result: {} }));
      return;
    }
    if (request.method !== 'account/rateLimits/read') process.exit(1);
    const primary = { usedPercent: 30, windowDurationMins: 300, resetsAt: 1795280400 };
    const secondary = { usedPercent: 70, windowDurationMins: 10080, resetsAt: 1795512362 };
    console.log(JSON.stringify({ id: request.id, result: { rateLimits: { primary, secondary } } }));
  });
`;

const minute = 60_000;

// Each read spawns a real account process, which can take seconds on a busy Mac.
const spawned = { timeout: 15_000 };

type Host = {
  open: (sessionId: string) => Promise<AcpSessionLease>;
  reads: () => number;
  // Settles once read n has started and stored its reading, so the next tick starts a new read rather than sharing this one.
  settled: (n: number) => Promise<void>;
  resources: ReturnType<typeof createAcpResources>;
};

async function openHost(): Promise<Host> {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-18T10:00:00.000Z'));
  const folder = mkdtempSync(join(tmpdir(), 'account-reads-'));
  const log = join(folder, 'reads');
  appendFileSync(log, '');
  const storage = openTestDatabase();
  const { database } = storage;
  database.$client.exec("INSERT INTO agent_servers (id) VALUES ('agent')");

  const resources = createAcpResources({
    ...createScriptedAgentProcess({ steps: [] }),
    usageStorage: {
      database: () => database,
      write: (job) => Promise.resolve(writeJobs(database, [job])),
    },
  });

  onTestFinished(async () => {
    vi.useRealTimers();
    await resources.shutdown();
    storage.remove();
    rmSync(folder, { recursive: true, force: true });
  });

  // The Installed Agent's own launch reads the account; a Session's launch, with its Project folder and environment, never does.
  resources.provideAccountLaunch(() =>
    Promise.resolve({
      ...resourceLaunch,
      registryId: vendorRegistryIds.codex,
      cwd: process.cwd(),
      executable: process.execPath,
      args: ['-e', accountServer, log],
    }),
  );

  const open = (sessionId: string): Promise<AcpSessionLease> =>
    resources.open({
      ...createResourceOpening(),
      launch: deferLaunch({
        ...resourceLaunch,
        registryId: vendorRegistryIds.codex,
        cwd: '/a/folder/that/does/not/exist',
        executable: '/a/program/that/does/not/exist',
      }),
      sessionId,
    });

  const reads = (): number => readFileSync(log, 'utf8').split('\n').length - 1;

  // Under a minute after an attempt, refreshNow starts no read: it shares the one in flight or settles at once.
  const settled = async (n: number): Promise<void> => {
    await expect.poll(reads, spawned).toBe(n);
    await resources.accountUsage.refreshNow(resourceLaunch.agentId);
    expect(reads()).toBe(n);
  };

  return { open, reads, resources, settled };
}

it('reads no account when a Session opens', async () => {
  const { open, reads } = await openHost();

  await open('session');
  await vi.advanceTimersByTimeAsync(60 * minute);

  expect(reads()).toBe(0);
});

it('reads once when a Turn ends and publishes the account windows', async () => {
  const { open, reads, resources } = await openHost();
  const lease = await open('session');

  const end = lease.trackTurn();
  expect(reads()).toBe(0);
  end();

  await expect
    .poll(
      () => resources.usageLimits.read({ agent: resourceLaunch.agentId }),
      spawned,
    )
    .toMatchObject({
      limits: [
        { window: 'five_hour', measure: { kind: 'fraction', used: 0.3 } },
        { window: 'week', measure: { kind: 'fraction', used: 0.7 } },
      ],
    });
  expect(reads()).toBe(1);
});

it('reads every 5 minutes while a Turn runs, sharing one poll between Sessions, and stops with the last Turn', async () => {
  const { open, reads, settled } = await openHost();
  const first = (await open('one')).trackTurn();
  const second = (await open('two')).trackTurn();

  await vi.advanceTimersByTimeAsync(4 * minute);
  expect(reads()).toBe(0);
  await vi.advanceTimersByTimeAsync(minute);
  await settled(1);

  await vi.advanceTimersByTimeAsync(5 * minute);
  await settled(2);

  first();
  await vi.advanceTimersByTimeAsync(5 * minute);
  await settled(3);

  // The poll's reading is seconds old, so the last Turn ending reuses it.
  second();
  await vi.advanceTimersByTimeAsync(30 * minute);
  expect(reads()).toBe(3);
}, 30_000);

it('reuses a reading under a minute old when a Turn ends', async () => {
  const { open, reads } = await openHost();
  const lease = await open('session');

  lease.trackTurn()();
  await expect.poll(reads, spawned).toBe(1);
  lease.trackTurn()();
  await vi.advanceTimersByTimeAsync(1000);

  expect(reads()).toBe(1);
});
