import {
  createContext,
  isValidElement,
  use,
  type JSXElementConstructor,
  type ReactElement,
  type ReactNode,
} from 'react';
import { flattenedChildren } from './flattened-children';

/*
 * A row's place in a List's tree of ListItems (child ListItems nest under their parent). The List flattens the tree,
 * so every row is its own cell on LegendList, and hands each row this to draw its tree lane: one 16 lane per level,
 * a fold chevron on a parent, a rail beside a child, and an elbow on a last child.
 */
export interface TreeRow {
  // 0 for a top-level row.
  depth: number;
  // For each ancestor lane before the parent's: whether that ancestor's rail runs on past this row.
  through: readonly boolean[];
  // The last child of its parent: its rail ends in an elbow.
  last: boolean;
  // Start the rail for always-expanded children.
  startsRail?: boolean;
  // Set on a row that holds child ListItems: whether it is open, and its List's one toggle, which it hands its own key.
  parent?: { open: boolean; key: string; toggle: (key: string) => void };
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

const sameParent = (a: TreeRow['parent'], b: TreeRow['parent']): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.open === b.open &&
    a.key === b.key &&
    a.toggle === b.toggle);

// Whether two rows draw the same tree lane. A List builds its rows' places again whenever its rows change, so a row compares its place by what it draws.
export function sameTreeRow(a?: TreeRow, b?: TreeRow): boolean {
  if (a === b) return true;

  if (!a || !b) return false;

  return (
    a.depth === b.depth &&
    a.last === b.last &&
    a.startsRail === b.startsRail &&
    sameRails(a.through, b.through) &&
    sameParent(a.parent, b.parent)
  );
}

// The components whose child ListItems nest under them; ListItem registers itself, so the List never imports it.
type RowComponent = JSXElementConstructor<never>;

const nestingTypes = new WeakSet<RowComponent>();

export function nestsChildren(type: RowComponent): void {
  nestingTypes.add(type);
}

type RowElement = ReactElement<{ children?: ReactNode }>;

const nestingRow = (child: ReactNode): child is RowElement =>
  isValidElement(child) &&
  typeof child.type !== 'string' &&
  nestingTypes.has(child.type);

// The ListItems written inside a row.
export const nestedRows = (children: ReactNode): ReactElement[] =>
  flattenedChildren(children).filter(isValidElement);

// A row's child ListItems, or none when it is not a row that nests.
export function childRows(child: ReactNode): ReactElement[] {
  if (!nestingRow(child)) return [];

  return nestedRows(child.props.children);
}
