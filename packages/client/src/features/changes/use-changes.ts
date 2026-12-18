import type { SessionBranchesOutput } from '@repo/contracts';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  ChangesQuery,
  ChangesScope,
  FilesPages,
  Loaded,
} from './source/changes-source';
import {
  useServerBranches,
  useServerFileImages,
  useServerFiles,
  useServerRefresh,
} from './source/use-server-changes-query';
import { useServerDiffs } from './source/use-server-diffs';
import {
  type ChangesState,
  compared,
  comparisonKey,
  initialChangesState,
  markedViewed,
  refreshed,
  restored,
  setOpen,
} from './state/changes-state';
import { branchesOf, changesQuery, filesFromPages } from './state/files-pages';
import type { KeptViewedStore } from './state/kept-viewed';
import type { ChangesComparison } from './view/changes-comparison';
import type { ChangesImages } from './view/changes-images';
import type {
  ChangedFile,
  ChangesBranches,
  ChangesViewProps,
} from './view/changes-view-props';

type Actions = Pick<
  ChangesViewProps,
  'onComparisonChange' | 'onViewedChange' | 'onOpenChange'
>;

type Update = Dispatch<SetStateAction<ChangesState>>;

const actionsOn = (update: Update): Actions => ({
  onComparisonChange: (comparison) =>
    update((state) => compared(state, comparison)),
  onViewedChange: (path, viewed) =>
    update((state) => markedViewed(state, path, viewed)),
  onOpenChange: (path, open) => update((state) => setOpen(state, path, open)),
});

// What a Session's Changes keep; the Session page holds it beyond the page, a story lets it go with the list.
export type HeldChanges = [ChangesState, Update];

// The comparison and file actions share the state update.
function useChangesState(
  held: HeldChanges | undefined,
): [ChangesState, Update, Actions] {
  const own = useState(initialChangesState);
  const [state, update] = held ?? own;
  const actions = useMemo(() => actionsOn(update), [update]);

  return [state, update, actions];
}

type FilesProps = Pick<
  ChangesViewProps,
  | 'files'
  | 'summary'
  | 'mainBranch'
  | 'loadError'
  | 'moreFiles'
  | 'onLoadMoreFiles'
>;

// The files keep one identity until a page changes, however often the source's hook returns.
function useFilesOf(files: FilesPages): FilesProps {
  const { pages, error, more, loadMore } = files;
  const fromPages = useMemo(() => filesFromPages(pages), [pages]);

  return useMemo(
    () => ({
      ...fromPages,
      loadError: error,
      moreFiles: more,
      onLoadMoreFiles: loadMore,
    }),
    [fromPages, error, more, loadMore],
  );
}

type LoadedProps = FilesProps &
  Pick<ChangesViewProps, 'branches' | 'useDiffs' | 'images'>;

// The rows read a changed image through the source, against the comparison in force.
function useImages(query: ChangesQuery): ChangesImages {
  const { sessionId, open, comparison } = query;

  return useMemo(
    () => ({
      useFileImages: (path: string) =>
        useServerFileImages({ sessionId, open, comparison }, path),
    }),
    [sessionId, open, comparison],
  );
}

// What is read against, the same until the scope, the comparison or the branches change.
function useQueryOf(
  { sessionId, open, revision }: ChangesScope,
  comparison: ChangesComparison,
  branches: SessionBranchesOutput | undefined,
): ChangesQuery {
  return useMemo(
    () => changesQuery({ sessionId, open, revision }, comparison, branches),
    [sessionId, open, revision, comparison, branches],
  );
}

// The branches the picker names, the same until they load or fail again.
function useBranchList({
  data,
  pending,
  error,
}: Loaded<SessionBranchesOutput>): ChangesBranches {
  return useMemo(
    () => branchesOf({ data, pending, error }),
    [data, pending, error],
  );
}

// The file list reads diffs for its own open paths when it is mounted.
function useDiffReader(
  query: ChangesQuery,
): Pick<ChangesViewProps, 'useDiffs'> {
  return useMemo(
    () => ({ useDiffs: (paths) => useServerDiffs(query, paths) }),
    [query],
  );
}

function useLoaded(scope: ChangesScope, state: ChangesState): LoadedProps {
  const branches = useServerBranches(scope);
  const query = useQueryOf(scope, state.comparison, branches.data);
  const files = useFilesOf(useServerFiles(query));

  useServerRefresh(scope);

  const images = useImages(query);
  const branchList = useBranchList(branches);
  const { useDiffs } = useDiffReader(query);

  return useMemo(
    () => ({ ...files, branches: branchList, images, useDiffs }),
    [files, branchList, images, useDiffs],
  );
}

// The list is the same array until a mark changes, so rows that read it draw only when it does.
function useShown(
  state: ChangesState,
): Pick<ChangesViewProps, 'comparison' | 'viewed' | 'folded'> {
  const viewed = useMemo(() => Object.keys(state.viewed), [state.viewed]);
  const { comparison, folded } = state;

  return useMemo(
    () => ({ comparison, viewed, folded }),
    [comparison, viewed, folded],
  );
}

// Marks learn the file as it is when made; one the Checkout has changed since is no longer Viewed, and opens again.
function useRefreshedMarks(
  files: readonly ChangedFile[] | undefined,
  { viewed }: ChangesState,
  update: Update,
): void {
  useEffect(() => {
    if (files) update((last) => refreshed(last, files));
  }, [files, viewed, update]);
}

/*
 * The Viewed marks a Session's comparison kept on this Device are read when its Changes mount, and each change to
 * them is kept again once that read has landed, so a mark made before the read is never written over the stored ones.
 */
function useKeptViewedMarks({
  sessionId,
  state,
  update,
  kept,
}: {
  sessionId: string;
  state: ChangesState;
  update: Update;
  kept: KeptViewedStore | undefined;
}): void {
  const { comparison, viewed } = state;
  const [restoredFor, setRestoredFor] = useState<string>();
  const key = comparisonKey(comparison);

  useEffect(() => {
    if (!kept) return;

    let live = true;

    void kept.load(sessionId, comparison).then((stored) => {
      if (!live) return;

      update((last) => restored(last, comparison, stored));
      setRestoredFor(key);
    });

    return (): void => {
      live = false;
      // Once the comparison moves on, its marks are read again before anything is kept for it.
      setRestoredFor(undefined);
    };
  }, [kept, sessionId, comparison, key, update]);

  useEffect(() => {
    if (kept && restoredFor === key) kept.keep(sessionId, comparison, viewed);
  }, [kept, sessionId, comparison, key, restoredFor, viewed]);
}

/*
 * A Session's Changes for the comparison picked (kept with the Session when `held`): the changed files a page at a time, each opened file's diff a page
 * of lines at a time, and the paths marked Viewed. Picking another comparison starts all of it over. Nothing loads
 * for a scope that is not open, and a new revision reloads them. A Session page is open while it is drawn, because
 * its Workbench card summarises the same reading its Inspector tab shows. With `kept`, the Viewed marks also outlive
 * the App's run on this Device.
 */
export function useChanges(
  scope: ChangesScope,
  held?: HeldChanges,
  kept?: KeptViewedStore,
): ChangesViewProps {
  const [state, update, actions] = useChangesState(held);
  const loaded = useLoaded(scope, state);

  useKeptViewedMarks({ sessionId: scope.sessionId, state, update, kept });
  useRefreshedMarks(loaded.files, state, update);

  const shown = useShown(state);

  return useMemo(
    () => ({ ...actions, ...loaded, ...shown }),
    [actions, loaded, shown],
  );
}
