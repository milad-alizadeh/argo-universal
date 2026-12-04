import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { git } from './git';
import { listBranches, type Checkout } from './repository';

/*
 * A Session's worktree can vanish while its branch stays (ADR-0008): put it back from that branch.
 * A Checkout with no branch, or whose branch is gone, is left for the Agent's own error.
 */
export async function restoreMissingCheckout(
  projectPath: string,
  checkout: Checkout,
  signal?: AbortSignal,
): Promise<boolean> {
  const { path, branch } = checkout;

  if (!branch || !path || existsSync(path)) return false;

  if (!(await listBranches(projectPath, signal)).branches.includes(branch))
    return false;

  // Git still lists a worktree whose folder is gone, and would refuse to add its branch again.
  await git(projectPath, ['worktree', 'prune'], signal);
  await mkdir(dirname(path), { recursive: true });
  await git(projectPath, ['worktree', 'add', '--', path, branch], signal);

  return true;
}
