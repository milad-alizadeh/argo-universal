import type { ChangesSelection } from './comparison';
import {
  readTrackedComparison,
  readUntrackedPaths,
  type TrackedChanges,
} from './comparison-reads';

const leavesCheckout = (path: string): boolean =>
  path.startsWith('/') || path.split('/').includes('..');

// How one changed file is read: as an untracked file, or from the tracked comparison.
export type ChangedFileReads<T> = {
  untracked: (checkout: string, path: string) => Promise<T | null>;
  tracked: (tracked: Promise<TrackedChanges>) => Promise<T | null>;
};

/*
 * One changed file read the way its kind needs, or null for a path outside the Checkout. The untracked files and the
 * tracked comparison are read side by side; an untracked path ignores the comparison, even one that failed.
 */
export async function readChangedFile<T>(
  selection: ChangesSelection & { path: string },
  reads: ChangedFileReads<T>,
): Promise<T | null> {
  const { checkout, path } = selection;

  if (leavesCheckout(path)) return null;
  const tracked = readTrackedComparison(selection);

  tracked.catch(() => {});

  if ((await readUntrackedPaths(checkout)).has(path))
    return reads.untracked(checkout, path);

  return reads.tracked(tracked);
}
