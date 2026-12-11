import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import type { TestGit } from '../test-git.test.mocks';
import { repository, sessionWorktree } from '../test-repository.test.mocks';
import { listComparisonBranches, recentComparisonBranchLimit } from '.';

const execute = promisify(execFile);

const originMain = 'refs/remotes/origin/main';

// The branch `sessionWorktree` checks out.
const sessionBranch = 'argo/session-1';

const day = 24 * 60 * 60;

const now = Math.floor(Date.now() / 1000);

// The hash of a new commit on main's tree, committed `daysAgo` days ago.
async function commitAt(directory: string, daysAgo: number): Promise<string> {
  const date = `@${now - daysAgo * day} +0000`;

  const { stdout } = await execute(
    'git',
    ['commit-tree', 'main^{tree}', '-p', 'main', '-m', `${daysAgo} days ago`],
    {
      cwd: directory,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
        GIT_COMMITTER_DATE: date,
        GIT_AUTHOR_DATE: date,
      },
    },
  );

  return stdout.trim();
}

// A local branch or a remote-tracking ref at a commit `daysAgo` days old.
async function branchAt(
  repo: { directory: string; git: TestGit },
  ref: string,
  daysAgo: number,
): Promise<void> {
  await repo.git('update-ref', ref, await commitAt(repo.directory, daysAgo));
}

async function track(git: TestGit, branch: string): Promise<void> {
  await git('config', `branch.${branch}.remote`, 'origin');
  await git('config', `branch.${branch}.merge`, `refs/heads/${branch}`);
}

// The Project at `main`, a remote named origin that is never fetched, and the Session's worktree.
async function project(): Promise<{
  repo: { directory: string; git: TestGit };
  checkout: string;
}> {
  const repo = await repository();

  await repo.git('remote', 'add', 'origin', 'https://example.invalid/r.git');
  const checkout = await sessionWorktree(repo.directory, repo.git);

  return { repo, checkout };
}

const names = async (
  selection: Parameters<typeof listComparisonBranches>[0],
): Promise<string[]> =>
  (await listComparisonBranches(selection)).map((branch) => branch.name);

it('hides a local branch whose upstream is gone and the remote’s symbolic HEAD', async () => {
  const { repo, checkout } = await project();

  await branchAt(repo, 'refs/heads/merged', 1);
  await track(repo.git, 'merged');
  await branchAt(repo, originMain, 1);
  await repo.git('symbolic-ref', 'refs/remotes/origin/HEAD', originMain);

  const listed = await names({ checkout, projectCheckout: repo.directory });

  expect(listed).not.toContain('merged');
  expect(listed).not.toContain('origin/HEAD');
});

it('names a local branch and the remote-tracking ref it follows once, as the local branch', async () => {
  const { repo, checkout } = await project();

  await branchAt(repo, 'refs/heads/topic', 1);
  await branchAt(repo, 'refs/remotes/origin/topic', 1);
  await track(repo.git, 'topic');

  const listed = await names({ checkout, projectCheckout: repo.directory });

  expect(listed).toContain('topic');
  expect(listed).not.toContain('origin/topic');
});

it('lists the main, base and Session branches with their upstreams first, however old', async () => {
  const { repo, checkout } = await project();

  await branchAt(repo, originMain, 400);
  await track(repo.git, 'main');
  await branchAt(repo, 'refs/heads/release', 300);
  await branchAt(repo, 'refs/remotes/origin/release', 300);
  await track(repo.git, 'release');
  await branchAt(repo, `refs/remotes/origin/${sessionBranch}`, 200);
  await track(repo.git, sessionBranch);

  for (let index = 0; index < recentComparisonBranchLimit + 5; index += 1)
    await branchAt(repo, `refs/heads/recent-${index}`, 1);

  const listed = await names({
    checkout,
    projectCheckout: repo.directory,
    baseBranch: 'release',
  });

  expect(listed.slice(0, 6)).toEqual([
    'origin/main',
    'main',
    'origin/release',
    'release',
    `origin/${sessionBranch}`,
    sessionBranch,
  ]);
});

it('lists only the most recent other branches, newest first', async () => {
  const { repo, checkout } = await project();

  await repo.git('branch', '-D', 'feature');

  for (let index = 0; index < recentComparisonBranchLimit + 5; index += 1)
    await branchAt(repo, `refs/heads/topic-${index}`, index + 1);

  await branchAt(repo, 'refs/remotes/origin/stale', 900);

  const listed = await names({ checkout, projectCheckout: repo.directory });

  expect(listed).toEqual([
    'main',
    sessionBranch,
    ...Array.from(
      { length: recentComparisonBranchLimit },
      (_, index) => `topic-${index}`,
    ),
  ]);
});
