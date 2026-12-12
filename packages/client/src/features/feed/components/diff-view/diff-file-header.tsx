import { contentActionClass } from '@repo/kit/primitives/actions/pressable';
import { Pressable } from '@repo/kit/primitives/actions/pressable';
import { PathText } from '@repo/kit/primitives/content/path-text';
import { Text, TextClassContext } from '@repo/kit/primitives/content/text';
import { Tooltip } from '@repo/kit/primitives/overlays/tooltip';
import { Chevron } from '@repo/kit/primitives/status/chevron';
import { SizeClass } from '@repo/kit/size-class/size-class';
import { cn } from '@repo/kit/utils';
import * as React from 'react';
import { View } from 'react-native';
import type { FileDiff } from '../../view/file-diff';
import { ChangeCounts } from './diff-change-counts';
import { DeletedPill, isDeleted } from './diff-deleted-pill';
import { ViewedMark } from './diff-viewed-mark';

export interface FileHeaderProps {
  // The header needs the file's path and counts, not its hunks, which may not have loaded.
  file: Omit<FileDiff, 'hunks'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viewed?: boolean;
  onViewedChange?: (viewed: boolean) => void;
  // A control for how the file's body draws, after its counts, such as an SVG's choice of image or lines.
  accessory?: React.ReactNode;
}

const toggleClassName = contentActionClass({
  variant: 'link',
  className: 'h-6 min-w-0 flex-1 justify-start gap-2 rounded-none p-0 sm:h-6',
});

// A tooltip around the toggle hands it the press and hover handlers it opens and closes by.
type ToggleProps = React.ComponentProps<typeof Pressable> & {
  open: boolean;
  compact?: boolean;
  children: React.ReactNode;
};

// The chevron's glyph is a narrow mark in a wider box, so it takes only the mark's width beside the path.
function ToggleLabel(
  props: Pick<ToggleProps, 'open' | 'children' | 'compact'>,
): React.JSX.Element {
  return (
    <TextClassContext.Provider value="select-none no-underline">
      <View
        className={cn(
          'h-6 items-center justify-center',
          props.compact ? 'w-7' : 'w-3',
        )}
      >
        <Chevron
          direction="right"
          open={props.open}
          beside={props.compact ? 'md' : undefined}
        />
      </View>
      {props.children}
    </TextClassContext.Provider>
  );
}

function FileHeaderToggle({
  open,
  compact,
  children,
  ...press
}: ToggleProps): React.JSX.Element {
  return (
    <Pressable
      {...press}
      role="button"
      className={cn(toggleClassName, compact && 'h-11 sm:h-11')}
    >
      <ToggleLabel open={open} compact={compact}>
        {children}
      </ToggleLabel>
    </Pressable>
  );
}

const isRenamed = (
  file: FileHeaderProps['file'],
): file is typeof file & { oldPath: string } =>
  file.operation === 'move' && !!file.oldPath && file.oldPath !== file.path;

// What a screen reader says for the toggle: a moved file's old path too, since a sighted reader is shown both.
function toggleName(file: FileHeaderProps['file']): string {
  if (isRenamed(file))
    return `Diff for ${file.path}, renamed from ${file.oldPath}`;

  return isDeleted(file)
    ? `Diff for ${file.path}, deleted`
    : `Diff for ${file.path}`;
}

const toggleOf = (props: FileHeaderProps): Omit<ToggleProps, 'children'> => ({
  open: props.open,
  'aria-label': toggleName(props.file),
  'aria-expanded': props.open,
  onPress: () => props.onOpenChange(!props.open),
});

// A moved file's old path, when the Server reports one that differs from where the file is now.
const movedFrom = (file: FileHeaderProps['file']): string | undefined =>
  file.operation === 'move' && file.oldPath !== file.path
    ? file.oldPath
    : undefined;

// The toggle owns the tooltip; one around the path would nest a button in it.
const noTip = { showTooltip: false } as const;

function OldPathParts(props: {
  path: string;
  scroll?: boolean;
  onPress?: ToggleProps['onPress'];
}): React.JSX.Element {
  return (
    <>
      <PathText
        path={props.path}
        onPress={props.onPress}
        quiet
        scroll={props.scroll}
        fadeSurface="muted"
        {...noTip}
      />
      <Text
        selectable={false}
        aria-hidden
        role={props.scroll ? 'code' : undefined}
      >
        →
      </Text>
    </>
  );
}

// A wide path would otherwise stretch to half the row and push the arrow away from the new path.
function OldPathArrow(props: {
  path: string;
  scroll?: boolean;
  onPress?: ToggleProps['onPress'];
}): React.JSX.Element {
  if (props.scroll) return <OldPathParts {...props} />;

  return (
    <View className="min-w-0 shrink flex-row items-center gap-2">
      <OldPathParts {...props} />
    </View>
  );
}

function PathToggle(
  props: FileHeaderProps & { scroll?: boolean },
): React.JSX.Element {
  const toggle = toggleOf(props);
  const oldPath = movedFrom(props.file);

  return props.scroll ? (
    <FileHeaderToggle {...toggle} compact>
      {oldPath !== undefined && (
        <OldPathArrow path={oldPath} scroll onPress={toggle.onPress} />
      )}
      <PathText
        path={props.file.path}
        scroll
        fadeSurface="muted"
        onPress={toggle.onPress}
      />
    </FileHeaderToggle>
  ) : (
    <WidePathToggle {...props} />
  );
}

const pathLabel = (path: string, oldPath?: string): string =>
  oldPath === undefined ? path : `${oldPath} → ${path}`;

function WidePathToggle(props: FileHeaderProps): React.JSX.Element {
  const [pathCut, setPathCut] = React.useState(false);
  const path = props.file.path;
  const oldPath = movedFrom(props.file);

  return (
    <Tooltip label={pathLabel(path, oldPath)} active={pathCut} frameless>
      <FileHeaderToggle {...toggleOf(props)}>
        {oldPath !== undefined && <OldPathArrow path={oldPath} />}
        <PathText path={path} showTooltip={false} onCutChange={setPathCut} />
      </FileHeaderToggle>
    </Tooltip>
  );
}

type RowProps = FileHeaderProps & { compact?: boolean };

/*
 * One row at every width: the path (scrolling sideways on a phone), a Deleted Pill, the counts, any accessory and the Viewed mark, 16 in from each
 * side. A phone draws the mark as a bare circle; a wider window adds its "Viewed" label and a tooltip.
 */
function FileHeaderRow(props: RowProps): React.JSX.Element {
  return (
    <View
      className={cn(
        'flex-row items-center gap-2 px-4',
        props.compact ? 'min-h-13 py-1' : 'py-2',
        props.compact && props.onViewedChange && 'pr-2',
        'bg-muted',
      )}
    >
      <PathToggle {...props} scroll={props.compact} />
      <DeletedPill file={props.file} />
      <ChangeCounts file={props.file} compact={props.compact} />
      {props.accessory}
      <ViewedMark {...props} compact={props.compact} />
    </View>
  );
}

// The Inspector's file header: the path with its folder muted and its name strong, the counts, the Viewed mark.
export function FileHeader(props: FileHeaderProps): React.JSX.Element {
  const labelled = <FileHeaderRow {...props} />;

  return (
    <SizeClass
      compact={<FileHeaderRow {...props} compact />}
      medium={labelled}
      wide={labelled}
    />
  );
}
