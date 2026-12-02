import { git, gitBytes } from '../git';
import type { ChangesSelection } from './comparison';
import { readTrackedComparison, readUntrackedPaths } from './comparison-reads';
import type { CheckoutFile } from './parse';
import { untrackedChanges } from './untracked';

// Where a changed file's old content is: the comparison commit and the path it had there.
export type CommittedFile = { commit: string; path: string };

/*
 * The two sides of one changed file: the committed one it is compared from, none for a new file,
 * and its path in the Checkout, none for a deleted one.
 */
export type FileVersions = {
  file: CheckoutFile;
  old: CommittedFile | null;
  current: string | null;
};

const leavesCheckout = (path: string): boolean =>
  path.startsWith('/') || path.split('/').includes('..');

const newFile = (file: CheckoutFile): FileVersions => ({
  file,
  old: null,
  current: file.path,
});

async function untrackedVersions(
  checkout: string,
  path: string,
): Promise<FileVersions | null> {
  const [file] = await untrackedChanges(checkout, [path]);

  return file ? newFile(file) : null;
}

// A changed file's sides, or null when the path names no changed file. An untracked path ignores the comparison, as its diff does.
export async function readFileVersions(
  selection: ChangesSelection & { path: string },
): Promise<FileVersions | null> {
  const { checkout, path } = selection;

  if (leavesCheckout(path)) return null;
  const tracked = readTrackedComparison(selection);

  tracked.catch(() => {});

  if ((await readUntrackedPaths(checkout)).has(path))
    return untrackedVersions(checkout, path);

  const { base, files } = await tracked;
  const file = files.get(path);

  if (!file) return null;

  if (file.operation === 'add') return newFile(file);

  return {
    file,
    old: { commit: base, path: file.oldPath ?? file.path },
    current: file.operation === 'delete' ? null : file.path,
  };
}

// A committed file's bytes, or null when it weighs more than `limitBytes`; its size is asked first, so a large one is never read.
export async function readCommittedFile(
  checkout: string,
  committed: CommittedFile,
  limitBytes: number,
): Promise<Buffer | null> {
  const object = `${committed.commit}:${committed.path}`;
  const size = Number(await git(checkout, ['cat-file', '-s', object]));

  if (!(size <= limitBytes)) return null;

  return gitBytes(checkout, ['cat-file', 'blob', object]);
}
