import { useViewability } from '@legendapp/list/react-native';
import {
  DiffScroll,
  useDiffLineHeight,
} from '@repo/kit/primitives/content/code';
import { PathText } from '@repo/kit/primitives/content/path-text';
import { Text } from '@repo/kit/primitives/content/text';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import type * as React from 'react';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { DiffFileHeader, isDeletedFile } from '#features/feed';
import { diffLinesPerPage } from '../../source/changes-source';
import { isSvgPath } from '../../view/changes-images';
import type { ChangesItem } from '../../view/changes-items';
import type {
  ChangedFile,
  ChangesDiffReads,
  ChangesViewProps,
  FileDiffPages,
} from '../../view/changes-view-props';
import { fileHunks } from '../../view/file-hunks';
import { ImageRow } from './changes-image-row';
import { SvgViewSwitch } from './svg-view-switch';
import type { OpenFiles } from './use-open-files';

// Which SVGs show their lines rather than their drawing; the list keeps this for itself.
export interface ShownLines {
  lines: ReadonlySet<string>;
  setLines: (path: string, lines: boolean) => void;
}

// What every row reads beside its own item: actions and a label, the same from one press to the next.
export type RowContext = Pick<ChangesViewProps, 'onViewedChange'> &
  Pick<ChangesDiffReads, 'onLoadDiff'> &
  Pick<OpenFiles, 'setOpen'> &
  Pick<ShownLines, 'setLines'> & {
    // The name over a changed image's old side.
    oldLabel: string;
  };

// Prefetched rows can mount above the reader when a fold scrolls back to its header.
export const diffPageViewability = {
  id: 'diff-page',
  itemVisiblePercentThreshold: 100,
};

type ItemOf<Kind extends ChangesItem['kind']> = Extract<
  ChangesItem,
  { kind: Kind }
>;

interface RowProps<Kind extends ChangesItem['kind']> {
  item: ItemOf<Kind>;
  context: RowContext;
}

const assertNever = (value: never): never => {
  throw new Error(`Unhandled Changes row: ${JSON.stringify(value)}`);
};

/*
 * A header's open, Viewed and lines marks are on its item, so a press changes one item and the context stays the same:
 * the list draws again only the rows whose items changed.
 */
export function ChangesRow({
  item,
  context,
}: RowProps<ChangesItem['kind']>): React.JSX.Element {
  switch (item.kind) {
    case 'pendingHeader':
      return <PendingHeader path={item.file.path} />;
    case 'pendingBody':
      return <LoadingDiff file={item.file} />;
    case 'separator':
      return <SeparatorRow />;
    case 'end':
    case 'gap':
      return <View />;
    case 'header':
      return (
        <HeaderRow
          item={item}
          setOpen={context.setOpen}
          setLines={context.setLines}
          onViewedChange={context.onViewedChange}
        />
      );
    case 'image':
      return (
        <ImageRow
          file={item.file}
          oldLabel={context.oldLabel}
          fallback={<ImageFallback item={item} />}
        />
      );
    case 'lines':
      return <LinesRow item={item} />;
    case 'more':
      return (
        <MoreRow
          path={item.file.path}
          nextPages={item.nextPages}
          onLoadDiff={context.onLoadDiff}
        />
      );
    case 'status':
      return <StatusRow item={item} />;
    default:
      return assertNever(item);
  }
}

function PendingHeader({ path }: { path: string }): React.JSX.Element {
  return (
    <View className="h-13 flex-row items-center bg-muted pl-11 pr-4 medium:h-11 medium:pl-9">
      <PathText path={path} />
    </View>
  );
}

// Counts omit context and hunk gaps. Reserve only the changed lines that can fit on the first page.
export function loadingHeight(file: ChangedFile, lineHeight: number): number {
  const lines = Math.max(
    1,
    Math.min(diffLinesPerPage, file.added + file.removed),
  );

  return lines * lineHeight;
}

function LoadingDiff({ file }: { file: ChangedFile }): React.JSX.Element {
  const height = loadingHeight(file, useDiffLineHeight());

  return (
    <View className="bg-card px-4 medium:bg-content" style={{ height }}>
      {statusText('Loading diff…', 'muted')}
    </View>
  );
}

