import type { ListPosition } from '../../../list-context';
import type { ListLook } from '../../../list-look';
import { rowGap } from '../../../list-row-gap';
import { cn } from '../../../utils';
import { laneInsets, type InsetLane } from './list-item-lane';
import type { ListItemProps } from './list-item-props';

/*
 * A phone's grouped List draws a section as one card of ListItems (ADR-0042, owner 2026-10-24): each row is its share of
 * the card, rounded by its position. iOS draws one plate, with separators. Android draws segments: small inner corners
 * and a 2dp gap instead of separators. The web draws its own cell frame (list-grouped-cell).
 */
const phoneCorners = {
  ios: {
    only: 'rounded-grouped',
    first: 'rounded-t-grouped',
    middle: '',
    last: 'rounded-b-grouped',
  },
  android: {
    only: 'rounded-grouped',
    first: 'rounded-t-grouped rounded-b-grouped-inner mb-0.5',
    middle: 'rounded-grouped-inner mb-0.5',
    last: 'rounded-b-grouped rounded-t-grouped-inner',
  },
} satisfies Record<string, Record<ListPosition, string>>;

const cardClasses =
  'mb-2 rounded-grouped bg-card web:wide:rounded-3xl web:wide:shadow-hairline';

export interface ItemDrawing {
  look: ListLook;
  position: ListPosition;
  // A compact List's row on a wide window.
  compact: boolean;
}

// Paper's Combobox master: a popover's rows sit flat on it, 2px apart, each with the menu-row radius.
const menuGaps = {
  only: '',
  first: 'mb-0.5',
  middle: 'mb-0.5',
  last: '',
} satisfies Record<ListPosition, string>;

type SurfaceState = Pick<ListItemProps, 'selected' | 'tone' | 'sidebar'>;

// Paper's SettingsList: a sidebar row is its own rounded tile, flat on the glass.
const sidebarSurface = 'relative rounded-xl';

const separatedPositions = new Set<ListPosition>(['first', 'middle']);

/*
 * A row clips to its corners, unless a tree's rails run across the gaps between its List's rows: then a rail runs on
 * past the row into the gap below it, and the row's tints take its corners themselves (`web:rounded-inherit`).
 */
const overflowClass = ({ look }: ItemDrawing): string | undefined =>
  look.railsCrossGaps ? undefined : 'overflow-hidden';

// Rows that sit apart leave the gap below each row but its section's last.
const gapBelow = ({ look, position }: ItemDrawing): string | undefined =>
  look.rowsApart && separatedPositions.has(position) ? rowGap.below : undefined;

export function itemSurface(drawing: ItemDrawing, state: SurfaceState): string {
  return cn(surfaceOf(drawing, state), gapBelow(drawing));
}

function surfaceOf(drawing: ItemDrawing, state: SurfaceState): string {
  if (drawing.look.menu)
    return cn(
      'relative overflow-hidden rounded-xl',
      menuGaps[drawing.position],
    );

  if (drawing.look.place === 'workbench')
    return 'relative overflow-hidden rounded-control';

  return ownTile(drawing, state) ?? rowSurface(drawing, state);
}

// A sidebar row and a plain compact row are each their own rounded tile.
function ownTile(
  drawing: ItemDrawing,
  state: SurfaceState,
): string | undefined {
  if (drawing.look.sidebar) return cn(sidebarSurface, overflowClass(drawing));

  return compactTile(drawing, state) ? compactSurface : undefined;
}

// Paper "Issue row": a plain compact row is its own rounded tile, so its hover and selected tints sit inset.
const compactSurface = 'relative overflow-hidden rounded-md';

const compactTile = (
  { compact, look }: ItemDrawing,
  { sidebar }: SurfaceState,
): boolean => compact && look.appearance === 'plain' && !sidebar;

// A muted row, such as an empty section's placeholder, has no surface, so it takes no corners either.
function corners(
  { look, position }: ItemDrawing,
  tone: ListItemProps['tone'],
): string | undefined {
  if (tone === 'muted' || !look.phone) return undefined;

  return phoneCorners[look.phone][position];
}

// A phone's grouped card is a plate under its rows; the web draws its own cell frame.
const surfaceClasses = (look: ListLook): string => {
  if (look.appearance === 'cards') return cardClasses;

  return look.phone ? 'bg-card' : '';
};

function rowSurface(
  drawing: ItemDrawing,
  { selected, tone }: SurfaceState,
): string {
  // On the web the row's corners come from the frame around it; its press inherits them, so its focus ring follows.
  return cn(
    'relative web:rounded-inherit',
    overflowClass(drawing),
    tone !== 'muted' && surfaceClasses(drawing.look),
    corners(drawing, tone),
    selected && 'web:wide:shadow-none',
  );
}

// A popover's rows and a sidebar's sit apart, as tiles.
const tiled = (drawing: ItemDrawing): boolean =>
  drawing.look.menu || drawing.look.sidebar;

function hasSeparator(drawing: ItemDrawing): boolean {
  if (tiled(drawing)) return false;

  return drawing.look.separated && separatedPositions.has(drawing.position);
}

const separatorDrawing = {
  colour: 'bg-border',
  end: 'right-4',
};

// A selected row's tint fills the row edge to edge, in the row's corners.
export const selectionTint = 'absolute inset-0 bg-selected web:rounded-inherit';

export function itemSeparator(
  drawing: ItemDrawing,
  leading: InsetLane | undefined,
): string | undefined {
  if (!hasSeparator(drawing)) return undefined;

  return cn(
    'absolute bottom-px left-4',
    separatorDrawing.end,
    separatorDrawing.colour,
    leading && laneInsets[leading],
  );
}
