import type { ChangesSummary } from '@repo/contracts';
import type { FileDiff } from '#features/feed';
import type { ChangesComparison } from './changes-comparison';
import type { ChangesImages } from './changes-images';

// The branches Compare Against offers.
export interface ChangesBranches {
  names: readonly string[];
  loading?: boolean;
  loadError?: string;
}

// A changed file as its row draws it; its diff loads in pages once the row is opened.
export type ChangedFile = Omit<FileDiff, 'hunks'> & {
  // Git reports no line counts for it, so its diff has no text to draw.
  binary?: boolean;
};

// What has loaded of one file's diff, a page of hunks at a time.
export interface FileDiffPages {
  pages: readonly FileDiff['hunks'][];
  // A page is on its way.
  loading?: boolean;
  // The Server holds more pages after the last one loaded.
  more?: boolean;
  loadError?: string;
}

export interface ChangesDiffReads {
  diffs: Readonly<Record<string, FileDiffPages>>;
  // The visible page boundary identifies the next page to load.
  onLoadDiff: (path: string, pages: number) => void;
}

type UseChangesDiffs = (paths: readonly string[]) => ChangesDiffReads;

export interface ChangesViewProps {
  comparison: ChangesComparison;
  // The default comparison's branch: the Session's pull request base, else the Project's main branch; unknown until the first page of files arrives.
  mainBranch?: string;
  branches: ChangesBranches;
  onComparisonChange: (comparison: ChangesComparison) => void;
  // The pages of changed files loaded so far; undefined until the first page for this comparison settles.
  files?: readonly ChangedFile[];
  // The whole comparison's counts, including the files no page has brought yet.
  summary?: ChangesSummary;
  // More files wait on the Server; the list asks for them as its end comes into view.
  moreFiles?: boolean;
  onLoadMoreFiles?: () => void;
  diffs?: ChangesDiffReads['diffs'];
  onLoadDiff?: ChangesDiffReads['onLoadDiff'];
  useDiffs?: UseChangesDiffs;
  // The last load failed; files from an earlier load stay on screen.
  loadError?: string;
  // The paths marked Viewed; a file that has changed since is no longer one of them.
  viewed: readonly string[];
  // Marking a file Viewed folds it; clearing the mark opens it again.
  onViewedChange: (path: string, viewed: boolean) => void;
  // The paths folded away, kept with the Session; without them the list keeps its own folds.
  folded?: readonly string[];
  onOpenChange?: (path: string, open: boolean) => void;
  // How a changed image is read; without it, an image shows the row a binary file does.
  images?: ChangesImages;
}
