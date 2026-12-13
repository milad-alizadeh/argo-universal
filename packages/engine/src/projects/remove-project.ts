import type { Database } from '@repo/db';
import { project, session } from '@repo/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { notifyProjectChanges } from './changes';

type ActiveSession = { id: string; parentSessionId: string | null };

// Every unarchived Session of the Project, children among them: each must be idle before any is archived.
export function readActiveProjectSessions(
  database: Database,
  projectId: string,
): ActiveSession[] {
  return database
    .select({ id: session.id, parentSessionId: session.parentSessionId })
    .from(session)
    .where(and(eq(session.projectId, projectId), isNull(session.archivedAt)))
    .all();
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
