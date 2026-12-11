import { type CheckoutInput, createWorktree } from './checkout-worktree';
import { git } from './git';
import { type CreatedCheckout, readMainCheckout } from './repository';

// The Project may have been registered through any of its working trees.
export async function createCheckout(
  input: CheckoutInput,
  signal?: AbortSignal,
): Promise<CreatedCheckout> {
  const main = readMainCheckout(
    await git(
      input.projectPath,
      ['worktree', 'list', '--porcelain', '-z'],
      signal,
    ),
  );

  // The main Checkout starts from the branch it is on, so its Changes are the working tree against that branch.
  if (input.choice.type === 'main') return { ...main, baseBranch: main.branch };

  return createWorktree({ ...input, choice: input.choice }, signal);
}
