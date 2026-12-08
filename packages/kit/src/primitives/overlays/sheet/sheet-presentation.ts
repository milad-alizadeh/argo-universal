import {
  useCallback,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { SheetProps } from './sheet-props';
import type { SheetScreenEntry, SheetStack } from './sheet-screens';
import {
  openingPages,
  pushPage,
  settledPages,
  sheetReports,
  type SheetPages,
} from './sheet-state';

export type Presentation = Pick<SheetStack, 'path' | 'setPath' | 'reports'> & {
  // The page pushed while the sheet opened, which it opens on in its root's place.
  first?: string;
  push: (name: string) => void;
  // Ends the opening once the sheet's pages have been drawn.
  opened: () => void;
  opening: boolean;
  destinations: SheetScreenEntry[];
  setDestinations: Dispatch<SetStateAction<SheetScreenEntry[]>>;
};

/*
 * Each opening starts on the root page, or the page pushed as it opens, and reports its own close; the old
 * page stays while the sheet slides away. Screens pushed during an opening go with it, since a sheet that kept
 * them would count pages it no longer draws — which is what decides whether Android's sheet fills the window
 * or wraps (owner, 2026-10-20).
 */
export function usePresentation(
  open: boolean,
  latest: () => SheetProps,
): Presentation {
  const [pages, setPages] = useState<SheetPages>(openingPages);
  const [destinations, setDestinations] = useState<SheetScreenEntry[]>([]);
  const [reports, setReports] = useState(() => sheetReports(latest));

  if (useOpening(open)) {
    setPages(openingPages);
    setDestinations([]);
    setReports(sheetReports(latest));
  }

  return {
    path: pages.path,
    first: pages.first,
    setPath: useSetPath(setPages),
    push: usePush(setPages),
    opened: useCallback(() => setPages(settledPages), []),
    opening: pages.opening,
    destinations,
    setDestinations,
    reports,
  };
}

function useSetPath(
  setPages: Dispatch<SetStateAction<SheetPages>>,
): Dispatch<SetStateAction<string[]>> {
  return useCallback(
    (next) =>
      setPages((pages) => ({
        ...pages,
        path: typeof next === 'function' ? next(pages.path) : next,
      })),
    [setPages],
  );
}

function usePush(
  setPages: Dispatch<SetStateAction<SheetPages>>,
): (name: string) => void {
  return useCallback(
    (name) => setPages((pages) => pushPage(pages, name)),
    [setPages],
  );
}

function useOpening(open: boolean): boolean {
  const [shownOpen, setShownOpen] = useState(open);

  if (open !== shownOpen) setShownOpen(open);

  return open && !shownOpen;
}
