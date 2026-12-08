import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  checkoutCleanupRisk,
  removeArchivedCheckout,
  removeArchivedLeftover,
  removeIgnoredOutput,
} from './index';
import { commit, gitIn } from './test-git.test.mocks';
import { repository, sessionWorktree } from './test-repository.test.mocks';

// A Session worktree that ignores build output and env files, as a pnpm or Expo project does.
async function ignoringWorktree(): Promise<{
  directory: string;
  path: string;
}> {
  const { directory, git } = await repository();
  const path = await sessionWorktree(directory, git);
  const session = gitIn(path);

  writeFileSync(join(path, '.gitignore'), 'node_modules/\nandroid/\n.env*\n');
  writeFileSync(join(path, 'app.ts'), 'export const app = 1;\n');
  await session('add', '.gitignore', 'app.ts');
  await commit(session, 'App');

  return { directory, path };
}

const build = (path: string): void => {
  mkdirSync(join(path, 'node_modules', 'react'), { recursive: true });
  writeFileSync(join(path, 'node_modules', 'react', 'index.js'), '');
  mkdirSync(join(path, 'android', 'app', 'build'), { recursive: true });
  writeFileSync(join(path, 'android', 'app', 'build', 'app.apk'), 'apk');
};

it('treats ignored build output as rebuildable, so a clean Checkout is removable', async () => {
  const { directory, path } = await ignoringWorktree();
  build(path);

  expect(await checkoutCleanupRisk(directory, path)).toEqual({ kind: 'safe' });

  await removeArchivedCheckout(
    directory,
    { path, branch: null },
    { force: false },
  );
  expect(existsSync(path)).toBe(false);
});

it('keeps a clean Checkout that holds an ignored env file', async () => {
  const { directory, path } = await ignoringWorktree();
  build(path);
  writeFileSync(join(path, '.env.local'), 'TOKEN=kept');

  expect(await checkoutCleanupRisk(directory, path)).toEqual({
    kind: 'uncertain',
  });
});

it('names a folder Git half-removed as a leftover, and removes it', async () => {
  const { directory, path } = await ignoringWorktree();
  build(path);
  rmSync(join(path, '.git'));
  rmSync(join(path, 'app.ts'));
  await gitIn(directory)('worktree', 'prune');

  expect(await checkoutCleanupRisk(directory, path)).toEqual({
    kind: 'leftover',
  });

  await removeArchivedLeftover(directory, path);
  expect(existsSync(path)).toBe(false);
});

it('never treats a listed worktree or another repository as a leftover', async () => {
  const { directory, path } = await ignoringWorktree();
  const other = join(directory, 'other');
  mkdirSync(join(other, '.git'), { recursive: true });

  await expect(removeArchivedLeftover(directory, path)).rejects.toThrow(
    'is not a leftover',
  );
  await expect(removeArchivedLeftover(directory, other)).rejects.toThrow(
    'is not a leftover',
  );
  expect(existsSync(join(path, 'app.ts'))).toBe(true);
  expect(existsSync(other)).toBe(true);
});

it('deletes only ignored build output from a Checkout that holds work', async () => {
  const { directory, path } = await ignoringWorktree();
  build(path);
  writeFileSync(join(path, 'app.ts'), 'export const app = 2;\n');
  writeFileSync(join(path, 'notes.md'), 'Unsaved notes');
  writeFileSync(join(path, '.env'), 'TOKEN=kept');
  const before = await checkoutCleanupRisk(directory, path);

  await removeIgnoredOutput(path);

  expect(existsSync(join(path, 'node_modules'))).toBe(false);
  expect(existsSync(join(path, 'android'))).toBe(false);
  expect(existsSync(join(path, 'notes.md'))).toBe(true);
  expect(existsSync(join(path, '.env'))).toBe(true);
  expect(await checkoutCleanupRisk(directory, path)).toEqual(before);
});

it('keeps a Checkout whose env file sits inside a wholly ignored folder, and slims nothing there', async () => {
  const { directory, path } = await ignoringWorktree();
  build(path);
  writeFileSync(join(path, 'android', '.env.release'), 'KEY=kept');

  expect(await checkoutCleanupRisk(directory, path)).toEqual({
    kind: 'uncertain',
  });

  writeFileSync(join(path, 'notes.md'), 'Unsaved notes');
  await removeIgnoredOutput(path);

  expect(existsSync(join(path, 'android', '.env.release'))).toBe(true);
});
