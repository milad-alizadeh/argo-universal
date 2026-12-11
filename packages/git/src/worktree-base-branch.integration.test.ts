import { expect, it } from 'vitest';
import { createCheckout } from './index';
import { repository } from './test-repository.test.mocks';

const worktreeChoice = (
  projectPath: string,
  baseBranch: string,
): Parameters<typeof createCheckout>[0] => ({
  projectPath,
  projectId: 'project',
  sessionId: 'session-1',
  choice: { type: 'worktree', baseBranch },
  runtimeDirectory: `${projectPath}/runtime`,
});

it('reports the local branch a worktree forked from', async (): Promise<void> => {
  const { directory } = await repository();

  const checkout = await createCheckout(worktreeChoice(directory, 'feature'));

  expect(checkout.baseBranch).toBe('feature');
});

it('reports the branch a worktree forked from when only origin tracks it', async (): Promise<void> => {
  const { directory, git } = await repository(false);

  await git('update-ref', 'refs/remotes/origin/release', 'HEAD');

  const checkout = await createCheckout(worktreeChoice(directory, 'release'));

  expect(checkout.baseBranch).toBe('release');
});

it("reports the repository's default branch when the Project holds no branch of the asked-for name", async (): Promise<void> => {
  const { directory, git } = await repository(false);

  await git('update-ref', 'refs/remotes/origin/trunk', 'HEAD');
  await git(
    'symbolic-ref',
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/trunk',
  );

  const checkout = await createCheckout(worktreeChoice(directory, 'dev'));

  expect(checkout.baseBranch).toBe('trunk');
});
