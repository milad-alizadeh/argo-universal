import {
  scriptedAccount,
  signedInAs,
} from '@repo/mocks/agent/account-scenario';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
  createResourceOpening,
  deferLaunch,
  resourceLaunch,
} from '#mocks/acp-resource';
import { openTestDatabase } from '#mocks/database';
import {
  createScriptedAgentProcess,
  requireScriptedProcessAt,
} from '#mocks/scripted-agent';
import { writeJobs } from '../../storage';
import { createAcpResources } from '../acp';
import { vendorRegistryIds } from '../vendor';

const work = signedInAs('Claude Max', 'you@work.example');

const personal = signedInAs('Claude Pro', 'you@home.example');

const agent = resourceLaunch.agentId;

// The account's own usage program, which answers with one window of its own.
const usageServer = `
  const input = require('node:readline').createInterface({ input: process.stdin });
  input.on('line', (line) => {
    const { id, method } = JSON.parse(line);
    if (method === 'initialize') console.log(JSON.stringify({ id, result: {} }));
    if (method !== 'account/rateLimits/read') return;
    const primary = { usedPercent: 2, windowDurationMins: 10080, resetsAt: 1795512362 };
    console.log(JSON.stringify({ id, result: { rateLimits: { primary } } }));
  });
`;

// The one window the account read answers with.
const accountWindow = 'Weekly limit';

// A limit only the Agent's own requests report, which an account read never replaces.
const reported = 'Weekly limit with extra usage';

const reportingUpdate = {
  type: 'update' as const,
  update: {
    sessionUpdate: 'usage_update' as const,
    used: 2,
    size: 200_000,
    _meta: {
      '_claude/rateLimit': {
        status: 'rejected',
        rateLimitType: 'seven_day_overage_included',
      },
    },
  },
};

const labels = (resources: ReturnType<typeof createAcpResources>): string[] =>
  resources.usageLimits.read({ agent }).limits.map((limit) => limit.label);

type Host = {
  resources: ReturnType<typeof createAcpResources>;
  scenario: ReturnType<typeof scriptedAccount>;
  // A usage read, long enough after the last one that it is due.
  read: () => Promise<void>;
  // A Session's Agent process, opened now, which reports a limit when asked to.
  openSession: () => Promise<() => Promise<void>>;
};

async function openHost(): Promise<Host> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-18T10:00:00.000Z'));
  const storage = openTestDatabase();
  const { database } = storage;
  database.$client.exec("INSERT INTO agent_servers (id) VALUES ('agent')");
  const scenario = scriptedAccount(work);
  const agentProcess = createScriptedAgentProcess({ ...scenario, steps: [] });

  const resources = createAcpResources({
    ...agentProcess,
    usageStorage: {
      database: () => database,
      write: (job) => Promise.resolve(writeJobs(database, [job])),
    },
  });

  onTestFinished(async () => {
    vi.useRealTimers();
    await resources.shutdown();
    storage.remove();
  });
  resources.provideAccountLaunch(() =>
    Promise.resolve({
      ...resourceLaunch,
      registryId: vendorRegistryIds.codex,
      cwd: process.cwd(),
      executable: process.execPath,
      args: ['-e', usageServer],
    }),
  );

  const read = async (): Promise<void> => {
    vi.advanceTimersByTime(120_000);
    await resources.accountUsage.refreshNow(agent);
  };

  const openSession = async (): Promise<() => Promise<void>> => {
    const index = agentProcess.processes.length;

    const lease = await resources.open({
      ...createResourceOpening(),
      launch: deferLaunch(resourceLaunch),
    });

    const session = requireScriptedProcessAt(agentProcess.processes, index);

    return async (): Promise<void> => {
      await session.play([reportingUpdate], lease.sessionId);
      // The update is dispatched in a later event-loop task than it is sent.
      await new Promise((resolve) => setTimeout(resolve, 50));
    };
  };

  return { resources, scenario, read, openSession };
}

it('shows no reading taken under the previous account after the Agent signs in to another', async () => {
  const { resources, scenario, read, openSession } = await openHost();
  const report = await openSession();

  await read();
  await report();
  expect(labels(resources)).toContain(reported);

  scenario.account.status = personal;
  await read();

  expect(labels(resources)).toEqual([accountWindow]);
});

it('drops what a Session still running on the previous account reports', async () => {
  const { resources, scenario, read, openSession } = await openHost();
  const report = await openSession();

  await read();
  scenario.account.status = personal;
  await read();
  await report();

  expect(labels(resources)).toEqual([accountWindow]);
});

it('keeps readings while the Agent stays signed in to one account', async () => {
  const { resources, read, openSession } = await openHost();
  const report = await openSession();

  await read();
  await report();
  await read();

  expect(labels(resources)).toContain(reported);
});

// A database from before accounts were recorded holds readings that name no owner.
it('reads usage again after dropping readings whose account was never recorded', async () => {
  const { resources, openSession } = await openHost();
  const report = await openSession();

  await report();
  await resources.accounts.read(agent);

  await expect.poll(() => labels(resources)).toEqual([accountWindow]);
});
