import type { SessionComparison } from '@repo/contracts';
import type { Database } from '@repo/db';
import type { ChangesSelection } from '@repo/git';
import { readProjectPath } from '../projects';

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

const followsBase = (comparison: SessionComparison | undefined): boolean =>
  comparison === undefined || comparison === 'main';

/*
 * The Session's Checkout and the Project Checkout whose branch supplies the default comparison. When a Plugin names the
 * branch the Session's work merges into, the default comparison follows that branch instead, so the counts match the
 * pull request's; an explicit comparison never asks.
 */
export async function sessionChangesSelection(
  sources: SelectionSources,
  session: SessionCheckout,
  comparison?: SessionComparison,
): Promise<ChangesSelection> {
  const selection = {
    checkout: session.checkout.path,
    projectCheckout: readProjectPath(sources.database, session.projectId),
    comparison,
  };

  if (!followsBase(comparison)) return selection;

  const { sessionId, projectId } = session;
  const baseBranch = await sources.baseBranch?.({ sessionId, projectId });

  return baseBranch ? { ...selection, baseBranch } : selection;
}
