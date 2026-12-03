import type { ReactElement, ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { DisclosureChevron } from '#primitives/status/disclosure-chevron';
import type { TreeRow } from '../../../list-tree';
import { cn } from '../../../utils';
import type { InLanes, TreeLanes } from './list-item-tree-lanes';

type FoldProps = {
  parent: NonNullable<TreeRow['parent']>;
  title: string;
};

const foldButton =
  'items-center justify-center rounded-sm web:select-none web:hover:bg-hover';

type FoldButtonProps = FoldProps & { className: string };

// Named after its row, so a screen reader hears which row it folds, and reporting whether that row is open.
function FoldButton(props: FoldButtonProps): ReactElement {
  return (
    <Pressable
      role="button"
      accessibilityLabel={props.title}
      accessibilityState={{ expanded: props.parent.open }}
      aria-expanded={props.parent.open}
      onPress={() => props.parent.toggle(props.parent.key)}
      className={cn(foldButton, props.className)}
    >
      <DisclosureChevron open={props.parent.open} />
    </Pressable>
  );
}

// The rail starts in the row's own lane, at the same alignment as its children's rails.
function RailColumn({
  lanes,
  children,
}: InLanes<{ children?: ReactNode }>): ReactElement {
  return (
    <View pointerEvents="box-none" className={cn('items-center', lanes.column)}>
      <View pointerEvents="none" className={lanes.own.above} />
      {children}
    </View>
  );
}

const railClass = 'flex-1 self-start';

// A parent's chevron folds and unfolds its children; an open parent's rail starts under it.
function FoldColumn({ lanes, ...fold }: InLanes<FoldProps>): ReactElement {
  return (
    <RailColumn lanes={lanes}>
      <FoldButton {...fold} className={lanes.chevron} />
      <View
        pointerEvents="none"
        className={cn(railClass, lanes.railGap, fold.parent.open && lanes.rail)}
      />
    </RailColumn>
  );
}

type OwnLaneProps = InLanes<{ tree: TreeRow; title: string }>;

function OwnLaneContent({ tree, title, lanes }: OwnLaneProps): ReactNode {
  if (tree.parent)
    return <FoldColumn parent={tree.parent} title={title} lanes={lanes} />;

  return (
    <>
      {tree.depth > 0 && (
        <View pointerEvents="none" className={lanes.ownStub} />
      )}
      {tree.startsRail && (
        <RailColumn lanes={lanes}>
          <View pointerEvents="none" className={cn(railClass, lanes.rail)} />
        </RailColumn>
      )}
    </>
  );
}

// The row's own lane: a parent's chevron and the start of its rail, or the end of the stub from the parent's rail.
export function OwnLane(props: OwnLaneProps): ReactElement {
  return (
    <View
      pointerEvents="box-none"
      className={cn('relative shrink-0', props.lanes.own.box)}
    >
      <OwnLaneContent {...props} />
    </View>
  );
}
