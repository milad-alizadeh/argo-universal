import {
  DiffLinesHeld,
  useDiffContentHeight,
  useDiffLineHeight,
} from '@repo/kit/primitives/content/code';
import { List, type ListProps } from '@repo/kit/primitives/lists/list';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import type * as React from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { oldSideLabel } from '../../view/changes-images';
import {
  type ChangesItem,
  type ChangesItems,
  changesItemsKeeper,
  diffsLoading,
  endKey,
  headerKey,
  isDiffItem,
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
  loadingHeight,
  pageBoundaryHeight,
  type RowContext,
  type ShownLines,
} from './changes-file-rows';
import { type FileRow, FoldingRow, useFileFold } from './file-fold';
import { type FoldScroll, useFoldScroll } from './use-fold-scroll';
import { type OpenFiles, useOpenFiles } from './use-open-files';

const changedFilesLabel = 'Changed files';

const loadingMoreLabel = 'Loading more changes';

type FileListProps = ChangesViewProps & {
  files: readonly ChangedFile[];
  // Scrolls with the files, above the first.
  header?: React.ReactNode;
};

const itemKey = (item: FileRow): string => item.key;

function useLineHeight(): (item: FileRow) => number | undefined {
  const height = useDiffContentHeight();
  const lineHeight = useDiffLineHeight();

  return useCallback(
    (item: FileRow) => {
      if (item.kind === 'pendingBody')
        return loadingHeight(item.file, lineHeight);

      return item.kind === 'lines' ? height(fileHunks(item.pages)) : undefined;
    },
    [height, lineHeight],
  );
}

// Headers and separators are the list's parts, not rows: they take no row highlight.
const itemType = (item: FileRow): string =>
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
 * pushes it off. On the web rows are drawn only near the reader (`useAlwaysRender`). Each open file arrives with its
 * first diff page. Later pages load as the end comes into view, with one spinner at the list's end.
 */
export function FileList(props: FileListProps): React.JSX.Element {
  const open = useOpenFiles(props);
  const reads = useDiffReads(props, open.folded);
  const { folding, ...rows } = useRows({ ...props, ...reads }, open);
  const diffHeight = useLineHeight();

  // A long scrolled file must never stand in for the height of the unmeasured diffs above it.
  const getFixedItemSize = (item: FileRow): number | undefined => {
    if (item.motion) return undefined;

    if (item.kind === 'end' || item.kind === 'gap') return 0;

    if (item.kind === 'separator' || item.kind === 'more')
      return pageBoundaryHeight;

    return diffHeight(item);
  };

  return (
    <DiffLinesHeld value={folding}>
      <List<FileRow>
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
    </DiffLinesHeld>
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
  folding: boolean;
  items: FileRow[];
  stickyHeaderIndices: number[];
  alwaysRender: { keys: string[] };
  extraData: RowContext;
  renderItem: (item: FileRow) => React.JSX.Element;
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

// Folding changes only the clipping box. Keep the original diff mounted and drawn.
const Row = memo(ChangesRow);

function useRenderItem(context: RowContext): Rows['renderItem'] {
  const diffHeight = useLineHeight();

  return useCallback(
    (item) => {
      const row = <Row item={item.content ?? item} context={context} />;

      return isDiffItem(item) && item.kind !== 'more' ? (
        <FoldingRow
          key={item.key}
          motion={item.motion}
          fixedHeight={diffHeight(item)}
        >
          {row}
        </FoldingRow>
      ) : (
        row
      );
    },
    [context, diffHeight],
  );
}

// The last few files folded or opened while the list is shown.
const keptRefolds = 8;

/*
 * A fold or open turns a header between sticking and not, and Legend List moves a row that turns into another cell,
 * drawing it anew: the pressed header or Viewed mark would lose its focus. The last few files that turned stay drawn
 * in their cells, so the cost stays bounded however many files the Checkout has.
 */
interface Refolds {
  folded: ReadonlySet<string>;
  paths: readonly string[];
}

function useRefoldedRows(folded: ReadonlySet<string>): readonly string[] {
  const [seen, setSeen] = useState<Refolds>({ folded, paths: [] });

  if (seen.folded === folded) return seen.paths;

  const turned = [
    ...[...folded].filter((path) => !seen.folded.has(path)),
    ...[...seen.folded].filter((path) => !folded.has(path)),
  ];

  const paths = [
    ...turned,
    ...seen.paths.filter((path) => !turned.includes(path)),
  ].slice(0, keptRefolds);

  setSeen({ folded, paths });

  return paths;
}

/*
 * iOS and Android keep every header and end drawn, so a header scrolled back to in one jump can stick (#1895); their
 * list has not been checked without it. On the web each drawn row is laid out on every scroll, so it keeps only those
 * near the reader, and the list keeps the stuck header drawn itself.
 */
const pinsEveryHeader = Platform.OS !== 'web';

const headerAndEndKeys = (items: readonly FileRow[]): string[] =>
  items.flatMap((item) =>
    item.kind === 'pendingHeader' ||
    item.kind === 'header' ||
    item.kind === 'end'
      ? [item.key]
      : [],
  );

function useAlwaysRender(
  moving: readonly FileRow[],
  folded: ReadonlySet<string>,
): Rows['alwaysRender'] {
  const refolded = useRefoldedRows(folded);

  return useMemo(
    () => ({
      keys: [
        ...(pinsEveryHeader
          ? headerAndEndKeys(moving)
          : refolded.flatMap((path) => [headerKey(path), endKey(path)])),
        // A zero-height opening body must stay mounted to advance its animation.
        ...moving.flatMap((item) => (item.motion ? [item.key] : [])),
      ],
    }),
    [refolded, moving],
  );
}

function useRows(
  props: FileListProps & ChangesDiffReads,
  open: OpenFiles,
): Rows {
  const shown = useShownLines();

  const lists = useListItems(props, open.folded, shown.lines);

  const moving = useFileFold(lists.items, open.setOpen);
  const { ref, setOpen } = useFoldScroll(moving.setOpen);

  const context = useRowContext({
    ...props,
    ...shown,
    setOpen,
    oldLabel: oldSideLabel(props.comparison, props.mainBranch),
  });

  return {
    ref,
    folding: moving.items !== lists.items,
    items: moving.items,
    stickyHeaderIndices: lists.sticky,
    alwaysRender: useAlwaysRender(moving.items, open.folded),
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
  const [keep] = useState(changesItemsKeeper);
  const viewed = useMemo(() => new Set(props.viewed), [props.viewed]);

  return useMemo(
    () =>
      keep(props.files, {
        folded,
        viewed,
        diffs: props.diffs,
        lines,
      }),
    [keep, props.files, folded, viewed, props.diffs, lines],
  );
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
