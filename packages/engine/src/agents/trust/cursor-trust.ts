import { mkdir, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Where Cursor keeps what it knows about a folder: its path with every non-alphanumeric character a dash.
export const cursorProjectFolder = (path: string, home = homedir()): string =>
  join(
    home,
    '.cursor',
    'projects',
    path.replace(/^\/+/, '').replaceAll(/[^a-zA-Z0-9]/g, '-'),
  );

/*
 * Trusts a folder the way Cursor's own prompt does: the marker it checks before opening a Session.
 * Cursor documents no other way to trust one folder, so this follows its file layout.
 * Cursor checks the folder's real path, so the marker is made for that.
 */
export async function trustCursorFolder(
  path: string,
  home = homedir(),
): Promise<void> {
  if (!(await stat(path)).isDirectory()) throw new Error(`No folder ${path}`);

  const real = await realpath(path);
  const folder = cursorProjectFolder(real, home);

  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, '.workspace-trusted'),
    JSON.stringify(
      { trustedAt: new Date().toISOString(), workspacePath: real },
      null,
      2,
    ),
  );
}
