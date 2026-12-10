import { EventEmitter, on } from 'node:events';
import type { AgentAccount } from '@repo/contracts';
import {
  type AccountReport,
  type AuthConnection,
  type AuthStatus,
  readAccountReport,
  requestSignOut,
  statusReport,
} from '../acp/account-auth';
import type { OwnerRecord } from '../usage-limits/usage-limits';

// A report this young answers a question without another read.
const reuseMs = 60_000;

// Who a Usage reading belongs to. `unknown`, or no `auth.status`, names nobody.
export type AccountSnapshot = Pick<AccountReport, 'state' | 'account'>;

const snapshotOf = ({
  state,
  account,
}: AccountSnapshot): AccountSnapshot | undefined =>
  state === undefined || state === 'unknown'
    ? undefined
    : { state, ...(account && { account }) };

export type AccountPorts = {
  // Runs `use` on a Project-less connection of the Installed Agent, then closes it.
  connect: <Result>(
    agent: string,
    use: (connection: AuthConnection) => Promise<Result>,
  ) => Promise<Result>;
  stored: (agent: string) => AccountSnapshot | undefined;
  // Stores the snapshot with the Agent's Usage limits, dropping readings of any other account.
  record: (agent: string, snapshot: AccountSnapshot) => Promise<OwnerRecord>;
  // Drops the readings of an Agent that names no account.
  forget: (agent: string) => Promise<void>;
  // The account differs from the one the Agent's pooled connections started under.
  replaced: (agent: string) => void;
  reread: (agent: string) => void;
  describe: (
    agent: string,
  ) => Pick<
    AgentAccount,
    'cli' | 'canSwitch' | 'sharesCliLogin' | 'runningSessions'
  >;
};

type Reading = { report: AccountReport; readAt: number };

// `outdated`: the stored readings were another account's, or none are left for this one.
type Applied = { report: AccountReport; outdated: boolean };

type AccountEvents = EventEmitter<{ change: [AgentAccount] }>;

const sameSnapshot = (
  left: AccountSnapshot | undefined,
  right: AccountSnapshot | undefined,
): boolean => JSON.stringify(left) === JSON.stringify(right);

