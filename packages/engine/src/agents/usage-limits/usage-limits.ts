import { EventEmitter, on } from 'node:events';
import {
  UsageLimit,
  type AgentUsageLimits,
  type UsageLimitsSubject,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { agentUsageLimits } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { StorageTransaction, WriterJob } from '../../storage';

type UsageLimitsEvent = { agent: string; limits: AgentUsageLimits };

type UsageLimitsEvents = EventEmitter<{ change: [UsageLimitsEvent] }>;

// Where the readings are kept: the Server database, written through its Writer.
export type UsageLimitsStorage = {
  database: () => Database;
  write: (job: WriterJob) => Promise<void>;
};

const limitKey = (limit: UsageLimit): string =>
  JSON.stringify([limit.id, limit.model ?? null]);

// What a Device would see change: a newer reading with the same values is not news.
const withoutObservedAt = ({
  observedAt: _observedAt,
  ...limit
}: UsageLimit): Omit<UsageLimit, 'observedAt'> => limit;

type Readings = Map<string, UsageLimit>;

type StoredReadings = { acp: Readings; account: Readings };

const readingsOf = (limits: readonly UsageLimit[]): Readings =>
  new Map(limits.map((limit) => [limitKey(limit), limit]));

// A stored column that no longer reads as Usage limits is a reading lost, not an error.
const StoredLimits = z.array(UsageLimit).catch([]);

function combine(latest: UsageLimit, older: UsageLimit): UsageLimit {
  if (latest.measure.kind !== 'none') return latest;

  return { ...latest, measure: older.measure, resetsAt: older.resetsAt };
}

function prefer(account: UsageLimit, acp: UsageLimit | undefined): UsageLimit {
  if (!acp) return account;

  return account.observedAt >= acp.observedAt
    ? combine(account, acp)
    : combine(acp, account);
}

function mergeReadings({ acp, account }: StoredReadings): AgentUsageLimits {
  const limits = new Map(acp);

  for (const [name, reading] of account)
    limits.set(name, prefer(reading, limits.get(name)));

  return { limits: [...limits.values()] };
}

// A limit whose window has reset is no longer exhausted or spent; nothing is known of the new window yet.
function resetBy(limit: UsageLimit, now: number): UsageLimit {
  if (!limit.resetsAt || Date.parse(limit.resetsAt) > now) return limit;

  return { ...limit, capacity: 'unknown', measure: { kind: 'none' } };
}

const content = ({ limits }: AgentUsageLimits): string =>
  JSON.stringify(limits.map(withoutObservedAt));

function readStored(
  database: Pick<Database, 'select'>,
  agent: string,
): StoredReadings {
  const row = database
    .select()
    .from(agentUsageLimits)
    .where(eq(agentUsageLimits.agent, agent))
    .get();

  return {
    acp: readingsOf(StoredLimits.parse(row?.acpLimits)),
    account: readingsOf(StoredLimits.parse(row?.accountLimits)),
  };
}

type Update = (stored: StoredReadings) => StoredReadings;

// Merges one reading into the Agent's stored row inside the Writer's transaction, so overlapping readings never lose each other.
class PublishJob implements WriterJob {
  public before: AgentUsageLimits = { limits: [] };
  public after: AgentUsageLimits = { limits: [] };
  public constructor(
    private readonly agent: string,
    private readonly update: Update,
  ) {}
  public describe(): string {
    return `publish Usage limits of Agent ${this.agent}`;
  }
  public commit(transaction: StorageTransaction): void {
    const stored = readStored(transaction, this.agent);
    const next = this.update(stored);

    const row = {
      agent: this.agent,
      acpLimits: [...next.acp.values()],
      accountLimits: [...next.account.values()],
    };

    this.before = mergeReadings(stored);
    this.after = mergeReadings(next);
    transaction
      .insert(agentUsageLimits)
      .values(row)
      .onConflictDoUpdate({ target: agentUsageLimits.agent, set: row })
      .run();
  }
}

// One per Engine: every connection publishes here, so every Device watching an Agent sees the same Usage limits, whatever the Project.
export class UsageLimits {
  private readonly events: UsageLimitsEvents = new EventEmitter();
  public constructor(private readonly storage?: UsageLimitsStorage) {
    // Each watching App holds one listener; the count is bounded by open subscriptions.
    this.events.setMaxListeners(0);
  }
  public publish(
    { agent }: UsageLimitsSubject,
    readings: readonly UsageLimit[],
  ): void {
    if (readings.length === 0) return;
    void this.write(agent, ({ acp, account }) => {
      const limits = new Map(acp);

      for (const reading of readings) limits.set(limitKey(reading), reading);

      return { acp: limits, account };
    });
  }
  // Settles once the reading is stored, so a caller that waited for it reads it back.
  public publishAccount(
    { agent }: UsageLimitsSubject,
    readings: readonly UsageLimit[],
  ): Promise<void> {
    return this.write(agent, ({ acp }) => ({
      acp,
      account: new Map(readings.map((reading) => [limitKey(reading), reading])),
    }));
  }
  private write(agent: string, update: Update): Promise<void> {
    const { storage } = this;

    if (!storage) return Promise.resolve();
    const job = new PublishJob(agent, update);

    return storage
      .write(job)
      .then((): void => this.emitChange(agent, job))
      .catch(() => {
        // A reading lost to a stopping Writer is read again the next time it is asked for.
      });
  }
  private emitChange(agent: string, job: PublishJob): void {
    if (content(job.before) === content(job.after)) return;

    this.events.emit('change', { agent, limits: this.served(job.after) });
  }
  private served({ limits }: AgentUsageLimits): AgentUsageLimits {
    const now = Date.now();

    return { limits: limits.map((limit) => resetBy(limit, now)) };
  }
  public read({ agent }: UsageLimitsSubject): AgentUsageLimits {
    if (!this.storage) return { limits: [] };

    return this.served(
      mergeReadings(readStored(this.storage.database(), agent)),
    );
  }
  public watch(
    { agent }: UsageLimitsSubject,
    signal: AbortSignal,
  ): AsyncGenerator<AgentUsageLimits> {
    return readUsageLimitsStream(this.events, agent, signal);
  }
}

async function* readUsageLimitsStream(
  events: UsageLimitsEvents,
  agent: string,
  signal: AbortSignal,
): AsyncGenerator<AgentUsageLimits> {
  try {
    yield* agentLimits(on(events, 'change', { signal }), agent);
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}

async function* agentLimits(
  stream: AsyncIterable<UsageLimitsEvent[]>,
  agent: string,
): AsyncGenerator<AgentUsageLimits> {
  for await (const changes of stream)
    yield* changes
      .filter((change) => change.agent === agent)
      .map((change) => change.limits);
}
