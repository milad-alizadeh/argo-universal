import type { SessionComparison } from '@repo/contracts';
import type { Database } from '@repo/db';
import { followsBaseBranch, type ChangesSelection } from '@repo/git';
import { readProjectPath } from '../projects';
import { readCheckoutBaseBranch } from './session-record';

// The Session a base branch is asked for: ids only, like a Session row's Slot context.
export type BaseBranchSession = { sessionId: string; projectId: string };

// The branch a Plugin names for a Session's work to merge into, such as its pull request's base (ADR-0052).
export type ReadBaseBranch = (
  session: BaseBranchSession,
) => Promise<string | null>;

export type SelectionSources = {
  database: Database;
  baseBranch?: ReadBaseBranch;
};

type SessionCheckout = BaseBranchSession & { checkout: { path: string } };

/*
 * The Session's Checkout, the Project Checkout the default branch is read from, and the branch the Session's work merges
 * into: the one a Plugin names, such as its pull request's base, else the branch the Checkout forked from, so the
 * Changes stay against that branch however the main Checkout moves. An explicit comparison is read against its own ref
 * and only names that branch, so the Compare Against picker labels the default the same whatever is selected.
 */
export async function sessionChangesSelection(
  sources: SelectionSources,
  session: SessionCheckout,
  comparison?: SessionComparison,
): Promise<ChangesSelection> {
  const { sessionId, projectId } = session;

  const forked = readCheckoutBaseBranch(sources.database, sessionId);

  // Only the default comparison asks a Plugin, since asking starts one (ADR-0052); the forked branch is a row read.
  const named = followsBaseBranch(comparison)
    ? await sources.baseBranch?.({ sessionId, projectId })
    : null;

  return {
    checkout: session.checkout.path,
    projectCheckout: readProjectPath(sources.database, projectId),
    comparison,
    baseBranch: named ?? undefined,
    forkBranch: forked ?? undefined,
  };
}
