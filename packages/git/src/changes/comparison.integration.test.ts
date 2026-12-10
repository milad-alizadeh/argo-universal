import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commit, type TestGit } from '../test-git.test.mocks';
import {
  remoteFeatureRef,
  repository,
  sessionWorktree,
} from '../test-repository.test.mocks';
import { listComparisonBranches, readChangedFiles } from '.';

// The file the main Checkout's own branch holds, which origin's default branch does not.
const featurePath = 'feature.txt';

const featureRef = 'refs/heads/feature';

const mainRef = 'refs/heads/main';

const setRef = (git: TestGit, ref: string, target: string): Promise<string> =>
  git('update-ref', ref, target);

async function remoteCheckout(): Promise<{
  directory: string;
  checkout: string;
}> {
  const { directory, git } = await repository();

  await setRef(git, remoteFeatureRef, featureRef);
  await git('symbolic-ref', 'refs/remotes/origin/HEAD', remoteFeatureRef);

  return { directory, checkout: await sessionWorktree(directory, git) };
}

it('lists local and remote-tracking branches with distinct refs', async () => {
  const { directory, checkout } = await remoteCheckout();

  // The branch origin calls its default leads, ahead of the main Checkout's own branch.
  expect(
    await listComparisonBranches({ checkout, projectCheckout: directory }),
  ).toEqual([
    { name: 'origin/feature', ref: remoteFeatureRef },
    { name: 'main', ref: mainRef },
    { name: 'argo/session-1', ref: 'refs/heads/argo/session-1' },
    { name: 'feature', ref: featureRef },
  ]);
});

it('compares against a remote-tracking branch ref', async () => {
  const { directory, checkout } = await remoteCheckout();

  writeFileSync(join(checkout, 'draft.txt'), 'draft\n');

  const { files } = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    comparison: { branch: remoteFeatureRef },
  });

  expect(files).toEqual([
    { operation: 'add', path: 'draft.txt', additions: 1, deletions: 0 },
  ]);
});

it('compares against a local branch by its name', async () => {
  const { directory, checkout } = await remoteCheckout();

  const { files } = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    comparison: { branch: 'main' },
  });

  expect(files).toEqual([]);
});

it('uses a linked Project Checkout as the main comparison', async () => {
  const { directory, git } = await repository();

  await git('switch', '-q', 'feature');
  writeFileSync(join(directory, 'shared.txt'), 'feature\n');
  await git('add', 'shared.txt');
  await commit(git, 'Shared feature');
  await git('switch', '-q', 'main');
  const projectCheckout = join(directory, 'project');

  await git(
    'worktree',
    'add',
    '-q',
    '-b',
    'project-linked',
    projectCheckout,
    'feature',
  );
  const checkout = await sessionWorktree(directory, git);

  expect(await readChangedFiles({ checkout, projectCheckout })).toEqual({
    mainBranch: 'project-linked',
    files: [],
    summary: { files: 0, additions: 0, deletions: 0 },
    nextCursor: null,
  });
});

it("compares against the branch origin calls its default, not the main Checkout's branch", async () => {
  const { directory, git } = await repository();

  // origin's default is main, while the main Checkout sits on feature with work of its own.
  await setRef(git, 'refs/remotes/origin/main', mainRef);
  await git(
    'symbolic-ref',
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/main',
  );
  await git('switch', '-q', 'feature');
  writeFileSync(join(directory, featurePath), 'feature\n');
  await git('add', featurePath);
  await commit(git, 'Feature work');

  const checkout = await sessionWorktree(directory, git);

  expect(
    await readChangedFiles({ checkout, projectCheckout: directory }),
  ).toEqual({
    mainBranch: 'origin/main',
    files: [
      { operation: 'add', path: 'feature.txt', additions: 1, deletions: 0 },
    ],
    summary: { files: 1, additions: 1, deletions: 0 },
    nextCursor: null,
  });
});

/*
 * A local branch with work its remote of the same name lacks, and a Session cut from it: the branch a Checkout started
 * from is the local one, while a pull request's base is the remote's (ADR-0052).
 */
async function unpushedFeature(): Promise<{
  directory: string;
  checkout: string;
}> {
  const { directory, git } = await repository();

  await setRef(git, remoteFeatureRef, mainRef);
  await git('switch', '-q', 'feature');
  writeFileSync(join(directory, featurePath), 'feature\n');
  await git('add', featurePath);
  await commit(git, 'Feature work');
  await git('switch', '-q', 'main');

  return { directory, checkout: await sessionWorktree(directory, git) };
}

it('compares against the local branch a Checkout started from, not its remote', async () => {
  const { directory, checkout } = await unpushedFeature();

  expect(
    await readChangedFiles({
      checkout,
      projectCheckout: directory,
      forkBranch: 'feature',
    }),
  ).toMatchObject({ mainBranch: 'feature', files: [] });
});

it("compares against a named base branch's remote, ahead of the local branch", async () => {
  const { directory, checkout } = await unpushedFeature();

  expect(
    await readChangedFiles({
      checkout,
      projectCheckout: directory,
      baseBranch: 'feature',
      forkBranch: 'feature',
    }),
  ).toMatchObject({
    mainBranch: 'origin/feature',
    files: [
      { operation: 'add', path: featurePath, additions: 1, deletions: 0 },
    ],
  });
});
