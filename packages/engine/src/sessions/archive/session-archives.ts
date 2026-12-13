import type { SessionArchiveOutput } from '@repo/contracts';
import type { CheckoutCleanupRisk } from '@repo/git';
import {
  markProjectRemoved,
  readActiveProjectSessions,
  requireListedProject,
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
   * Removing a Project archives each of its Sessions first, so their Agents, Runs and Checkouts close as an archive
   * closes them; a child is archived with its parent. Any working Session, child or parent, refuses before one is
   * archived. An archive that fails later leaves the Project listed, and removing it again archives the rest.
   */
  public async removeProject(projectId: string): Promise<void> {
    const { database } = this.sources;

    requireListedProject(database, projectId);

    const active = readActiveProjectSessions(database, projectId);

    for (const { id } of active) requireIdle(this.sources, id);

    for (const { id, parentSessionId } of active)
      if (parentSessionId === null) await this.archive(id);

    markProjectRemoved(database, projectId);
  }

  public archiveOwn(sessionId: string): Promise<SessionArchiveOutput> {
    return this.own.request(sessionId);
  }
}
