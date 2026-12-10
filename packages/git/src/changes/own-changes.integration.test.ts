import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commit, gitIn, type TestGit } from '../test-git.test.mocks';
import { repository, sessionWorktree } from '../test-repository.test.mocks';
import { readChangedFiles } from '.';

const originMain = 'refs/remotes/origin/main';

const originHead = 'refs/remotes/origin/HEAD';

const ownFile = 'own.txt';

const upstreamFile = 'upstream.txt';

// Only the Session's own file, compared against the fresh remote main.
const onlyOwn = { main: 'origin/main', paths: [ownFile] };

const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];

// The current commit as `ref`, as if pushed or fetched there.
const pushed = (git: TestGit, ref: string): Promise<string> =>
  git('update-ref', ref, 'HEAD');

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
 * A repository whose local main is behind origin/main: origin has moved on by `ahead` commits nobody pulled, as when a
 * Session is cut from the freshly fetched remote while the person's local main sits weeks old.
 */
async function staleMain(ahead: string[]): Promise<{
  directory: string;
  git: TestGit;
}> {
  const history = await repository(false);

  await history.git('switch', '-q', '-c', 'fetched');

  for (const path of ahead)
    await addCommit(history.git, history.directory, path);

  await pushed(history.git, originMain);
  await history.git('symbolic-ref', originHead, originMain);
  await history.git('switch', '-q', 'main');
  await history.git('branch', '-D', 'fetched');

  return history;
}

// The Session's worktree, cut from the fetched origin/main.
const fromOriginMain = (history: {
  directory: string;
  git: TestGit;
}): Promise<string> =>
  sessionWorktree(history.directory, history.git, originMain);

const ownPaths = async (selection: {
  checkout: string;
  projectCheckout: string;
  forkBranch?: string;
}): Promise<{ main: string | null; paths: string[] }> => {
  const changes = await readChangedFiles(selection);

  return {
    main: changes.mainBranch,
    paths: changes.files.map(({ path }) => path),
  };
};

it("counts only the Session's own work when local main is far behind origin", async () => {
  const history = await staleMain(['upstream-1.txt', 'upstream-2.txt']);
  const checkout = await fromOriginMain(history);

  await addCommit(gitIn(checkout), checkout, ownFile);

  // The Checkout records `main`, the name of the ref it was cut from, whichever side of the remote that was.
  expect(
    await ownPaths({
      checkout,
      projectCheckout: history.directory,
      forkBranch: 'main',
    }),
  ).toEqual(onlyOwn);
});

it('never compares against the branch the main Checkout has checked out', async () => {
  const history = await staleMain([upstreamFile]);

  // origin names a default it no longer has, and the person is working on another branch in the main Checkout.
  await history.git('symbolic-ref', originHead, 'refs/remotes/origin/dev');
  await history.git('switch', '-q', '-c', 'figma-sync', originMain);
  await addCommit(history.git, history.directory, 'figma-1.txt');
  await addCommit(history.git, history.directory, 'figma-2.txt');
  await pushed(history.git, 'refs/remotes/origin/figma-sync');
  await history.git('config', 'branch.figma-sync.remote', 'origin');
  await history.git(
    'config',
    'branch.figma-sync.merge',
    'refs/heads/figma-sync',
  );

  const checkout = await fromOriginMain(history);

  await addCommit(gitIn(checkout), checkout, ownFile);

  expect(
    await ownPaths({ checkout, projectCheckout: history.directory }),
  ).toEqual(onlyOwn);
});

it('follows a Session branch rebased onto a newer main', async () => {
  const history = await staleMain([]);
  const checkout = await fromOriginMain(history);

  const session = gitIn(checkout);

  await addCommit(session, checkout, ownFile);

  // main moves on, is fetched, and the Session rebases onto it.
  await history.git('switch', '-q', '--detach', originMain);
  await addCommit(history.git, history.directory, 'later.txt');
  await pushed(history.git, originMain);
  await history.git('switch', '-q', 'main');
  await session(...identity, 'rebase', '-q', 'origin/main');

  expect(
    await ownPaths({
      checkout,
      projectCheckout: history.directory,
      forkBranch: 'main',
    }),
  ).toEqual(onlyOwn);
});

it('shows uncommitted files on top of committed ones', async () => {
  const history = await staleMain([upstreamFile]);
  const checkout = await fromOriginMain(history);

  await addCommit(gitIn(checkout), checkout, 'committed.txt');
  writeFileSync(join(checkout, 'draft.txt'), 'draft\n');

  expect(
    await ownPaths({
      checkout,
      projectCheckout: history.directory,
      forkBranch: 'main',
    }),
  ).toEqual({ ...onlyOwn, paths: ['committed.txt', 'draft.txt'] });
});

it('counts against the non-default branch the Session was created from', async () => {
  const history = await staleMain([upstreamFile]);

  // A feature branch with work of its own, cut from origin/main and pushed.
  await history.git('switch', '-q', '-c', 'feature', originMain);
  await addCommit(history.git, history.directory, 'feature.txt');
  await pushed(history.git, 'refs/remotes/origin/feature');
  await history.git('switch', '-q', 'main');

  const checkout = await sessionWorktree(
    history.directory,
    history.git,
    'refs/remotes/origin/feature',
  );

  await addCommit(gitIn(checkout), checkout, ownFile);

  expect(
    await ownPaths({
      checkout,
      projectCheckout: history.directory,
      forkBranch: 'feature',
    }),
  ).toEqual({ main: 'origin/feature', paths: [ownFile] });
});
