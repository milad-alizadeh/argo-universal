import type { Observer } from 'xstate';
import type { SessionActorRef } from '../session-machine';
import {
  sessionAccountHome,
  type SnapshotAccount,
  withEarlierAccount,
} from './earlier-account';
import type { SnapshotEvent, WatchOptions } from './observer';
import { SessionSnapshotReader } from './reader';
import type { FeedSources } from './snapshot-feed';

type PublishedSnapshot = Extract<
  SnapshotEvent,
  { type: 'snapshot' }
>['snapshot'];

// Where snapshots go, and the account they show when the Session is on an earlier one.
type PublicationTarget = {
  listener: Observer<SnapshotEvent>;
  account: SnapshotAccount;
};

export class SnapshotPublication {
  private serialized = '';
  private feed: FeedSources[0];
  private subagentIds: readonly string[] = [];
  private sources: readonly unknown[] = [];
  private readonly reader: SessionSnapshotReader;
  private readonly listener: Observer<SnapshotEvent>;
  private readonly account: SnapshotAccount;
  public constructor(
    private readonly options: WatchOptions,
    private readonly sessionId: string,
    { listener, account }: PublicationTarget,
  ) {
    this.reader = new SessionSnapshotReader(options);
    this.listener = listener;
    this.account = account;
  }

  // A new Feed actor is published even when the snapshot reads the same, so the stream reattaches to its batches.
  public publish(
    session: SessionActorRef | undefined,
    feedSources: FeedSources,
  ): boolean {
    const reattached = this.reattached(feedSources[0]);

    if (
      !this.sourcesChanged([
        ...sessionSources(session, feedSources),
        this.account.revision(),
      ])
    )
      return false;
    const result = this.reader.read(this.sessionId, session);
    const snapshot = this.withAccount(result.snapshot, session);

    if (!this.isNew(snapshot, reattached)) return false;
    this.publishSnapshot(snapshot);

    return result.isClosed;
  }

  private withAccount(
    snapshot: PublishedSnapshot,
    session: SessionActorRef | undefined,
  ): PublishedSnapshot {
    const accountHome = sessionAccountHome(
      this.options,
      this.sessionId,
      session,
    );

    return withEarlierAccount(
      snapshot,
      this.account.read(snapshot.agent, accountHome),
    );
  }

  // The revision and epoch move on every streamed chunk and the App reads rows for them, so they alone do not make a snapshot new; the next snapshot that does carries the latest.
  private isNew(snapshot: PublishedSnapshot, reattached: boolean): boolean {
    const serialized = JSON.stringify({
      ...snapshot,
      maxRevision: 0,
      epoch: 0,
    });

    if (serialized === this.serialized && !reattached) return false;
    this.serialized = serialized;

    return true;
  }

  public sessionIds(): readonly string[] {
    return [this.sessionId, ...this.subagentIds];
  }

  private publishSnapshot(snapshot: PublishedSnapshot): void {
    this.subagentIds = snapshot.subagents.map(
      (subagent): string => subagent.sessionId,
    );
    this.listener.next?.({ type: 'snapshot', snapshot });
  }

  private reattached(feed: FeedSources[0]): boolean {
    const changed = feed !== undefined && feed !== this.feed;

    this.feed = feed;

    return changed;
  }

  private sourcesChanged(sources: readonly unknown[]): boolean {
    const changed = sources.some(
      (source, index): boolean => source !== this.sources[index],
    );

    this.sources = sources;

    return changed;
  }
}

function sessionSources(
  actor: SessionActorRef | undefined,
  feedSources: FeedSources,
): readonly unknown[] {
  const session = actor?.getSnapshot();

  return [actor, ...snapshotSources(session), ...feedSources];
}

function snapshotSources(
  session: ReturnType<SessionActorRef['getSnapshot']> | undefined,
): readonly unknown[] {
  return session
    ? [session.status, session.value, session.context]
    : [undefined, undefined, undefined];
}
