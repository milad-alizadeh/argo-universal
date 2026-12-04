import { setTimeout as delay } from 'node:timers/promises';
import type { UsageLimit, UsageLimitsSubject } from '@repo/contracts';
import { readAccountUsage } from '../account-usage-process';
import type { AccountUsageReader } from '../account-usage-protocol';
import type { AgentLaunch } from '../agent-launch';
import { accountUsageOf } from '../vendor';
import type { UsageLimits } from './usage-limits';

const refreshIntervalMs = 30_000;

// A reading this young answers a question without another read.
const reuseMs = 60_000;

// Reaching the Agent's program, which may first install it, takes longer than the read itself.
const onDemandDeadlineMs = 60_000;

type Request = {
  launch: AgentLaunch;
  signal: AbortSignal;
  reason: 'open' | 'turn';
};

type Refresh = {
  at: number;
  signal: AbortSignal;
  pending: boolean;
};

type Read = {
  request: Request;
  reader: AccountUsageReader;
  subject: UsageLimitsSubject;
};

function stillPending(refresh: Refresh | undefined): boolean {
  if (!refresh) return false;

  return refresh.pending && !refresh.signal.aborted;
}

function waitForRefresh(previous: Refresh | undefined): number {
  if (!previous || previous.signal.aborted) return 0;

  return Math.max(0, previous.at + refreshIntervalMs - Date.now());
}

function shouldSkipOpen(wait: number, reason: Request['reason']): boolean {
  return wait > 0 && reason === 'open';
}

type OnDemand = {
  agent: string;
  // The Agent's own launch environment: an on-demand read has no Session or Project.
  launch: (signal: AbortSignal) => Promise<AgentLaunch>;
};

function isFresh(limits: readonly UsageLimit[], now: number): boolean {
  const taken = limits.flatMap((limit) =>
    limit.observed === 'snapshot' ? [Date.parse(limit.observedAt)] : [],
  );

  return taken.length > 0 && now - Math.max(...taken) < reuseMs;
}

export class AccountUsageRefresh {
  private readonly latest = new Map<string, Refresh>();
  private readonly onDemand = new Map<string, Promise<void>>();
  public constructor(private readonly limits: UsageLimits) {}

  // Settles when the Agent's reading is stored; callers of one Agent share one read, and a reading under a minute old is reused.
  public refreshNow(request: OnDemand): Promise<void> {
    const shared = this.onDemand.get(request.agent);

    if (shared) return shared;
    const subject = { agent: request.agent };

    if (isFresh(this.limits.read(subject).limits, Date.now()))
      return Promise.resolve();

    const read = this.readOnDemand(subject, request.launch)
      .catch(() => {
        // A failed read leaves the stored reading to answer.
      })
      .finally(() => this.onDemand.delete(request.agent));

    this.onDemand.set(request.agent, read);

    return read;
  }
  private async readOnDemand(
    subject: UsageLimitsSubject,
    resolve: OnDemand['launch'],
  ): Promise<void> {
    const signal = AbortSignal.timeout(onDemandDeadlineMs);
    const launch = await resolve(signal);

    try {
      const reader = accountUsageOf(launch);

      const readings =
        reader && (await readAccountUsage(launch, reader, signal));

      if (readings) await this.limits.publishAccount(subject, readings);
    } finally {
      launch.release?.();
    }
  }

  public request(request: Request): void {
    const { launch, signal } = request;
    const reader = accountUsageOf(launch);

    if (!reader || signal.aborted) return;
    const subject = { agent: launch.agentId };

    this.schedule({ request, reader, subject });
  }
  private schedule(read: Read): void {
    const key = read.subject.agent;
    const previous = this.latest.get(key);

    if (stillPending(previous)) return;
    const wait = waitForRefresh(previous);

    if (shouldSkipOpen(wait, read.request.reason)) return;
    this.start(read, { key, wait });
  }
  private start(
    read: Read,
    { key, wait }: { key: string; wait: number },
  ): void {
    const { signal } = read.request;
    const refresh = { at: Date.now() + wait, signal, pending: wait > 0 };
    this.latest.set(key, refresh);

    void this.run(read, refresh, wait).catch(() => {
      // A failed read leaves the latest account and ACP readings available.
    });
  }
  private async run(read: Read, refresh: Refresh, wait: number): Promise<void> {
    const { launch, signal } = read.request;

    if (wait > 0) await delay(wait, undefined, { signal, ref: false });
    refresh.pending = false;
    const readings = await readAccountUsage(launch, read.reader, signal);

    if (signal.aborted) return;
    this.publish(read.subject, readings);
  }
  private publish(
    subject: UsageLimitsSubject,
    readings: UsageLimit[] | undefined,
  ): void {
    if (readings) void this.limits.publishAccount(subject, readings);
  }
}
