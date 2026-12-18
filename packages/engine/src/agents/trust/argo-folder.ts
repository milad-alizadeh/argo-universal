import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Database } from '@repo/db';
import { project, session } from '@repo/db/schema';
import { worktreesFolder } from '@repo/git';
import { eq } from 'drizzle-orm';

export type ArgoFolderDeps = {
  database: Database;
  runtimeDirectory: string;
};

const isProjectPath = (deps: ArgoFolderDeps, path: string): boolean =>
  deps.database
    .select({ path: project.path })
    .from(project)
    .where(eq(project.path, path))
    .all().length > 0;

const isStoredCheckout = (deps: ArgoFolderDeps, path: string): boolean =>
  deps.database
    .select({ path: session.checkoutPath })
    .from(session)
    .where(eq(session.checkoutPath, path))
    .all().length > 0;

// Cursor names a folder by its real path, which a linked runtime folder does not spell the same way.
const realPath = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const projectIds = (deps: ArgoFolderDeps): readonly string[] =>
  deps.database
    .select({ id: project.id })
    .from(project)
    .all()
    .map(({ id }) => id);

/*
 * The folder Argo keeps the worktrees of the Project this Checkout belongs to in, for a Checkout Argo made.
 * A Session whose Agent refused its Checkout reached no row and left no folder, so the Checkout itself is
 * nothing to record; its worktrees folder stands for every Checkout Argo makes for that Project.
 */
const checkoutWorktreesFolder = (
  deps: ArgoFolderDeps,
  path: string,
): string | undefined => {
  const parent = realPath(dirname(path));

  return projectIds(deps).some(
    (id) => realPath(worktreesFolder(deps.runtimeDirectory, id)) === parent,
  )
    ? parent
    : undefined;
};

/*
 * The folder a Trust press records, or none when the path is no folder Argo opens Sessions in:
 * a Project's, a stored Session's Checkout, or the worktrees folder of a Checkout Argo made.
 */
export function argoTrustFolder(
  deps: ArgoFolderDeps,
  path: string,
): string | undefined {
  if (isProjectPath(deps, path) || isStoredCheckout(deps, path)) return path;

  return checkoutWorktreesFolder(deps, path);
}
