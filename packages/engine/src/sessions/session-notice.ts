import type { FeedUpdate } from '@repo/contracts';
import { feedRow } from '@repo/db/schema';
import { and, eq } from 'drizzle-orm';
import { queuedNoticeJob, readQueuedFeed } from '../feed';
import { AtomicWriterJob, type WriterJob } from '../storage';
import type { SessionHandlerSources } from './session-sources';

export type NoticeSources = Pick<
  SessionHandlerSources,
  'database' | 'findFeed' | 'findWriter' | 'readSession' | 'open'
>;

type Notice = Extract<FeedUpdate, { sessionUpdate: 'notice' }>;

type NoticeWrite = {
  sessionId: string;
  notice: Notice;
  // Committed with the notice, when the notice records a change of its own.
  advance?: WriterJob;
};

// A Feed Notice through the Session's open Feed, or straight into its stored rows while it is closed.
export async function writeSessionNotice(
  sources: NoticeSources,
  { sessionId, notice, advance }: NoticeWrite,
): Promise<void> {
  const feed = sources.findFeed(sessionId);

  if (feed) {
    const committed = Promise.withResolvers<void>();
    feed.send({
      type: 'feed.change',
      turnId: null,
      change: { type: 'upsert', update: notice },
      commitWith: advance,
      committed,
    });

    return committed.promise;
  }

  const queued = readQueuedFeed(sources.findWriter(), sessionId);
  const { maxRevision } = sources.readSession(sessionId);

  const feedWrite = queuedNoticeJob(sources.database, {
    sessionId,
    notice,
    queued,
    maxRevision,
  });

  await sources.open.write(
    new AtomicWriterJob(advance ? [feedWrite, advance] : [feedWrite]),
  );
}

// Whether the Session's Feed already holds this row, so a notice said once is not said again.
export const feedHasRow = (
  { database }: Pick<NoticeSources, 'database'>,
  sessionId: string,
  id: string,
): boolean =>
  database
    .select({ id: feedRow.id })
    .from(feedRow)
    .where(and(eq(feedRow.sessionId, sessionId), eq(feedRow.id, id)))
    .get() !== undefined;
