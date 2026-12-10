import { expect, it } from 'vitest';
import { resolveWorktreeBaseBranch } from './index';
import type { TestGit } from './test-git.test.mocks';
import { repository } from './test-repository.test.mocks';

const originHead = 'refs/remotes/origin/HEAD';

// The current commit as origin's `branch`, as if fetched.
const fetched = (git: TestGit, branch: string): Promise<string> =>
  git('update-ref', `refs/remotes/origin/${branch}`, 'HEAD');

// origin names `branch` as its default, whether or not Git still tracks it.
const originDefault = (git: TestGit, branch: string): Promise<string> =>
  git('symbolic-ref', originHead, `refs/remotes/origin/${branch}`);

it('keeps a saved base branch that is still a local branch', async (): Promise<void> => {
  const { directory } = await repository();

  expect(await resolveWorktreeBaseBranch(directory, 'feature')).toBe('feature');
});

it('keeps a saved base branch that only origin still tracks', async (): Promise<void> => {
  const { directory, git } = await repository(false);

  await fetched(git, 'release');

  expect(await resolveWorktreeBaseBranch(directory, 'release')).toBe('release');
});

it("falls back to origin's default branch when the saved base branch is gone", async (): Promise<void> => {
  const { directory, git } = await repository(false);

  await fetched(git, 'trunk');
  await originDefault(git, 'trunk');

  expect(await resolveWorktreeBaseBranch(directory, 'dev')).toBe('trunk');
});

it("falls back to the local default branch when origin's default branch is gone too", async (): Promise<void> => {
  const { directory, git } = await repository();

  // The remote deleted dev, which origin/HEAD still names.
  await originDefault(git, 'dev');
  await git('switch', '-q', 'feature');

  expect(await resolveWorktreeBaseBranch(directory, 'dev')).toBe('main');
});

it("falls back to origin's main, not the main checkout's branch, when origin names a default it no longer has", async (): Promise<void> => {
  const { directory, git } = await repository();

  await fetched(git, 'main');
  await originDefault(git, 'dev');
  // The person is working on another branch in the main checkout.
  await git('switch', '-q', 'feature');

  expect(await resolveWorktreeBaseBranch(directory, 'dev')).toBe('main');
});

it('keeps the saved base branch when nothing can stand in for it', async (): Promise<void> => {
  const { directory, git } = await repository(false);

  await git('switch', '-q', '--detach');
  await git('branch', '-q', '-m', 'main', 'trunk');

  expect(await resolveWorktreeBaseBranch(directory, 'dev')).toBe('dev');
});
