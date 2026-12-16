import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { useListLook } from '../../../list-look-context';
import { useTreeRow, type TreeRow } from '../../../list-tree';
import { cn } from '../../../utils';
import { OwnLane } from './list-item-own-lane';
import { hasLeading } from './list-item-parts';
import type { ListItemProps } from './list-item-props';
import {
  treeLanes,
  type InLanes,
  type TreeLayout,
} from './list-item-tree-lanes';

// A rail starts at its lane's edge.
const railStart = 'absolute left-0';

// A rail that runs on past this row to the next.
function RunningRail({ lanes }: InLanes<object>): ReactElement {
  return <View className={cn(railStart, lanes.rail, lanes.runsOn)} />;
}

// An ancestor's rail that runs on past this row to a later sibling of the row's own branch.
function ThroughLane({
  runs,
  lanes,
}: InLanes<{ runs: boolean }>): ReactElement {
  return (
    <View pointerEvents="none" className={lanes.lane}>
      {runs ? <RunningRail lanes={lanes} /> : null}
    </View>
  );
}

// The rails of the row's ancestors, outermost first.
function ThroughLanes(
  props: InLanes<{ through: readonly boolean[] }>,
): ReactNode {
  const [runs, ...inner] = props.through;

  if (runs === undefined) return null;

  return (
    <>
      <ThroughLane runs={runs} lanes={props.lanes} />
      <ThroughLanes through={inner} lanes={props.lanes} />
    </>
  );
}

/*
 * The parent's rail beside this row, turning in an elbow across towards the row. Beside its last child the rail ends
 * there; beside any other it runs on past the elbow to the next.
 */
function ParentLane({ last, lanes }: InLanes<{ last: boolean }>): ReactElement {
  return (
    <View pointerEvents="none" className={lanes.lane}>
      {last ? null : <RunningRail lanes={lanes} />}
      <View className={cn(lanes.elbow, !last && lanes.onwardElbow)} />
    </View>
  );
}

interface TreeLaneProps {
  // The row, for its leading mark, which a regular row's rail starts under.
  row: Pick<ListItemProps, 'leading' | 'badge'>;
  layout: TreeLayout;
}

/*
 * The row's tree lane, drawn only on a wide desktop or web window: its ancestors' rails, its parent's, then its own
 * lane, which starts a parent's rail. It runs the row's full height, past a regular row's own padding.
 */
export function TreeLane(props: TreeLaneProps): ReactNode {
  const tree = useTreeRow();
  const { treeDrawn: drawn, railsCrossGaps } = useListLook();

  if (!tree || !drawn) return null;

  return <RowOfLanes tree={tree} crossesGaps={railsCrossGaps} {...props} />;
}

const rowOfLanes = 'flex-row self-stretch';

interface RowOfLanesProps extends TreeLaneProps {
  tree: TreeRow;
  crossesGaps: boolean;
}

function RowOfLanes(props: RowOfLanesProps): ReactElement {
  const { tree, row, crossesGaps } = props;
  const leading = hasLeading(row);
  const lanes = treeLanes(props.layout, { leading, crossesGaps });

  return (
    <View pointerEvents="box-none" className={cn(rowOfLanes, lanes.own.lanes)}>
      <ThroughLanes through={tree.through} lanes={lanes} />
      {tree.depth > 0 ? <ParentLane last={tree.last} lanes={lanes} /> : null}
      <OwnLane tree={tree} lanes={lanes} />
    </View>
  );
}
