import { useCallback, useLayoutEffect, useRef } from 'react';
import type { SheetDetent, SheetProps } from './sheet-props';
import type { SheetScreenEntry } from './sheet-screens';

export function pushScreen(path: string[], name: string): string[] {
  return path.at(-1) === name ? path : [...path, name];
}

export function popScreen(path: string[]): string[] {
  return path.slice(0, -1);
}

/*
 * Where an open sheet's pages stand. Its first page closes the sheet and only a page pushed over it goes
 * back, so a page pushed while the sheet opens, as a Feed row opening an Agent's Feed does, is the page
 * it opens on: nothing was below it to go back to (ADR-0077).
 */
export interface SheetPages {
  // The pages pushed over the first, in order.
  path: string[];
  // The page pushed while the sheet opened, which stands in for the root; the root itself when unset.
  first?: string;
  // Until the opening has been drawn, a push names the page the sheet opens on.
  opening: boolean;
}

export const openingPages: SheetPages = { path: [], opening: true };

export function pushPage(pages: SheetPages, name: string): SheetPages {
  if (pages.opening && pages.first === undefined)
    return { ...pages, first: name };

  // The page the sheet opened on is already shown, so pushing it again leaves the sheet as it is.
  if (pages.path.length === 0 && name === pages.first) return pages;

  return { ...pages, path: pushScreen(pages.path, name) };
}

export function settledPages(pages: SheetPages): SheetPages {
  return pages.opening ? { ...pages, opening: false } : pages;
}

/*
 * The sheet's pages with the one it opened on in the root's place, so every platform draws it as the root,
 * with Close. The root is never shown, but its content may be what pushed the page and keeps it up to date,
 * so `carry` folds the root into the opened page, which keeps it mounted out of sight.
 */
export function pagesFromFirst(
  pages: SheetScreenEntry[],
  first: string | undefined,
  carry: (opened: SheetScreenEntry, root: SheetScreenEntry) => SheetScreenEntry,
): SheetScreenEntry[] {
  const [root, ...rest] = pages;
  const opened = rest.find((page) => page.name === first);

  if (!root || !opened) return pages;

  return [carry(opened, root), ...rest.filter((page) => page !== opened)];
}

export interface SheetReports {
  // The person closed the sheet: a swipe, the backdrop, Escape or Back.
  dismissed: () => void;
  // The close animation has finished.
  closed: () => void;
}

/*
 * One presentation's reports. A platform may report a dismissal more than once, as SwiftUI does
 * through both its presented state and its dismiss callback; each reaches the caller once. A sheet
 * the app has already closed, such as an answered request, reports no dismissal of its own.
 */
export function sheetReports(read: () => Reported): SheetReports {
  return { dismissed: onceDismissed(read), closed: onceClosed(read) };
}

type Reported = Pick<SheetProps, 'open' | 'onOpenChange' | 'onClosed'>;

function onceDismissed(read: () => Reported): () => void {
  let reported = false;

  return () => {
    if (reported || !read().open) return;
    reported = true;
    read().onOpenChange(false);
  };
}

function onceClosed(read: () => Reported): () => void {
  let reported = false;

  return () => {
    if (reported) return;
    reported = true;
    read().onClosed?.();
  };
}

/*
 * A sheet with pages rests at the system's medium and large heights unless it names its own, as
 * its pages differ in height; a single page without detents is as tall as its content.
 */
export function sheetDetents(
  props: Pick<SheetProps, 'detents'> & { paged: boolean },
): SheetDetent[] | undefined {
  if (props.detents) return props.detents;

  return props.paged ? ['medium', 'large'] : undefined;
}

// Reads the newest props from callbacks that outlive a render.
export function useLatest<Value>(value: Value): () => Value {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });

  return useCallback(() => ref.current, []);
}
