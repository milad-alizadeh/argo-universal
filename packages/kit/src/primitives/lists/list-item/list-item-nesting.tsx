import type { ReactElement, ReactNode } from 'react';
import {
  childTree,
  ListTreeContext,
  useTreeRow,
  type TreeRow,
} from '../../../list-tree';

const topRow: TreeRow = { depth: 0, through: [], last: true };

// This row's place as a parent, under whichever row holds it: its children's rail starts in its own lane.
function useParentRow(): TreeRow {
  const above = useTreeRow() ?? topRow;

  return { ...above, startsRail: true };
}

function ChildRows(props: {
  tree: TreeRow;
  rows: readonly ReactElement[];
}): ReactNode {
  const { tree, rows } = props;

  return rows.map((row, index) => (
    <ListTreeContext
      key={row.key}
      value={childTree(tree, index === rows.length - 1)}
    >
      {row}
    </ListTreeContext>
  ));
}

/*
 * A row that still holds its child ListItems, where no List lifted them out, such as a data List's rendered row: it
 * draws them after itself, always open.
 */
export function NestingItem(props: {
  row: ReactElement;
  rows: readonly ReactElement[];
}): ReactElement {
  const tree = useParentRow();

  return (
    <>
      <ListTreeContext value={tree}>{props.row}</ListTreeContext>
      <ChildRows tree={tree} rows={props.rows} />
    </>
  );
}
