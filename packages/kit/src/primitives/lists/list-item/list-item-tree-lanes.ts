import { rowGap } from '../../../list-row-gap';
import type { PressLayout } from './list-item-layouts';

// The row layouts a tree is drawn in: a compact line, a regular row, and a regular sidebar row.
export type TreeLayout = Extract<PressLayout, 'compact' | 'row' | 'sidebar'>;

// The row's own lane, which holds the start of a parent's rail.
interface OwnLane {
  // What the row of lanes takes from its row for it: the row's padding to run past, and the gap to give back.
  lanes: string;
  // The room the lane takes in the row of lanes.
  box: string;
  // The room above the rail's start.
  above: string;
}

interface LaneSet {
  // One ancestor's lane.
  lane: string;
  // A rail's box: its right border is the line.
  rail: string;
  /*
   * A child's turn from its parent's rail across towards the row: one box whose left and bottom borders are the rail
   * and the stub, on the rail's line, so a rounded corner joins them. Beside a child that is not the last, the rail
   * runs on behind it.
   */
  elbow: string;
  /*
   * What the elbow takes beside a child that is not the last: only its turn, clear of the rail running on there, as the
   * border colour is translucent in dark mode and a line drawn twice would show brighter.
   */
  onwardElbow: string;
  // That stub carried on across the child's own lane.
  ownStub: string;
  // The rail's column in the own lane, sized and positioned for the row.
  column: string;
  // The own lane of a row with a leading mark, and of one without.
  underMark: OwnLane;
  withoutMark: OwnLane;
}

// Paper "Issue row": a parent's rail starts in a 16 lane of its own, centred on the line, with or without a leading mark.
const compactOwn: OwnLane = { lanes: '', box: 'w-4', above: 'flex-1' };

/*
 * Every size here follows the row's press layout (list-item-layouts.ts) and its leading slot (list-item-parts.tsx):
 * change one of those and change its set here.
 *
 * Paper "Issue row", a compact line: each level is a 16 lane. A rail is a 1px line 7 in from its lane's start, in the
 * border colour; a child's lane under its parent turns from its rail in an elbow across to its own lane, and a last
 * child's rail ends there. The rail's box is 8 wide, so its right border lands on that line; an elbow's box
 * starts on that line, 7 in, and its left border is the rail. A parent's rail starts at the middle of its own line.
 *
 * A regular row reserves no lane of its own, so a tree never pushes its rows in. A parent's rail starts under its
 * leading mark and runs down from there, on the mark's centre. A child's lane is as wide as that mark and the
 * gap after it, so the child's mark starts where its parent's title does, and the elbow meets the child's mark at its
 * middle. The lanes give the row's gap back, since the mark follows them at once. A row with no leading mark keeps a
 * lane the mark's width for its rail, starting on its title's line.
 */
const laneSets = {
  compact: {
    lane: 'relative w-4 shrink-0',
    rail: 'w-2 border-r border-border',
    elbow:
      'absolute top-0 bottom-1/2 right-0 left-1.75 -mb-px border-b border-l border-border',
    onwardElbow: 'left-2 border-l-0',
    ownStub: 'absolute inset-x-0 top-1/2 h-px bg-border',
    column: 'absolute inset-y-0 left-0 w-4',
    underMark: compactOwn,
    withoutMark: compactOwn,
  },
  row: {
    lane: 'relative w-10 shrink-0',
    rail: 'w-3 border-r border-border',
    elbow:
      'absolute top-0 right-1.5 left-2.75 h-7 border-b border-l border-border wide-type:h-6.5',
    onwardElbow: 'left-3 border-l-0',
    ownStub: 'hidden',
    column: 'grow w-6',
    underMark: {
      lanes: '-my-4 -mr-4',
      box: 'w-0',
      above: 'h-10 wide-type:h-9',
    },
    withoutMark: { lanes: '-my-4', box: 'w-6', above: 'h-5 wide-type:h-4.5' },
  },
  sidebar: {
    lane: 'relative w-6.5 shrink-0',
    rail: 'w-2 border-r border-border',
    /*
     * The elbow turns on a curve, as the row's tile is rounded (rounded-xl, 14). The turn reaches 14 across and 20
     * down, so a radius of 14 would leave no straight stub into the row's mark; 8 (rounded-md) still reads as a curve
     * on a 1px line and leaves 6 of stub. Beside a child that is not the last, the elbow keeps only its curve, 8 tall.
     */
    elbow:
      'absolute top-0 right-1 left-1.75 h-5 rounded-bl-md border-b border-l border-border',
    onwardElbow: 'top-3 h-2',
    ownStub: 'hidden',
    column: 'grow w-4',
    underMark: { lanes: '-my-2.5 -mr-2.5', box: 'w-0', above: 'h-7.5' },
    withoutMark: { lanes: '-my-2.5', box: 'w-4', above: 'h-3' },
  },
} satisfies Record<TreeLayout, LaneSet>;

// A rail that runs on to the next row reaches its row's end, or past it across the gap between rows that sit apart.
const runOns = {
  together: { runsOn: 'inset-y-0', ownRunsOn: '' },
  acrossGaps: { runsOn: rowGap.rail, ownRunsOn: rowGap.ownRail },
};

interface LaneOptions {
  // The row has a leading mark, which a regular row's rail starts under.
  leading: boolean;
  // The List's rows sit apart and the rails run across the gaps (ListLook's `railsCrossGaps`).
  crossesGaps?: boolean;
}

// One row's lanes: its layout's set, with the own lane its leading mark asks for.
export interface TreeLanes extends Omit<LaneSet, 'underMark' | 'withoutMark'> {
  own: OwnLane;
  // Where a rail that runs on to the next row ends: an ancestor's, or a parent's beside a child that is not its last.
  runsOn: string;
  // The same, for the rail a parent starts in its own lane.
  ownRunsOn: string;
}

export function treeLanes(
  layout: TreeLayout,
  { leading, crossesGaps = false }: LaneOptions,
): TreeLanes {
  const { underMark, withoutMark, ...set } = laneSets[layout];

  return {
    ...set,
    ...runOns[crossesGaps ? 'acrossGaps' : 'together'],
    own: leading ? underMark : withoutMark,
  };
}

// A part of the tree's drawing, with the lanes it draws in.
export type InLanes<Props> = Props & { lanes: TreeLanes };
