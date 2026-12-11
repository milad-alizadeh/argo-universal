import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const missing = (error: NodeJS.ErrnoException): undefined => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
  throw error;
};

// The real path of a file or folder, or nothing when it does not exist.
export const realPathOf = (path: string): Promise<string | undefined> =>
  realpath(path).catch(missing);

/*
 * The folders an Agent's media may be read from besides the Session's Checkout: the operating system's temporary folder, where recorders and test runs write, and `/tmp`, which is a different folder on macOS (`/private/tmp`).
 * `/tmp` is read only where it exists, so Windows has the temporary folder alone.
 */
export const temporaryFolders = (): string[] => [
  tmpdir(),
  ...(process.platform === 'win32' ? [] : ['/tmp']),
];

// Every allowed folder that exists, resolved, so a link inside the path cannot point the check at another folder.
export async function allowedRoots(
  checkout: string | undefined,
  temporary: readonly string[],
): Promise<string[]> {
  const roots = await Promise.all(
    [...(checkout ? [checkout] : []), ...temporary].map(realPathOf),
  );

  return roots.filter((root): root is string => root !== undefined);
}

// Whether a real path is below a real folder, by the way from one to the other leaving no `..` first.
export function isInside(root: string, path: string): boolean {
  const way = relative(root, path);

  return way !== '' && !isAbsolute(way) && way.split(sep)[0] !== '..';
}

/*
 * The absolute path a requested name stands for: an absolute path as it is, or a `file://` URI decoded.
 * A relative path, `~` and every other scheme name nothing, because the Server has no folder to read them from.
 */
export function requestedPath(path: string): string | undefined {
  if (path.startsWith('file:')) return fileUriPath(path);

  return isAbsolute(path) ? path : undefined;
}

function fileUriPath(uri: string): string | undefined {
  try {
    return fileURLToPath(uri);
  } catch {
    return undefined;
  }
}
