import type { UsageLimit, UsageLimitsSubject } from '@repo/contracts';
import { readAccountUsage } from '../account-usage-process';
import type { AgentLaunch } from '../agent-launch';
import { accountUsageOf } from '../vendor';
import type { UsageLimits } from './usage-limits';

// While a Turn of an Agent runs, its account is read this often.
const turnPollMs = 300_000;

// A reading this young answers a question without another read.
const reuseMs = 60_000;

// Reaching the Agent's program, which may first install it, takes longer than the read itself.
const onDemandDeadlineMs = 60_000;

type OnDemand = {
  agent: string;
  // The Agent's own launch environment: an on-demand read has no Session or Project.
  launch: (signal: AbortSignal) => Promise<AgentLaunch>;
};

type Poll = { turns: number; timer: NodeJS.Timeout };

function isFresh(limits: readonly UsageLimit[], now: number): boolean {
  const taken = limits.flatMap((limit) =>
    limit.observed === 'snapshot' ? [Date.parse(limit.observedAt)] : [],
  );

  return taken.length > 0 && now - Math.max(...taken) < reuseMs;
}

export class AccountUsageRefresh {
  private readonly polls = new Map<string, Poll>();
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

  /*
   * Reads the Agent's account every few minutes while any of its Turns runs, and once when a Turn ends.
   * The returned function ends this Turn; the last Turn of an Agent to end stops its poll.
   */
  public trackTurn(request: OnDemand): () => void {
    const poll = this.polls.get(request.agent) ?? this.startPoll(request);
    poll.turns += 1;

    let ended = false;

    return () => {
      if (ended) return;
      ended = true;
      poll.turns -= 1;

      if (poll.turns === 0) this.stopPoll(request.agent);
      void this.refreshNow(request);
    };
  }
  private startPoll(request: OnDemand): Poll {
    const timer = setInterval(() => {
      void this.refreshNow(request);
    }, turnPollMs);

    timer.unref();

    const poll = { turns: 0, timer };

    this.polls.set(request.agent, poll);

    return poll;
  }
  private stopPoll(agent: string): void {
    clearInterval(this.polls.get(agent)?.timer);
    this.polls.delete(agent);
  }
}
