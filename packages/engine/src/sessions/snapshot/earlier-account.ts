import type { EarlierAccount, SessionSnapshot } from '@repo/contracts';
import { session } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import {
  accountDirectoryOf,
  accountNameOf,
  currentAccountHome,
  onCurrentAccount,
  type AcpResources,
} from '../../agents';
import type { FeedDeps } from '../../feed';
import type { SessionActorRef } from '../session-machine';

// Where a snapshot learns which account directory new Sessions use, and hears when that changes.
export type AccountSources = {
  runtimeDirectory: string;
  accounts: Pick<AcpResources['accounts'], 'watch'>;
};

type AccountHomeSources = Pick<FeedDeps, 'database'>;

/*
 * The account directory the Session's process uses: the open Session's own, else the stored one. Null for a
 * Session stored before Argo kept it, or one whose Agent has not started yet.
 */
export const sessionAccountHome = (
  sources: AccountHomeSources,
  sessionId: string,
  actor: SessionActorRef | undefined,
): string | null =>
  actor
    ? actor.getSnapshot().context.accountHome
    : (sources.database
        .select({ accountHome: session.accountHome })
        .from(session)
        .where(eq(session.id, sessionId))
        .get()?.accountHome ?? null);

// The account's name as the person reads it; display only, never a key and never logged (ADR-0079).
const accountName = async (
  agent: string,
  accountHome: string,
): Promise<EarlierAccount> => ({
  name:
    (await accountNameOf(agent, accountDirectoryOf(accountHome)).catch(
      (): undefined => undefined,
    )) ?? null,
});

// The account a Session stays on when the Agent is now signed in to another (ADR-0080); null otherwise.
export async function readEarlierAccount(
  runtimeDirectory: string,
  { agent, accountHome }: { agent: string; accountHome: string | null },
): Promise<EarlierAccount | null> {
  if (
    accountHome === null ||
    (await onCurrentAccount(runtimeDirectory, agent, accountHome))
  )
    return null;

  return accountName(agent, accountHome);
}

// The snapshot carries the field only when the Session is on another account, so other snapshots read as before.
export const withEarlierAccount = (
  snapshot: SessionSnapshot,
  account: EarlierAccount | null,
): SessionSnapshot => (account ? { ...snapshot, account } : snapshot);

type Reading = { agent: string; accountHome: string | null; current: string };

const sameReading = (left: Reading, right: Reading | undefined): boolean =>
  left.agent === right?.agent &&
  left.accountHome === right.accountHome &&
  left.current === right.current;

/*
 * One watched snapshot's earlier account. A snapshot is read synchronously, so the account's name is read
 * in the background and `changed` asks for the snapshot again once it is known. A change of the Agent's
 * account, such as a sign-in with another account, reads the current account directory again.
 */
export class SnapshotAccount {
  private reading: Reading | undefined;
  private current: string | undefined;
  private account: EarlierAccount | null = null;
  private version = 0;
  private watchedAgent: string | undefined;
  private readonly stopping = new AbortController();
  public constructor(
    private readonly sources: AccountSources | undefined,
    private readonly changed: () => void,
  ) {}

  public read(
    agent: string,
    accountHome: string | null,
  ): EarlierAccount | null {
    if (!this.sources) return null;
    this.watch(this.sources, agent);
    this.current ??= currentAccountHome(this.sources.runtimeDirectory, agent);

    const reading: Reading = { agent, accountHome, current: this.current };

    if (!sameReading(reading, this.reading)) this.resolve(reading);

    return this.account;
  }

  // Moves whenever the account the snapshot shows may have changed, so a watcher reads the snapshot again.
  public revision(): number {
    return this.version;
  }

  public stop(): void {
    this.stopping.abort();
  }

  private resolve(reading: Reading): void {
    this.reading = reading;

    void readEarlierAccount(this.sources?.runtimeDirectory ?? '', reading)
      .catch((): null => null)
      .then((account) => {
        if (this.reading !== reading || this.stopping.signal.aborted) return;
        this.show(account);
        this.changed();
      });
  }

  private show(account: EarlierAccount | null): void {
    if (JSON.stringify(account) === JSON.stringify(this.account)) return;
    this.account = account;
    this.version += 1;
  }

  private watch(sources: AccountSources, agent: string): void {
    if (this.watchedAgent === agent) return;
    this.watchedAgent = agent;
    void this.follow(sources, agent).catch(() => {
      // A watch that fails leaves the account to the snapshot's next change.
    });
  }

  private async follow(sources: AccountSources, agent: string): Promise<void> {
    for await (const _change of sources.accounts.watch(
      agent,
      this.stopping.signal,
    )) {
      this.current = undefined;
      this.version += 1;
      this.changed();
    }
  }
}
