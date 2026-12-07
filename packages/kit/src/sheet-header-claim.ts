import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  type ComponentRef,
} from 'react';
import type { LayoutChangeEvent, View } from 'react-native';

export type SheetPageView = ComponentRef<typeof View>;

/*
 * An iOS sheet page that brings its own scroller keeps its content below the glass header, so text or a control
 * at its top can never sit under the header or level with the grabber (ADR-0078). A scroller whose top is the
 * page's top claims the header back, as the page's kit ScrollView would, and scrolls on under the glass.
 */
export interface SheetHeaderClaim {
  // The page's content, which a scroller measures its top against.
  page: () => SheetPageView | null;
  // Given to the page's content view as its ref.
  attach: (view: SheetPageView | null) => void;
  claim: (scroller: string, atTop: boolean) => void;
}

export const SheetHeaderClaimContext = createContext<SheetHeaderClaim | null>(
  null,
);

// The page's claims: it takes the header back while any of its scrollers starts at its top.
export function headerClaims(
  onClaimed: (claimed: boolean) => void,
): SheetHeaderClaim {
  const atTop = new Set<string>();
  let page: SheetPageView | null = null;

  return {
    page: () => page,
    attach: (view): void => {
      page = view;
    },
    claim: (scroller, top): void => {
      if (top) atTop.add(scroller);
      else atTop.delete(scroller);

      onClaimed(atTop.size > 0);
    },
  };
}

// Reports from a scroller's layout whether it starts at the top of a sheet page; nothing outside such a page.
export function useSheetHeaderClaim():
  | ((event: LayoutChangeEvent) => void)
  | undefined {
  const sheet = useContext(SheetHeaderClaimContext);
  const scroller = useId();

  useEffect(
    () => (sheet ? (): void => sheet.claim(scroller, false) : undefined),
    [sheet, scroller],
  );

  return useMemo(
    () =>
      sheet
        ? (event: LayoutChangeEvent): void => measureTop(sheet, scroller, event)
        : undefined,
    [sheet, scroller],
  );
}

function measureTop(
  sheet: SheetHeaderClaim,
  scroller: string,
  event: LayoutChangeEvent,
): void {
  const page = sheet.page();
  const frame = event.currentTarget;

  if (!page || typeof frame === 'number') return;

  frame.measureLayout(
    page,
    (_left: number, top: number) => sheet.claim(scroller, top < 1),
    () => sheet.claim(scroller, false),
  );
}