// One per Engine: the Agent account of each Installed Agent, which every paired App reads and follows.
export class AgentAccounts {
  private readonly latest = new Map<string, Reading>();
  private readonly reads = new Map<string, Promise<Applied>>();
  // Counts sign-outs and sign-ins, so a read that began before one is read again.
  private readonly epochs = new Map<string, number>();
  // The last pushed snapshot, so one a Project keeps repeating prompts one read.
  private readonly noticed = new Map<string, AccountSnapshot>();
  private readonly events: AccountEvents = new EventEmitter();
  public constructor(private readonly ports: AccountPorts) {
    // Each watching App holds one listener; the count is bounded by open subscriptions.
    this.events.setMaxListeners(0);
  }
  public async read(agent: string): Promise<AgentAccount> {
    const cached = this.recent(agent);

    if (cached) return this.answer(agent, cached);

    return this.refresh(agent);
  }
  // Before a Usage read, which then reads whatever account this finds.
  public async check(agent: string): Promise<void> {
    if (!this.recent(agent)) await this.fetch(agent);
  }
  private async refresh(agent: string): Promise<AgentAccount> {
    const { report, outdated } = await this.fetch(agent);

    if (outdated) this.ports.reread(agent);

    return this.answer(agent, report);
  }
  public async signOut(agent: string): Promise<AgentAccount> {
    let read = true;

    const report = await this.ports.connect(agent, async (connection) => {
      await requestSignOut(connection);

      // The sign-out happened even when the Agent then fails to say so.
      return readAccountReport(connection).catch((): AccountReport => {
        read = false;

        return { signOut: true };
      });
    });

    this.supersede(agent);
    await this.adopt(agent, report);

    if (!read) this.latest.delete(agent);
    this.ports.replaced(agent);
    this.ports.reread(agent);

    return this.answer(agent, report);
  }
  // The next read uses the directory new Sessions will, and drops readings of the account before it.
  public async switched(agent: string): Promise<AgentAccount> {
    this.supersede(agent);
    await this.ports.forget(agent);

    return this.refresh(agent);
  }
  // A sign-in finished through Argo.
  public signedIn(agent: string): void {
    this.supersede(agent);
    void this.readAfterSignIn(agent).catch(() => {
      // A failed read leaves the account to the next question.
    });
  }
  // A connection's `auth/status_update`. A Project may sign in its own way, so it only prompts a Project-less read.
  public notice(agent: string, status: AuthStatus): void {
    const snapshot = snapshotOf(statusReport(status));

    if (!snapshot || sameSnapshot(snapshot, this.ports.stored(agent))) return;

    if (sameSnapshot(snapshot, this.noticed.get(agent))) return;
    this.noticed.set(agent, snapshot);
    this.supersede(agent);
    void this.refresh(agent).catch(() => {
      this.noticed.delete(agent);
    });
  }
  private async readAfterSignIn(agent: string): Promise<void> {
    const { report, outdated } = await this.fetch(agent);
    const unnamed = !snapshotOf(report);

    // With no account named, the readings may belong to the one signed in before.
    if (unnamed) await this.ports.forget(agent);

    if (outdated || unnamed) this.ports.reread(agent);
  }
  private async adopt(agent: string, report: AccountReport): Promise<void> {
    if (!snapshotOf(report)) await this.ports.forget(agent);
    await this.apply(agent, report);
  }
  private supersede(agent: string): void {
    this.epochs.set(agent, this.epoch(agent) + 1);
    this.latest.delete(agent);
    this.reads.delete(agent);
  }
  private epoch(agent: string): number {
    return this.epochs.get(agent) ?? 0;
  }
  public watch(
    agent: string,
    signal: AbortSignal,
  ): AsyncGenerator<AgentAccount> {
    return readAccountStream(this.events, agent, signal);
  }
  private recent(agent: string): AccountReport | undefined {
    const reading = this.latest.get(agent);

    return reading && Date.now() - reading.readAt < reuseMs
      ? reading.report
      : undefined;
  }
  private answer(agent: string, report: AccountReport): AgentAccount {
    return { agent, ...report, ...this.ports.describe(agent) };
  }
  // Callers of one Agent share one read.
  private fetch(agent: string): Promise<Applied> {
    const shared = this.reads.get(agent);

    if (shared) return shared;

    const epoch = this.epoch(agent);

    const read: Promise<Applied> = this.ports
      .connect(agent, readAccountReport)
      .then((report) =>
        epoch === this.epoch(agent)
          ? this.apply(agent, report)
          : this.fetch(agent),
      )
      .finally(() => {
        if (this.reads.get(agent) === read) this.reads.delete(agent);
      });

    this.reads.set(agent, read);

    return read;
  }
  private async apply(agent: string, report: AccountReport): Promise<Applied> {
    const previous = this.latest.get(agent)?.report;
    this.latest.set(agent, { report, readAt: Date.now() });
    const snapshot = snapshotOf(report);

    const record = snapshot
      ? await this.ports.record(agent, snapshot)
      : undefined;

    if (record?.replaced) this.ports.replaced(agent);

    if (JSON.stringify(previous) !== JSON.stringify(report))
      this.events.emit('change', this.answer(agent, report));

    const outdated = !!(record?.dropped || record?.replaced);

    return { report, outdated };
  }
}

async function* readAccountStream(
  events: AccountEvents,
  agent: string,
  signal: AbortSignal,
): AsyncGenerator<AgentAccount> {
  try {
    yield* accountChanges(on(events, 'change', { signal }), agent);
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}

async function* accountChanges(
  stream: AsyncIterable<AgentAccount[]>,
  agent: string,
): AsyncGenerator<AgentAccount> {
  for await (const changes of stream)
    yield* changes.filter((change) => change.agent === agent);
}
