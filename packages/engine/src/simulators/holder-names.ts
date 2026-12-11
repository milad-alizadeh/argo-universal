import { basename } from 'node:path';
import type { Database } from '@repo/db';
import { project, session } from '@repo/db/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { HolderNames } from './simulator-ports';

// Names a Checkout by its Project, its latest open Session and its folder, for the device list.
export const sessionHolderNames = (database: Database): HolderNames => ({
  of: async ({ projectId, checkoutPath }) => {
    const latest = database
      .select({ title: session.title })
      .from(session)
      .where(
        and(
          eq(session.projectId, projectId),
          eq(session.checkoutPath, checkoutPath),
          isNull(session.archivedAt),
        ),
      )
      .orderBy(desc(session.activityAt))
      .get();

    const owner = database
      .select({ name: project.name })
      .from(project)
      .where(eq(project.id, projectId))
      .get();

    return {
      project: owner?.name ?? '',
      session: latest?.title.trim() ? latest.title : null,
      checkout: basename(checkoutPath),
    };
  },
});
