import { useMemo, useState } from 'react';
import type { ChangesViewProps } from '#features/changes';
import type { FileDiff } from '#features/feed';
import {
  compared,
  initialChangesState,
  markedViewed,
  setOpen,
} from '../../../features/changes/state/changes-state';
import { uniqueChangedFiles } from '../../../features/changes/view/changes-files';

type StoryFile = FileDiff & { binary?: boolean };

type ChangesStoryProps = Omit<
  ChangesViewProps,
  | 'comparison'
  | 'viewed'
  | 'folded'
  | 'onComparisonChange'
  | 'onViewedChange'
  | 'onOpenChange'
>;

export type ChangesStoryFixture = ChangesStoryProps & {
  otherComparison?: ChangesStoryProps;
};

const branches = { names: ['main'] };

export function changesProps(edits: readonly StoryFile[]): ChangesStoryProps {
  const files = uniqueChangedFiles(edits).map(
    ({ hunks: _hunks, ...file }) => file,
  );

  return {
    files,
    mainBranch: 'main',
    branches,
    summary: {
      files: files.length,
      additions: files.reduce((count, file) => count + file.added, 0),
      deletions: files.reduce((count, file) => count + file.removed, 0),
    },
    diffs: Object.fromEntries(
      edits.map((file) => [file.path, { pages: [file.hunks] }]),
    ),
  };
}

// The view's callbacks can change the comparison, Viewed marks and folds in the story.
export function useChangesStory(
  fixture: ChangesStoryFixture,
): ChangesViewProps {
  const [state, update] = useState(initialChangesState);
  const actions = useMemo<
    Pick<
      ChangesViewProps,
      'onComparisonChange' | 'onViewedChange' | 'onOpenChange'
    >
  >(
    () => ({
      onComparisonChange: (comparison) =>
        update((current) => compared(current, comparison)),
      onViewedChange: (path, viewed) =>
        update((current) => markedViewed(current, path, viewed)),
      onOpenChange: (path, open) =>
        update((current) => setOpen(current, path, open)),
    }),
    [update],
  );
  const viewed = useMemo(() => Object.keys(state.viewed), [state.viewed]);
  const { otherComparison, ...props } = fixture;
  const drawn =
    state.comparison.kind === 'main' ? props : (otherComparison ?? props);

  return {
    ...drawn,
    ...actions,
    comparison: state.comparison,
    viewed,
    folded: state.folded,
  };
}
