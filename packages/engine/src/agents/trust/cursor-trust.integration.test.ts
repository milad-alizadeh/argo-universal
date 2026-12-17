import { mkdtemp, readFile, realpath, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { cursorProjectFolder, trustCursorFolder } from './cursor-trust';

it('names the folder Cursor keeps for a path as the path with dashes', () => {
  expect(cursorProjectFolder('/Users/me/code/my_app.v2', '/home')).toBe(
    '/home/.cursor/projects/Users-me-code-my-app-v2',
  );
});

it("writes the marker Cursor's own prompt writes", async () => {
  const home = await mkdtemp(join(tmpdir(), 'cursor-home-'));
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
  const home = await mkdtemp(join(tmpdir(), 'cursor-home-'));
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
