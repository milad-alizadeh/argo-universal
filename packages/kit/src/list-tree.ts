import {
  createContext,
  isValidElement,
  use,
  type JSXElementConstructor,
  type ReactElement,
  type ReactNode,
} from 'react';
import { flattenedChildren } from './flattened-children';
import { kitElementType } from './typed-children';

/*
 * A row's place in a List's tree of ListItems (child ListItems nest under their parent). The List flattens the tree,
 * so every row is its own cell on LegendList, and hands each row this to draw its tree lane: one 16 lane per level,
 * the start of a rail on a parent, a rail beside a child, and an elbow on a last child. A parent never folds: its
 * children always show.
 */
export interface TreeRow {
  // 0 for a top-level row.
  depth: number;
  // For each ancestor lane before the parent's: whether that ancestor's rail runs on past this row.
  through: readonly boolean[];
  // The last child of its parent: its rail ends in an elbow.
  last: boolean;
  // A row that holds child ListItems: their rail starts in its own lane.
  startsRail?: boolean;
}

export const ListTreeContext = createContext<TreeRow | null>(null);

// A child's place under its parent: one level deeper, carrying on the rails of the parent's own ancestors.
export function childTree(parent: TreeRow, last: boolean): TreeRow {
  return {
    depth: parent.depth + 1,
    through: parent.depth === 0 ? [] : [...parent.through, !parent.last],
    last,
  };
}

export const useTreeRow = (): TreeRow | null => use(ListTreeContext);

const sameRails = (a: readonly boolean[], b: readonly boolean[]): boolean =>
  a.length === b.length && a.every((rail, index) => rail === b[index]);

// Whether two rows draw the same tree lane. A List builds its rows' places again whenever its rows change, so a row compares its place by what it draws.
export function sameTreeRow(a?: TreeRow, b?: TreeRow): boolean {
  if (a === b) return true;

  if (!a || !b) return false;

  return (
    a.depth === b.depth &&
    a.last === b.last &&
    a.startsRail === b.startsRail &&
    sameRails(a.through, b.through)
  );
}

// The components whose child ListItems nest under them; ListItem registers itself, so the List never imports it.
type RowComponent = JSXElementConstructor<never>;

const nestingTypes = new WeakSet<RowComponent>();

export function nestsChildren(type: RowComponent): void {
  nestingTypes.add(type);
}

type RowElement = ReactElement<{ children?: ReactNode }>;

const nestingRow = (child: ReactNode): child is RowElement => {
  const type = kitElementType(child);

  return (
    isValidElement(child) &&
    typeof type !== 'string' &&
    type !== undefined &&
    nestingTypes.has(type)
  );
};

// The ListItems written inside a row.
export const nestedRows = (children: ReactNode): ReactElement[] =>
  flattenedChildren(children).filter(isValidElement);

// A row's child ListItems, or none when it is not a row that nests.
export function childRows(child: ReactNode): ReactElement[] {
  if (!nestingRow(child)) return [];

  return nestedRows(child.props.children);
}
