import { basename } from 'node:path';
import type { Database } from '@repo/db';
import { project, session } from '@repo/db/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { CheckoutSessions, HolderNames } from './simulator-ports';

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

// A Checkout has an open Session while any Session on it is not archived.
export const openCheckoutSessions = (database: Database): CheckoutSessions => ({
  hasOpen: ({ projectId, checkoutPath }) =>
    database
      .select({ id: session.id })
      .from(session)
      .where(
        and(
          eq(session.projectId, projectId),
          eq(session.checkoutPath, checkoutPath),
          isNull(session.archivedAt),
        ),
      )
      .get() !== undefined,
});
