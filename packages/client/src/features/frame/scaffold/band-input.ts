import type { BandGeometryInput, WindowBox } from './band-geometry';
import type { ScaffoldPartProps } from './use-scaffold-layout';
import { hasWindowHistory } from './window-history';

// Expand and the Inspector toggle show for the Session the page claimed, or for an Inspector the shown page holds, as a Plugin's.
export const hasPinnedControls = ({
  scaffold,
}: Pick<ScaffoldPartProps, 'scaffold'>): boolean =>
  Boolean(scaffold.band?.session) || scaffold.inspectorAvailable;

// What the title bar's geometry reads of the Scaffold: whether it holds a list and the pinned Inspector controls, and the layout.
export const bandGeometryInput = ({
  scaffold,
  layout,
}: ScaffoldPartProps): BandGeometryInput => ({
  layout,
  listed: Boolean(scaffold.list),
  history: hasWindowHistory,
  pinned: hasPinnedControls({ scaffold }),
  movingWidth: layout.movingWidth,
});

// A box in the window, placed in the title bar's row, which starts the safe area's top down.
export const inBand = (box: WindowBox, safeTop: number): WindowBox => ({
  ...box,
  y: box.y - safeTop,
});