export const pageBoundaryHeight = 1;

function SeparatorRow(): React.JSX.Element {
  return <View className="bg-border" style={{ height: pageBoundaryHeight }} />;
}

interface HeaderActions {
  setOpen: RowContext['setOpen'];
  setLines: RowContext['setLines'];
  onViewedChange: RowContext['onViewedChange'];
}

// Marking a file Viewed folds it; clearing the mark opens it again, as on GitHub.
function HeaderRow({
  item,
  setOpen,
  setLines,
  onViewedChange,
}: HeaderActions & { item: ItemOf<'header'> }): React.JSX.Element {
  const { file, open, viewed, lines } = item;
  const { path } = file;

  return (
    <DiffFileHeader
      file={file}
      open={open}
      onOpenChange={(next) => setOpen(path, next)}
      viewed={viewed}
      onViewedChange={(next) => {
        setOpen(path, !next);
        onViewedChange(path, next);
      }}
      accessory={
        item.loading ? (
          <Spinner accessibilityLabel={`Loading diff for ${path}`} />
        ) : (
          isSvgPath(path) && (
            <SvgViewSwitch
              lines={lines}
              onLinesChange={(next) => setLines(path, next)}
            />
          )
        )
      }
    />
  );
}

// Every loaded page of a file's diff in one sideways scroll, so the whole file moves as one.
function LinesRow({
  item,
}: Pick<RowProps<'lines'>, 'item'>): React.JSX.Element {
  return (
    <View className="bg-card medium:bg-content">
      <DiffScroll
        hunks={fileHunks(item.pages)}
        inline={false}
        path={item.file.path}
      />
    </View>
  );
}

interface MoreRowProps {
  path: string;
  nextPages: number;
  onLoadDiff: RowContext['onLoadDiff'];
}

// Holds a place at the end of the pages so far, so the next is asked for only once its boundary enters the viewport.
function MoreRow({
  path,
  nextPages,
  onLoadDiff,
}: MoreRowProps): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  useViewability(
    ({ isViewable }) => setVisible(isViewable),
    diffPageViewability.id,
  );
  useEffect(() => {
    if (visible) onLoadDiff(path, nextPages);
  }, [visible, path, onLoadDiff, nextPages]);

  return (
    <View
      className="bg-card medium:bg-content"
      style={{ height: pageBoundaryHeight }}
    />
  );
}

function statusText(text: string, tone: 'danger' | 'muted'): React.JSX.Element {
  return (
    <Text role="secondary" tone={tone}>
      {text}
    </Text>
  );
}

const noLinesText = (file: ChangedFile): string =>
  file.binary ? "Binary file, can't be previewed" : 'No lines to show';

// Git counts every line of a deleted text file as removed, so one with none removed was empty.
function deletedFileText(file: ChangedFile): string {
  if (file.binary) return 'Binary file deleted';

  return file.removed === 0 ? 'Empty file deleted' : noLinesText(file);
}

const emptyDiffText = (file: ChangedFile): string =>
  isDeletedFile(file) ? deletedFileText(file) : noLinesText(file);

// Drawn under an opened file whose load failed or that has no lines to show.
function StatusRow({
  item,
}: Pick<RowProps<'status'>, 'item'>): React.JSX.Element {
  return (
    <View
      testID="changes-status-row"
      className="items-center bg-card px-4 py-3 medium:bg-content"
    >
      <StatusContent file={item.file} diff={item.diff} />
    </View>
  );
}

function StatusContent(props: {
  file: ChangedFile;
  diff: FileDiffPages;
}): React.JSX.Element {
  if (props.diff.loadError !== undefined)
    return statusText(props.diff.loadError, 'danger');

  return statusText(emptyDiffText(props.file), 'muted');
}

/*
 * A changed image the Device cannot draw: an SVG falls back to its lines, any other image to today's status row.
 */
function ImageFallback({
  item,
}: Pick<RowProps<'image'>, 'item'>): React.JSX.Element {
  if (isSvgPath(item.file.path) && item.diff.pages.length > 0)
    return (
      <LinesRow item={{ ...item, kind: 'lines', pages: item.diff.pages }} />
    );

  return <StatusRow item={{ ...item, kind: 'status' }} />;
}
