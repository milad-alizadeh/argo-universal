import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { commit } from '../test-git.test.mocks';
import { repository, sessionWorktree } from '../test-repository.test.mocks';
import { readChangedFiles } from '.';

it('lists an untracked symlink to a directory without line counts, beside its siblings', async () => {
  using log = vi.spyOn(console, 'error').mockImplementation((): void => {});
  const { directory, git } = await repository(false);

  writeFileSync(join(directory, 'tracked.txt'), 'keep\n');
  await git('add', 'tracked.txt');
  await commit(git, 'Track');
  const checkout = await sessionWorktree(directory, git, 'main');

  mkdirSync(join(checkout, 'real'));
  symlinkSync('real', join(checkout, 'linked'));
  writeFileSync(join(checkout, 'added.txt'), 'one\n');

  const { files } = await readChangedFiles({
    checkout,
    projectCheckout: directory,
    comparison: 'uncommitted',
  });

  expect(files).toEqual(
    expect.arrayContaining([
      { operation: 'add', path: 'added.txt', additions: 1, deletions: 0 },
      { operation: 'add', path: 'linked', additions: null, deletions: null },
    ]),
  );
  expect(log).toHaveBeenCalledWith(
    expect.stringMatching(/^git: rejected untracked numstat response #\d+$/),
    { path: 'linked', stat: '' },
  );
});
