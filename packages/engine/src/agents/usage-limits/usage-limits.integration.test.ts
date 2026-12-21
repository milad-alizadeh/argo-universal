import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RequestError } from '@agentclientprotocol/sdk/unstable';
import type { AgentUsageLimits } from '@repo/contracts';
import { initTestRepository } from '@repo/mocks/git/test-repository';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { capturedClaudeRateLimit } from '#mocks/claude-rate-limit';
import { createScriptedAgentLauncher } from '#mocks/scripted-agent';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

const subject = { agent: 'mock' };

const observedAt = '2026-11-18T10:00:00.000Z';

// The Date the rate limits below were reported on, so their resets lie ahead.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(observedAt));
  onTestFinished((): void => {
    vi.useRealTimers();
  });
});

const rateLimit = {
  status: 'allowed_warning',
  rateLimitType: 'five_hour',
  resetsAt: 1_795_000_000,
  utilization: 0.9,
};

const usageUpdate = {
  sessionUpdate: 'usage_update' as const,
  used: 2,
  size: 200_000,
  _meta: { '_claude/rateLimit': rateLimit },
};

const fiveHour = {
  id: 'five_hour',
  label: '5-hour limit',
  window: 'five_hour',
  capacity: 'available',
  measure: { kind: 'fraction', used: 0.9 },
  resetsAt: '2026-11-18T11:06:40.000Z',
  observed: 'admission',
  observedAt: expect.any(String),
};

// One Device's `agents.usageLimitsChanges` subscription, collected until the test ends.
const watchUsageLimits = async (
  host: Host,
  watched = subject,
): Promise<AgentUsageLimits[]> => {
  const watching = new AbortController();
  onTestFinished(() => watching.abort());
  const seen: AgentUsageLimits[] = [];

  const changes = await host
    .createCaller({ signal: watching.signal })
    .agents.usageLimitsChanges(watched);

  void (async (): Promise<void> => {
    for await (const change of changes) seen.push(change);
  })();

  return seen;
};

const promptUsage = async (host: Host, projectId: string): Promise<void> => {
  const created = await host.caller.session.new({
    ...emptySessionInput,
    projectId,
  });

  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Use some of the plan' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);
};

// A second Project, a repository of its own.
const addProject = async (host: Host, id: string): Promise<void> => {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'argo-usage-project-')));
  onTestFinished(() => rmSync(path, { recursive: true, force: true }));
  await initTestRepository(path);
  host.database.$client
    .prepare('INSERT INTO project (id, path, name) VALUES (?, ?, ?)')
    .run(id, path, id);
};

const fiveHourPrompt = {
  steps: [{ type: 'update' as const, update: usageUpdate }],
  result: { stopReason: 'end_turn' as const },
};

const usageScenario = {
  steps: [],
  responses: { 'session/prompt': [fiveHourPrompt] },
};

// The error claude-agent-acp ends a Turn with once the account's 5-hour window is spent.
const fiveHourSpent = new RequestError(-32003, "You've hit your 5-hour limit", {
  errorKind: 'rate_limit',
  rateLimit: {
    status: 'rejected',
    rateLimitType: 'five_hour',
    resetsAt: 1_795_000_000,
    utilization: 1,
  },
});

it('keeps the 5-hour limit a Turn refused for the rate limit reports as spent', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: { 'session/prompt': [{ error: fiveHourSpent }] },
  });

  await promptUsage(host, emptySessionInput.projectId);

  await expect
    .poll(() => host.caller.agents.usageLimits(subject))
    .toEqual({
      limits: [
        {
          ...fiveHour,
          capacity: 'exhausted',
          measure: { kind: 'fraction', used: 1 },
        },
      ],
    });
});

it("keeps the Usage limits an Agent's update reports for the Agent", async () => {
  const host = await startAcpEngine(usageScenario);

  expect(await host.caller.agents.usageLimits(subject)).toEqual({
    limits: [],
  });
  const seen = await watchUsageLimits(host);
  const otherAgent = await watchUsageLimits(host, { agent: 'other' });

  await promptUsage(host, emptySessionInput.projectId);

  await expect
    .poll(() => host.caller.agents.usageLimits(subject))
    .toEqual({ limits: [fiveHour] });
  await expect.poll(() => seen).toEqual([{ limits: [fiveHour] }]);
  expect(otherAgent).toEqual([]);
});

it('reads one set of Usage limits from Sessions in different Projects', async () => {
  const weekly = {
    steps: [
      {
        type: 'update' as const,
        update: {
          ...usageUpdate,
          _meta: {
            '_claude/rateLimit': {
              ...rateLimit,
              rateLimitType: 'seven_day',
              utilization: 0.4,
            },
          },
        },
      },
    ],
    result: { stopReason: 'end_turn' as const },
  };

  // Each Project's connection reports a different window.
  const host = await startAcpEngine({
    ...usageScenario,
    launchProcess: createScriptedAgentLauncher(({ projectId }) => ({
      steps: [],
      responses: {
        'session/prompt': [projectId === 'project-2' ? weekly : fiveHourPrompt],
      },
    })),
  });

  await addProject(host, 'project-2');
  await promptUsage(host, emptySessionInput.projectId);
  await promptUsage(host, 'project-2');

  await expect
    .poll(async () =>
      (await host.caller.agents.usageLimits(subject)).limits.map(
        ({ id }) => id,
      ),
    )
    .toEqual(['five_hour', 'seven_day']);
});

it('serves the last reading after a restart on the same home', async () => {
  const host = await startAcpEngine(usageScenario);

  await promptUsage(host, emptySessionInput.projectId);
  await expect
    .poll(() => host.caller.agents.usageLimits(subject))
    .toEqual({ limits: [fiveHour] });
  const { home } = host;
  await host.stop();

  const restarted = await startAcpEngine({ steps: [], restartOver: home });

  expect(await restarted.caller.agents.usageLimits(subject)).toEqual({
    limits: [{ ...fiveHour, observedAt }],
  });
});

it('serves a limit whose reset has passed as unknown', async () => {
  const host = await startAcpEngine(usageScenario);

  await promptUsage(host, emptySessionInput.projectId);
  await expect
    .poll(() => host.caller.agents.usageLimits(subject))
    .toEqual({ limits: [fiveHour] });

  vi.setSystemTime(new Date('2026-11-18T12:00:00.000Z'));

  expect(await host.caller.agents.usageLimits(subject)).toEqual({
    limits: [
      {
        ...fiveHour,
        capacity: 'unknown',
        measure: { kind: 'none' },
        observedAt,
      },
    ],
  });
});

// Regression: a Claude subscription's update gave the Usage control no percentage to draw, on every Session.
it('keeps the used share a Claude subscription reports under its unified windows', async () => {
  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        {
          steps: [
            {
              type: 'update',
              update: {
                ...usageUpdate,
                _meta: { '_claude/rateLimit': capturedClaudeRateLimit },
              },
            },
          ],
          result: { stopReason: 'end_turn' },
        },
      ],
    },
  });

  await promptUsage(host, emptySessionInput.projectId);

  await expect
    .poll(() => host.caller.agents.usageLimits(subject))
    .toEqual({
      limits: [
        expect.objectContaining({
          id: 'seven_day',
          measure: { kind: 'fraction', used: 0.44 },
          resetsAt: '2026-11-21T17:00:00.000Z',
        }),
      ],
    });
});
