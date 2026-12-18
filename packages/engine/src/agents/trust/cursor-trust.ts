import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';

const marker = '.workspace-trusted';

/*
 * Cursor's own name for a folder: every non-alphanumeric character a dash, runs of them collapsed into one,
 * and the ends trimmed (`@cursor/utils`, `workspace-paths.js`). `/Users/me/.argo/worktrees/x` is
 * `Users-me-argo-worktrees-x`.
 */
const cursorFolderName = (path: string): string =>
  path
    .split(/[^a-zA-Z0-9]+/)
    .filter((part) => part !== '')
    .join('-');

// Where Cursor keeps what it knows about a folder.
export const cursorProjectFolder = (path: string, home = homedir()): string =>
  join(home, '.cursor', 'projects', cursorFolderName(path));

const markerFile = (path: string, home: string): string =>
  join(cursorProjectFolder(path, home), marker);

const hasMarker = async (path: string, home: string): Promise<boolean> => {
  try {
    await readFile(markerFile(path, home), 'utf8');

    return true;
  } catch {
    return false;
  }
};

const fewestSegments = 3;

// Cursor ignores a record on the home folder, a folder above it, or a path of fewer than three segments.
const coversFolders = (path: string, home: string): boolean =>
  path !== home &&
  !home.startsWith(path + sep) &&
  path.split(sep).filter((part) => part !== '').length >= fewestSegments;

const foldersAbove = (path: string): readonly string[] => {
  const parent = dirname(path);

  return parent === path ? [] : [parent, ...foldersAbove(parent)];
};

/*
 * Whether Cursor already trusts this folder: its own record, or one on a folder above it that Cursor counts.
 * Cursor keys its record by the real path, which its own working directory always is.
 */
export async function isCursorFolderTrusted(
  path: string,
  home = homedir(),
): Promise<boolean> {
  let real: string;

  try {
    real = await realpath(path);
  } catch {
    return false;
  }

  if (await hasMarker(real, home)) return true;

  for (const folder of foldersAbove(real))
    if (coversFolders(folder, home) && (await hasMarker(folder, home)))
      return true;

  return false;
}

/*
 * Trusts a folder the way Cursor's own prompt does: the marker it checks before opening a Session.
 * Cursor documents no other way to trust one folder, so this follows its file layout.
 * Cursor checks the folder's real path, so the marker is made for that.
 * `inheritedFrom` names the folder whose trust this one takes, as Cursor's own inheritance records it.
 */
export async function trustCursorFolder(
  path: string,
  home = homedir(),
  inheritedFrom?: string,
): Promise<void> {
  if (!(await stat(path)).isDirectory()) throw new Error(`No folder ${path}`);

  const real = await realpath(path);

  await mkdir(cursorProjectFolder(real, home), { recursive: true });
  await writeFile(markerFile(real, home), markerText(real, inheritedFrom));
}

type TrustMarker = {
  trustedAt: string;
  workspacePath: string;
  trustMethod?: string;
  sourceWorkspacePath?: string;
};

function markerText(path: string, inheritedFrom: string | undefined): string {
  const marked: TrustMarker = {
    trustedAt: new Date().toISOString(),
    workspacePath: path,
  };

  if (inheritedFrom !== undefined) {
    marked.trustMethod = 'inherited';
    marked.sourceWorkspacePath = inheritedFrom;
  }

  return JSON.stringify(marked, null, 2);
}
