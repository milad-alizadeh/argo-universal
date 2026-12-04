import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentUsage } from '@repo/contracts/operations';
import { createInstallationPorts } from '@repo/mocks/registry/installation';
import { expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
import { startEngineTestHost } from '#mocks/engine';
import { operationCaller, runOperation } from '#mocks/operations';
import { vendorRegistryIds } from '../agents/vendor';

const getUsage = 'agent.getUsage';

const account = { agent: vendorRegistryIds.codex, label: 'Account', logo: '' };

const mock = { agent: 'mock', label: 'mock', logo: '' };

type Answer = 'answer' | 'fail' | 'hang';

// The account server's read: the nth read answers as `plan[n - 1]` says (the last entry repeats), and each one is counted in a file.
const accountServer = (counter: string, plan: readonly Answer[]): string => `
  const { appendFileSync, readFileSync } = require('node:fs');
  const { createInterface } = require('node:readline');
  const plan = ${JSON.stringify(plan)};
  const input = createInterface({ input: process.stdin });
  input.on('line', (line) => {
    const request = JSON.parse(line);
    if (request.method === 'initialized') return;
    if (request.method === 'initialize') {
      console.log(JSON.stringify({ id: request.id, result: {} }));
      return;
    }
    appendFileSync(${JSON.stringify(counter)}, 'x');
    const n = readFileSync(${JSON.stringify(counter)}, 'utf8').length;
    const answer = plan[Math.min(n, plan.length) - 1];
    if (answer === 'fail') process.exit(1);
    if (answer === 'hang') return;
    const primary = { usedPercent: 10 * n, windowDurationMins: 300, resetsAt: 1795280400 };
    const secondary = { usedPercent: 70, windowDurationMins: 10080, resetsAt: 1795512362 };
    console.log(JSON.stringify({ id: request.id, result: { rateLimits: { primary, secondary } } }));
  });
`;

type UsageHost = {
  host: Awaited<ReturnType<typeof startEngineTestHost>>;
  reads: () => Promise<number>;
  ask: (agent?: string) => Promise<AgentUsage[]>;
};

async function usageHost(
  plan: readonly Answer[],
  others = [mock],
): Promise<UsageHost> {
  const folder = await mkdtemp(join(tmpdir(), 'argo-usage-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const counter = join(folder, 'reads');

  const bytes = Buffer.from(
    `#!${process.execPath}\n${accountServer(counter, plan)}`,
  );

  const host = await startEngineTestHost({
    fixtureAgents: [account, ...others],
    installationPorts: createInstallationPorts({ bytes }),
  });

  const { operations } = await operationCaller(host);

  const reads = async (): Promise<number> =>
    (await readFile(counter, 'utf8').catch(() => '')).length;

  const ask = async (agent?: string): Promise<AgentUsage[]> =>
    z.array(AgentUsage).parse(
      await runOperation(operations, {
        id: getUsage,
        params: agent ? { agent } : {},
      }),
    );

  return { host, reads, ask };
}

// The windows' resets lie ahead of this Date; only the clock is faked.
function startAt(time: string): (time: string) => void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(time));
  onTestFinished((): void => {
    vi.useRealTimers();
  });

  return (next) => vi.setSystemTime(new Date(next));
}

const accountEntry = (used: number, observedAt: string): AgentUsage => ({
  agent: account.agent,
  name: 'Account',
  reported: true,
  observedAt,
  limits: [
    expect.objectContaining({
      window: 'five_hour',
      capacity: 'available',
      usedPercent: used,
      resetsAt: '2026-11-21T17:00:00.000Z',
    }),
    expect.objectContaining({
      window: 'week',
      capacity: 'available',
      usedPercent: 70,
      resetsAt: '2026-11-24T09:26:02.000Z',
    }),
  ],
});

const entryOf = (answer: AgentUsage[], agent: string): AgentUsage | undefined =>
  answer.find((entry) => entry.agent === agent);

const first = '2026-11-18T10:00:00.000Z';

it('is a read Operation that marks an Agent without a reader as not reported', async () => {
  const host = await startEngineTestHost();
  const { operations } = await operationCaller(host);

  expect(await operations.list.query()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: getUsage, tier: 'read', policy: 'allow' }),
    ]),
  );
  expect(await runOperation(operations, { id: getUsage, params: {} })).toEqual([
    { agent: 'mock', name: 'mock', reported: false, limits: [] },
  ]);
});

it('reads the account of an Agent with no reading, with no Session open, and answers with it', async () => {
  startAt(first);
  const { ask, reads } = await usageHost(['answer']);

  expect(entryOf(await ask(), account.agent)).toEqual(accountEntry(10, first));
  expect(await reads()).toBe(1);
});

it('answers a reading under a minute old without a new read', async () => {
  const move = startAt(first);
  const { ask, reads } = await usageHost(['answer']);
  await ask();
  move('2026-11-18T10:00:59.000Z');

  expect(entryOf(await ask(), account.agent)).toEqual(accountEntry(10, first));
  expect(await reads()).toBe(1);
});

