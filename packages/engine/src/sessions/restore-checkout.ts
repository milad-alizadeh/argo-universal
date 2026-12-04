import type { Database } from '@repo/db';
import { restoreMissingCheckout } from '@repo/git';
import { readProjectPath } from '../projects';
import { readStoredCheckout } from './session-record';

type CheckoutOwner = { sessionId: string; projectId: string };

/*
 * The Agent refuses a cwd that is gone, so a Session's own worktree comes back from its branch first (ADR-0008).
 * A borrower never owns its Checkout and the main checkout is never re-created, so only a `worktree` Checkout is.
 */
export async function restoreOwnedCheckout(
  database: Database,
  { sessionId, projectId }: CheckoutOwner,
): Promise<void> {
  const checkout = readStoredCheckout(database, sessionId);

  if (checkout?.type !== 'worktree') return;

  await restoreMissingCheckout(readProjectPath(database, projectId), checkout);
}
