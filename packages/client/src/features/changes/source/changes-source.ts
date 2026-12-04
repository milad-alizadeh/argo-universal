import type { SessionChangesOutput, SessionComparison } from '@repo/contracts';

// A token that is a new object whenever the Checkout may have changed; only its identity is read.
export type ChangesRevision = object;

// The Session whose Changes are read, and whether they are on screen: closed, nothing loads.
export interface ChangesScope {
  sessionId: string;
  open: boolean;
  // Changes, by identity, whenever the Checkout may have; each new value reloads the open Changes.
  revision: ChangesRevision;
}

// What the files and diffs are read against.
export interface ChangesQuery extends Pick<ChangesScope, 'sessionId' | 'open'> {
  comparison: SessionComparison;
}

// One read, as its answer arrives.
export interface Loaded<Data> {
  data?: Data;
  pending: boolean;
  error?: string;
}

// The pages of changed files read so far; while more wait, `loadMore` asks for the next, one request at a time.
export interface FilesPages {
  pages?: readonly SessionChangesOutput[];
  error?: string;
  more: boolean;
  loadMore: () => void;
}

// Each page adds a few viewports of lines to its file's row, so an open file mounts a little at a time.
export const diffLinesPerPage = 80;
