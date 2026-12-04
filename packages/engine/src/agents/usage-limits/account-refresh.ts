import type { UsageLimit, UsageLimitsSubject } from '@repo/contracts';
import { readAccountUsage } from '../account-usage-process';
import type { AgentLaunch } from '../agent-launch';
import { accountUsageOf } from '../vendor';
import type { UsageLimits } from './usage-limits';

// While a Turn of an Agent runs, its account is read this often.
const turnPollMs = 300_000;

// An attempt or reading this young answers a question without another read.
const reuseMs = 60_000;

// Reaching the Agent's program, which may first install it, takes longer than the read itself.
const readDeadlineMs = 60_000;

// The Installed Agent's own launch: a read has no Session or Project.
export type AccountLaunch = (
  agent: string,
  signal: AbortSignal,
) => Promise<AgentLaunch>;

type Poll = { turns: number; timer: NodeJS.Timeout };

function isFresh(limits: readonly UsageLimit[], now: number): boolean {
  const taken = limits.flatMap((limit) =>
    limit.observed === 'snapshot' ? [Date.parse(limit.observedAt)] : [],
  );

  return taken.length > 0 && now - Math.max(...taken) < reuseMs;
}

export class AccountUsageRefresh {
  private readonly polls = new Map<string, Poll>();
  private readonly reads = new Map<string, Promise<void>>();
  // Kept even when the read yields nothing, so an Agent that cannot be read is not retried on every call.
  private readonly attempts = new Map<string, number>();
  private launchOf: AccountLaunch = () =>
    Promise.reject(new Error('No account launch is provided'));
  public constructor(private readonly limits: UsageLimits) {}

  public provideLaunch(launchOf: AccountLaunch): void {
    this.launchOf = launchOf;
  }

  // Settles when the Agent's reading is stored; callers of one Agent share one read.
  public refreshNow(agent: string): Promise<void> {
    const shared = this.reads.get(agent);

    if (shared) return shared;
    const now = Date.now();

    if (now - (this.attempts.get(agent) ?? -Infinity) < reuseMs)
      return Promise.resolve();

    if (isFresh(this.limits.read({ agent }).limits, now))
      return Promise.resolve();

    this.attempts.set(agent, now);

    const read = this.read(agent)
      .catch(() => {
        // A failed read leaves the stored reading to answer.
      })
      .finally(() => this.reads.delete(agent));

    this.reads.set(agent, read);

    return read;
  }
  private async read(agent: string): Promise<void> {
    const signal = AbortSignal.timeout(readDeadlineMs);
    const launch = await this.launchOf(agent, signal);

    try {
      const reader = accountUsageOf(launch);

      const readings =
        reader && (await readAccountUsage(launch, reader, signal));

      if (readings) await this.limits.publishAccount({ agent }, readings);
    } finally {
      launch.release?.();
    }
  }

  /*
   * Reads the Agent's account every few minutes while any of its Turns runs, and once when a Turn ends.
   * The returned function ends this Turn; the last Turn of an Agent to end stops its poll.
   */
  public trackTurn(agent: string): () => void {
    const poll = this.polls.get(agent) ?? this.startPoll(agent);
    poll.turns += 1;

    let ended = false;

    return () => {
      if (ended) return;
      ended = true;
      poll.turns -= 1;

      if (poll.turns === 0) this.stopPoll(agent);
      void this.refreshNow(agent);
    };
  }
  private startPoll(agent: string): Poll {
    const timer = setInterval(() => {
      void this.refreshNow(agent);
    }, turnPollMs);

    timer.unref();

    const poll = { turns: 0, timer };

    this.polls.set(agent, poll);

    return poll;
  }
  private stopPoll(agent: string): void {
    clearInterval(this.polls.get(agent)?.timer);
    this.polls.delete(agent);
  }
}
