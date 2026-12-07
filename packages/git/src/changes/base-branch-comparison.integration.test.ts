import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commit, gitIn, type TestGit } from '../test-git.test.mocks';
import { repository, sessionWorktree } from '../test-repository.test.mocks';
import { readChangedFiles, readFileDiff } from '.';

const featureRef = 'refs/remotes/origin/feature';

const mergedPath = 'merged.txt';

const switchTo = (git: TestGit, ...branch: string[]): Promise<string> =>
  git('switch', '-q', ...branch);

// The current commit as `ref`, as if pushed there.
const pushed = (git: TestGit, ref: string): Promise<string> =>
  git('update-ref', ref, 'HEAD');

// A merge commits, so it names its author as `commit` does; CI has no git identity.
const mergeSession = (git: TestGit): Promise<string> =>
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.com',
    'merge',
    '-q',
    '--no-ff',
    '-m',
    'Merge',
    'argo/session-1',
  );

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

  await switchTo(git, '-c', 'feature');
  await addCommit(git, directory, mergedPath);
  await pushed(git, featureRef);
  await switchTo(git, 'main');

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

const snapshot = 'argo/main-wip-snapshot';

/*
 * A pull request merged into a snapshot of main that was then left behind: main moved on with other work, and the
 * Session's branch now matches main, so the Session has nothing of its own left.
 */
async function sessionMergedIntoStaleSnapshot(): Promise<MergeTarget> {
  const { directory, git } = await repository(false);

  await git('branch', snapshot);
  const checkout = await sessionWorktree(directory, git, snapshot);
  const session = gitIn(checkout);

  await addCommit(session, checkout, 'own.txt');
  await switchTo(git, snapshot);
  await mergeSession(git);
  await pushed(git, `refs/remotes/origin/${snapshot}`);
  await switchTo(git, 'main');
  await mergeSession(git);

  for (const path of ['later-1.txt', 'later-2.txt', 'later-3.txt'])
    await addCommit(git, directory, path);

  await session('reset', '-q', '--hard', 'main');

  return { directory, git, checkout };
}

it('compares against the main branch when the base branch forks from the Session before main does', async () => {
  const { directory, checkout } = await sessionMergedIntoStaleSnapshot();

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: snapshot,
  });

  expect(changes.mainBranch).toBe('main');
  expect(changes.summary).toEqual({ files: 0, additions: 0, deletions: 0 });
  expect(changes.files).toEqual([]);
});

it('reads no diff against a base branch the Session has left behind', async () => {
  const { directory, checkout } = await sessionMergedIntoStaleSnapshot();

  const diff = await readFileDiff({
    checkout,
    projectCheckout: directory,
    baseBranch: snapshot,
    path: 'later-1.txt',
  });

  expect(diff).toBeNull();
});

it('compares against the main branch when the base branch shares no history with the Session', async () => {
  const { directory, git, checkout } = await featureSession();

  await switchTo(git, '--orphan', 'unrelated');
  await addCommit(git, directory, 'unrelated.txt');
  await switchTo(git, 'main');

  const changes = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    baseBranch: 'unrelated',
  });

  expect(changes.mainBranch).toBe('main');
  expect(changes.files.map((file) => file.path)).toEqual([
    mergedPath,
    'own.txt',
  ]);
});
