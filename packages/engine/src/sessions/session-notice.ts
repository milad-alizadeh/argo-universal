import type { FeedUpdate } from '@repo/contracts';
import { queuedNoticeJob, readQueuedFeed } from '../feed';
import { AtomicWriterJob, type WriterJob } from '../storage';
import type { SessionHandlerSources } from './session-sources';

export type NoticeSources = Pick<
  SessionHandlerSources,
  'database' | 'findFeed' | 'findWriter' | 'readSession' | 'open'
>;

type NoticeWrite = {
  sessionId: string;
  notice: Extract<FeedUpdate, { sessionUpdate: 'notice' }>;
  // A write that commits with the Notice, or none.
  advance?: WriterJob;
};

// Writes a settled Notice into a Session's Feed outside any Turn, whether the Session is open or closed.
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
      ...(advance && { commitWith: advance }),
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
    advance ? new AtomicWriterJob([feedWrite, advance]) : feedWrite,
  );
}
