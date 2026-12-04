import type { SessionArchiveOutput } from '@repo/contracts';
import type { CheckoutCleanupRisk } from '@repo/git';
import type { SessionHandlerSources } from '../session-sources';
import {
  archiveSession,
  requireArchivable,
  requireIdle,
} from './archive-commands';
import { inspectArchiveCleanup } from './checkout-cleanup';
import { OwnSessionArchive } from './own-archive';

export class SessionArchives {
  private readonly own: OwnSessionArchive;
  public constructor(private readonly sources: SessionHandlerSources) {
    this.own = new OwnSessionArchive(sources);
  }

  public inspect(sessionId: string): Promise<CheckoutCleanupRisk> {
    requireArchivable(this.sources, sessionId);

    requireIdle(this.sources, sessionId);

    const { projectId, checkout } = this.sources.readSession(sessionId);

    return inspectArchiveCleanup(this.sources.database, {
      projectId,
      sessionId,
      checkout,
    });
  }

  public archive(
    sessionId: string,
    fingerprint?: string,
  ): Promise<SessionArchiveOutput> {
    return archiveSession(this.sources, sessionId, { fingerprint });
  }

  public archiveOwn(sessionId: string): Promise<SessionArchiveOutput> {
    return this.own.request(sessionId);
  }
}