it('reads again once the reading is a minute old, and answers with the fresh one', async () => {
  const move = startAt(first);
  const { ask, reads } = await usageHost(['answer']);
  await ask();
  move('2026-11-18T10:01:01.000Z');

  expect(entryOf(await ask(), account.agent)).toEqual(
    accountEntry(20, '2026-11-18T10:01:01.000Z'),
  );
  expect(await reads()).toBe(2);
});

it('shares one read between concurrent calls', async () => {
  startAt(first);
  const { ask, reads } = await usageHost(['answer']);
  const answers = await Promise.all([ask(), ask(), ask(account.agent)]);

  expect(entryOf(answers[0], account.agent)).toEqual(accountEntry(10, first));
  expect(entryOf(answers[1], account.agent)).toEqual(accountEntry(10, first));
  expect(answers[2]).toEqual([accountEntry(10, first)]);
  expect(await reads()).toBe(1);
});

it('answers the stored reading with its old observedAt when the read fails', async () => {
  const move = startAt(first);
  const { ask, reads } = await usageHost(['answer', 'fail']);
  await ask();
  move('2026-11-18T10:05:00.000Z');

  expect(entryOf(await ask(), account.agent)).toEqual(accountEntry(10, first));
  expect(await reads()).toBe(2);
});

it('answers the stored reading when the read takes longer than 10 seconds', async () => {
  const move = startAt(first);
  const { ask, reads } = await usageHost(['answer', 'hang']);
  await ask();
  move('2026-11-18T10:05:00.000Z');

  expect(entryOf(await ask(), account.agent)).toEqual(accountEntry(10, first));
  expect(await reads()).toBe(2);
}, 30_000);

it('answers a limit whose reset has passed as unknown, with no percentage', async () => {
  const move = startAt(first);
  const { ask } = await usageHost(['answer', 'fail']);
  await ask();
  move('2026-11-30T10:00:00.000Z');
  const entry = entryOf(await ask(), account.agent);

  expect(entry?.observedAt).toBe(first);
  expect(entry?.limits).toHaveLength(2);

  for (const limit of entry?.limits ?? []) {
    expect(limit).toMatchObject({ capacity: 'unknown' });
    expect(limit).not.toHaveProperty('usedPercent');
  }
});

it('answers for the Agent named, and for none when it is not installed', async () => {
  startAt(first);
  const { ask, reads } = await usageHost(['answer']);

  expect(await ask('mock')).toEqual([
    { agent: 'mock', name: 'mock', reported: false, limits: [] },
  ]);
  expect(await reads()).toBe(0);
  expect(await ask('absent')).toEqual([]);
});

it('does not read an Agent whose environment its reader does not support', async () => {
  startAt(first);
  const { host, ask, reads } = await usageHost(['answer']);
  await host.caller.agent.setEnvironment({
    id: account.agent,
    env: { MODEL_PROVIDER: 'custom' },
  });

  expect(entryOf(await ask(), account.agent)).toEqual({
    agent: account.agent,
    name: 'Account',
    reported: false,
    limits: [],
  });
  expect(await reads()).toBe(0);
});

it('refreshes one Agent for the App at once, without waiting for the read', async () => {
  startAt(first);
  const { host, reads } = await usageHost(['hang', 'answer']);
  const subject = { agent: account.agent };

  // The first read hangs; the call must not wait for it.
  await host.caller.agents.refreshUsageLimits(subject);
  await expect.poll(reads).toBe(1);
  expect(await host.caller.agents.usageLimits(subject)).toEqual({
    limits: [],
  });
});

it('stores the reading an App refresh took, streams it, and reuses it for a minute', async () => {
  const move = startAt(first);
  const { host, reads } = await usageHost(['answer']);
  const subject = { agent: account.agent };
  const watching = new AbortController();
  onTestFinished(() => watching.abort());
  const seen: { limits: unknown[] }[] = [];

  const changes = await host
    .createCaller({ signal: watching.signal })
    .agents.usageLimitsChanges(subject);

  void (async (): Promise<void> => {
    for await (const change of changes) seen.push(change);
  })();

  await host.caller.agents.refreshUsageLimits(subject);
  await expect
    .poll(async () => (await host.caller.agents.usageLimits(subject)).limits)
    .toHaveLength(2);
  await expect.poll(() => seen.at(-1)?.limits).toHaveLength(2);
  move('2026-11-18T10:00:30.000Z');
  await host.caller.agents.refreshUsageLimits(subject);
  expect(await reads()).toBe(1);
});

it('refreshes nothing for an Agent that is not installed or has no reader', async () => {
  startAt(first);
  const { host, reads } = await usageHost(['answer']);
  await host.caller.agents.refreshUsageLimits({ agent: 'absent' });
  await host.caller.agents.refreshUsageLimits({ agent: 'mock' });

  expect(await reads()).toBe(0);
});
