import { mkdir, mkdtemp, readFile, realpath, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { z } from 'zod';
import {
  cursorProjectFolder,
  isCursorFolderTrusted,
  trustCursorFolder,
} from './cursor-trust';

const newHome = (): Promise<string> => mkdtemp(join(tmpdir(), 'cursor-home-'));

it('names the folder Cursor keeps for a path as the path with dashes', () => {
  expect(cursorProjectFolder('/Users/me/code/my_app.v2', '/home')).toBe(
    '/home/.cursor/projects/Users-me-code-my-app-v2',
  );
});

it("writes the marker Cursor's own prompt writes", async () => {
  const home = await newHome();
  const folder = await mkdtemp(join(tmpdir(), 'cursor-folder-'));

  await trustCursorFolder(folder, home);

  const marker = z
    .object({ workspacePath: z.string() })
    .parse(
      JSON.parse(
        await readFile(
          join(
            cursorProjectFolder(await realpath(folder), home),
            '.workspace-trusted',
          ),
          'utf8',
        ),
      ),
    );

  expect(marker.workspacePath).toBe(await realpath(folder));
});

it('refuses a path that is not a folder', async () => {
  await expect(
    trustCursorFolder('/definitely/not/here', '/nowhere'),
  ).rejects.toThrow('ENOENT');
});

it("keys the marker by the folder's real path, which Cursor checks", async () => {
  const home = await newHome();
  const folder = await mkdtemp(join(tmpdir(), 'cursor-folder-'));
  const link = join(await mkdtemp(join(tmpdir(), 'cursor-link-')), 'link');

  await symlink(folder, link);
  await trustCursorFolder(link, home);

  const marker = z
    .object({ workspacePath: z.string() })
    .parse(
      JSON.parse(
        await readFile(
          join(
            cursorProjectFolder(await realpath(folder), home),
            '.workspace-trusted',
          ),
          'utf8',
        ),
      ),
    );

  expect(marker.workspacePath).toBe(await realpath(folder));
});

/*
 * Cursor collapses runs of non-alphanumeric characters into one dash and trims the ends
 * (`workspace-paths.js`), so `/Users/me/.argo/worktrees/x` is `Users-me-argo-worktrees-x`,
 * not `Users-me--argo-worktrees-x`.
 */
it('collapses a run of non-alphanumeric characters into one dash, as Cursor does', () => {
  expect(cursorProjectFolder('/Users/me/.argo/worktrees/x', '/home')).toBe(
    '/home/.cursor/projects/Users-me-argo-worktrees-x',
  );
});

/*
 * Cursor trusts a folder below one the owner trusted, as long as that folder is not the home folder,
 * above it, or shorter than three segments (`approval.tsx`).
 */
it('counts a trusted folder above the path, as Cursor does', async () => {
  const home = await newHome();
  const root = await realpath(await mkdtemp(join(tmpdir(), 'trusted-')));
  const above = join(root, 'code');
  const below = join(above, 'app', 'src');

  await mkdir(below, { recursive: true });
  await trustCursorFolder(above, home);

  expect(await isCursorFolderTrusted(below, home)).toBe(true);
});

it('ignores a trusted home folder, as Cursor does', async () => {
  const home = await realpath(await newHome());
  const below = join(home, 'code', 'app');

  await mkdir(below, { recursive: true });
  await trustCursorFolder(home, home);

  expect(await isCursorFolderTrusted(below, home)).toBe(false);
});

it('trims the dashes a trailing separator leaves', () => {
  expect(cursorProjectFolder('/Users/me/code/', '/home')).toBe(
    '/home/.cursor/projects/Users-me-code',
  );
});
