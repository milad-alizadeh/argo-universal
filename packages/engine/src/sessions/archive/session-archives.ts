import type { SessionArchiveOutput } from '@repo/contracts';
import type { CheckoutCleanupRisk } from '@repo/git';
import {
  markProjectRemoved,
  readActiveProjectSessionIds,
} from '../../projects';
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

  /*
   * Removing a Project archives each of its Sessions first, so their Agents, Runs and Checkouts close as an
   * archive closes them. A working Session refuses before any is archived; a failed archive leaves the Project listed.
   */
  public async removeProject(projectId: string): Promise<void> {
    const sessionIds = readActiveProjectSessionIds(
      this.sources.database,
      projectId,
    );

    for (const sessionId of sessionIds) requireIdle(this.sources, sessionId);

    for (const sessionId of sessionIds) await this.archive(sessionId);

    markProjectRemoved(this.sources.database, projectId);
  }

  public archiveOwn(sessionId: string): Promise<SessionArchiveOutput> {
    return this.own.request(sessionId);
  }
}
