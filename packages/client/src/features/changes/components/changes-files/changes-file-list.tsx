import { useDiffContentHeight } from '@repo/kit/primitives/content/code';
import { List, type ListProps } from '@repo/kit/primitives/lists/list';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import type * as React from 'react';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { oldSideLabel } from '../../view/changes-images';
import {
  type ChangesItem,
  type ChangesItems,
  changesItems,
  diffsLoading,
  isDiffItem,
  itemKeeper,
  noLines,
} from '../../view/changes-items';
import type {
  ChangedFile,
  ChangesDiffReads,
  ChangesViewProps,
} from '../../view/changes-view-props';
import { fileHunks } from '../../view/file-hunks';
import {
  ChangesRow,
  diffPageViewability,
  pageBoundaryHeight,
  type RowContext,
  type ShownLines,
} from './changes-file-rows';
import { type FoldScroll, useFoldScroll } from './use-fold-scroll';
import { type OpenFiles, useOpenFiles } from './use-open-files';

const changedFilesLabel = 'Changed files';

const loadingMoreLabel = 'Loading more changes';

type FileListProps = ChangesViewProps & {
  files: readonly ChangedFile[];
  // Scrolls with the files, above the first.
  header?: React.ReactNode;
};

const itemKey = (item: ChangesItem): string => item.key;

// Headers and separators are the list's parts, not rows: they take no row highlight.
const itemType = (item: ChangesItem): string =>
  isDiffItem(item) ? item.kind : 'section';

/*
 * The top edge holds the stuck file header, which a fade would wash out. Plain: each row holds its own 16 inset, the
 * same at every width, so the list adds none.
 */
const identity = {
  appearance: 'plain',
  testID: 'changes-files',
  accessibilityRole: 'list',
  accessibilityLabel: changedFilesLabel,
  keyExtractor: itemKey,
  getItemType: itemType,
  viewabilityConfig: diffPageViewability,
  edges: { top: 'never' },
} satisfies Partial<ListProps<ChangesItem>>;

/*
 * One flat list: each open file's header sticks to the top while its diff scrolls under it, until its file's end row
 * pushes it off. Headers and end rows stay drawn (`changesItems`). Each open file arrives with its first diff page.
 * Later pages load as the end comes into view, with one spinner at the list's end.
 */
export function FileList(props: FileListProps): React.JSX.Element {
  const open = useOpenFiles(props);
  const reads = useDiffReads(props, open.folded);
  const rows = useRows({ ...props, ...reads }, open);
  const diffHeight = useDiffContentHeight();

  // A long scrolled file must never stand in for the height of the unmeasured diffs above it.
  const getFixedItemSize = (item: ChangesItem): number | undefined => {
    if (item.kind === 'end' || item.kind === 'gap') return 0;

    if (item.kind === 'separator' || item.kind === 'more')
      return pageBoundaryHeight;

    return item.kind === 'lines'
      ? diffHeight(fileHunks(item.pages))
      : undefined;
  };

  return (
    <List<ChangesItem>
      {...rows}
      {...identity}
      {...listEnd({ ...props, ...reads }, open.folded)}
      header={props.header}
      getFixedItemSize={getFixedItemSize}
      /*
       * Legend List draws every row again and forgets every fixed size when this changes, so it holds only what all
       * rows read: their context and the line spacing. A landing page changes its own file's lines item, whose size
       * the list reads again as that row lays out; pages load only for a file whose lines are drawn.
       */
      extraData={useMemo(
        () => ({ context: rows.extraData, diffHeight }),
        [rows.extraData, diffHeight],
      )}
    />
  );
}

const emptyDiffs: ChangesDiffReads['diffs'] = {};

const ignore = (): void => {};

function useDiffReads(
  { files, useDiffs, diffs = emptyDiffs, onLoadDiff = ignore }: FileListProps,
  folded: ReadonlySet<string>,
): ChangesDiffReads {
  const paths = useMemo(
    () => files.filter(({ path }) => !folded.has(path)).map(({ path }) => path),
    [files, folded],
  );

  const useReads =
    useDiffs ?? ((): ChangesDiffReads => ({ diffs, onLoadDiff }));

  return useReads(paths);
}

interface Rows {
  ref: FoldScroll['ref'];
  items: ChangesItem[];
  stickyHeaderIndices: number[];
  alwaysRender: { keys: string[] };
  extraData: RowContext;
  renderItem: (item: ChangesItem) => React.JSX.Element;
}

// Only what every row reads beside its item: the same until an action or the comparison's label changes.
const useRowContext = ({
  onViewedChange,
  onLoadDiff,
  setOpen,
  setLines,
  oldLabel,
}: RowContext): RowContext =>
  useMemo(
    () => ({ onViewedChange, onLoadDiff, setOpen, setLines, oldLabel }),
    [onViewedChange, onLoadDiff, setOpen, setLines, oldLabel],
  );

// SVGs start drawn; the choice of lines lasts while the list does.
function useShownLines(): ShownLines {
  const [lines, update] = useState(noLines);

  const setLines = useCallback<ShownLines['setLines']>((path, shown) => {
    update((last) => {
      const next = new Set(last);

      if (shown) next.add(path);
      else next.delete(path);

      return next;
    });
  }, []);

  return { lines, setLines };
}

const useRenderItem = (context: RowContext): Rows['renderItem'] =>
  useCallback(
    (item) => <ChangesRow item={item} context={context} />,
    [context],
  );

function useRows(
  props: FileListProps & ChangesDiffReads,
  open: OpenFiles,
): Rows {
  const shown = useShownLines();
  const { ref, setOpen } = useFoldScroll(open.setOpen);

  const lists = useListItems(props, open.folded, shown.lines);

  const context = useRowContext({
    ...props,
    ...shown,
    setOpen,
    oldLabel: oldSideLabel(props.comparison, props.mainBranch),
  });

  return {
    ref,
    items: lists.items,
    stickyHeaderIndices: lists.sticky,
    alwaysRender: { keys: lists.drawn },
    extraData: context,
    renderItem: useRenderItem(context),
  };
}

function useListItems(
  props: Pick<FileListProps, 'files' | 'viewed'> &
    Pick<ChangesDiffReads, 'diffs'>,
  folded: ReadonlySet<string>,
  lines: ReadonlySet<string>,
): ChangesItems {
  const [keep] = useState(itemKeeper);
  const viewed = useMemo(() => new Set(props.viewed), [props.viewed]);

  return useMemo(() => {
    const lists = changesItems(props.files, {
      folded,
      viewed,
      diffs: props.diffs,
      lines,
    });

    return { ...lists, items: keep(lists.items) };
  }, [keep, props.files, folded, viewed, props.diffs, lines]);
}

type EndProps = Pick<FileListProps, 'moreFiles' | 'onLoadMoreFiles'> &
  Pick<ChangesDiffReads, 'diffs'>;

const isLoadingMore = (
  props: EndProps,
  folded: ReadonlySet<string>,
): boolean | undefined => props.moreFiles || diffsLoading(props.diffs, folded);

function listEnd(
  props: EndProps,
  folded: ReadonlySet<string>,
): Pick<ListProps<ChangesItem>, 'onEndReached' | 'endContent'> {
  return {
    onEndReached: props.moreFiles ? props.onLoadMoreFiles : undefined,
    endContent: isLoadingMore(props, folded) ? <LoadingMore /> : undefined,
  };
}

function LoadingMore(): React.JSX.Element {
  return (
    <View className="items-center py-4">
      <Spinner accessibilityLabel={loadingMoreLabel} />
    </View>
  );
}
