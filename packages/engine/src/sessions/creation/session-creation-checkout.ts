import type { SessionNewInput } from '@repo/contracts';
import type { Database } from '@repo/db';
import { CheckoutBaseMissing, resolveCheckoutBase } from '@repo/git';
import { TRPCError } from '@trpc/server';
import { readListedProjectPath } from '../../projects';

async function requireBranch(
  projectPath: string,
  branch: string,
): Promise<void> {
  try {
    await resolveCheckoutBase(projectPath, branch);
  } catch (error) {
    if (!(error instanceof CheckoutBaseMissing)) throw error;
    throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
  }
}

export async function requireCheckoutProjectPath(
  database: Database,
  newSession: Pick<SessionNewInput, 'projectId' | 'checkout'>,
): Promise<string> {
  const projectPath = readListedProjectPath(database, newSession.projectId);

  if (newSession.checkout.type === 'worktree')
    await requireBranch(projectPath, newSession.checkout.baseBranch);

  return projectPath;
}

// A borrowed Checkout needs a Session to borrow from: the App and the user token start none.
export function requireStarter(
  newSession: Pick<SessionNewInput, 'checkout'>,
  startedBySessionId: string | null,
): void {
  if (newSession.checkout.type === 'starter' && startedBySessionId === null)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: "Only a Session can start a Session in its starter's Checkout",
    });
}
