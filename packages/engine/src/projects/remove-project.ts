import type { Database } from '@repo/db';
import { project, session } from '@repo/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { notifyProjectChanges } from './changes';
import { readStoredProjectById } from './project';

// The Project's Sessions that still need archiving: a child is archived with its parent.
export function readActiveProjectSessionIds(
  database: Database,
  projectId: string,
): string[] {
  readStoredProjectById(database, projectId);

  return database
    .select({ id: session.id })
    .from(session)
    .where(
      and(
        eq(session.projectId, projectId),
        isNull(session.archivedAt),
        isNull(session.parentSessionId),
      ),
    )
    .all()
    .map(({ id }) => id);
}

// The row stays, so its archived Sessions keep their Project and adding the folder again restores it.
export function markProjectRemoved(
  database: Database,
  projectId: string,
): void {
  database
    .update(project)
    .set({ removedAt: Date.now() })
    .where(eq(project.id, projectId))
    .run();
  notifyProjectChanges(database);
}
