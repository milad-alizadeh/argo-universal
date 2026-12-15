import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import type { TreeRow } from '../../../list-tree';
import { cn } from '../../../utils';
import type { InLanes } from './list-item-tree-lanes';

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

type OwnLaneProps = InLanes<{ tree: TreeRow }>;

function OwnLaneContent({ tree, lanes }: OwnLaneProps): ReactNode {
  return (
    <>
      {tree.depth > 0 && (
        <View pointerEvents="none" className={lanes.ownStub} />
      )}
      {tree.startsRail && (
        <RailColumn lanes={lanes}>
          <View
            pointerEvents="none"
            className={cn(railClass, lanes.rail, lanes.ownRunsOn)}
          />
        </RailColumn>
      )}
    </>
  );
}

// The row's own lane: the start of a parent's rail, or the end of the stub from the parent's rail.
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
