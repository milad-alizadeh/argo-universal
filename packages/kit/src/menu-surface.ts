import { glassMaterialClass } from '#primitives/content/liquid-glass';

/*
 * Desktop and web menus and popovers take the sidebar's material. Paper's Configure popover sets
 * the row spacing and group separators below. Phone sheets keep their grouped list.
 */
export const menuSurfaceClassName = `${glassMaterialClass} rounded-2xl native:dark:border native:dark:border-border`;

// The card's own inset around its rows.
export const menuInsetClassName = 'p-1';

// The same inset where only the wide layout is a popover.
export const wideMenuInsetClassName = 'wide:p-1';

// A row: at least 36 tall, 8 padding, 8 between its parts, the menu-row radius.
export const menuRowClassName =
  'min-h-9 flex-row items-center gap-2 rounded-xl p-2';

// Rows sit 2px apart, so hovered, pressed and checked tiles never touch.
export const menuRowsClassName = 'gap-0.5';

// The line between two groups, inset to the rows' own text edge, with 6px above and below it.
export const menuGroupGapClassName = 'mx-2 my-1 h-px bg-border';

/*
 * How far a web or desktop popover or menu stays from the window's edge when it shifts to fit: the window frame's own
 * inset (`--spacing-frame-inset`, 8), so an overlay clears the edge as the panes do. Radix's collision padding is 0.
 */
export const windowEdgeInset = 8;
