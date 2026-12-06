import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commit, gitIn, type TestGit } from '../test-git.test.mocks';
import { repository, sessionWorktree } from '../test-repository.test.mocks';
import { readChangedFiles, readFileDiff } from '.';

const featureRef = 'refs/remotes/origin/feature';

const mergedPath = 'merged.txt';

type MergeTarget = { directory: string; git: TestGit; checkout: string };

async function addCommit(
  git: TestGit,
  directory: string,
  path: string,
): Promise<void> {
  writeFileSync(join(directory, path), `${path}\n`);
  await git('add', path);
  await commit(git, path);
}

/*
 * A feature branch that already holds other merged work, pushed to origin, and a Session cut from it with one commit of
 * its own: the shape of a pull request into a feature branch rather than into main.
 */
async function featureSession(): Promise<MergeTarget> {
  const { directory, git } = await repository(false);

  await git('switch', '-q', '-c', 'feature');
  await addCommit(git, directory, mergedPath);
  await git('update-ref', featureRef, 'HEAD');
  await git('switch', '-q', 'main');

  const checkout = await sessionWorktree(directory, git, 'feature');

  await addCommit(gitIn(checkout), checkout, 'own.txt');

  return { directory, git, checkout };
}

const ownFile = {
  operation: 'add',
  path: 'own.txt',
  additions: 1,
  deletions: 0,
} as const;

it('compares against the remote base branch the Session merges into', async () => {
  const { directory, checkout } = await featureSession();

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: 'feature',
  });

  expect(changes.mainBranch).toBe('origin/feature');
  expect(changes.files).toEqual([ownFile]);
  expect(changes.summary).toEqual({ files: 1, additions: 1, deletions: 0 });
});

it('compares against the main branch when the Session names no base branch', async () => {
  const { directory, checkout } = await featureSession();

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
  });

  expect(changes.mainBranch).toBe('main');
  expect(changes.files.map((file) => file.path)).toEqual([
    mergedPath,
    'own.txt',
  ]);
});

it('reads a diff against the base branch', async () => {
  const { directory, checkout } = await featureSession();
  const selection = { checkout, projectCheckout: directory };

  const merged = await readFileDiff({
    ...selection,
    baseBranch: 'feature',
    path: mergedPath,
  });

  const own = await readFileDiff({
    ...selection,
    baseBranch: 'feature',
    path: 'own.txt',
  });

  expect(merged).toBeNull();
  expect(own?.file).toEqual(ownFile);
});

it('uses the local base branch when origin has none', async () => {
  const { directory, git, checkout } = await featureSession();

  await git('update-ref', '-d', featureRef);

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: 'feature',
  });

  expect(changes.mainBranch).toBe('feature');
  expect(changes.files).toEqual([ownFile]);
});

it('falls back to the main branch when the base branch is not in the repository', async () => {
  const { directory, checkout } = await featureSession();

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: 'release/unknown',
  });

  expect(changes.mainBranch).toBe('main');
  expect(changes.summary.files).toBe(2);
});

it('keeps an explicitly chosen comparison over the base branch', async () => {
  const { directory, checkout } = await featureSession();

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: 'feature',
    comparison: { branch: 'main' },
  });

  expect(changes.summary.files).toBe(2);
});
