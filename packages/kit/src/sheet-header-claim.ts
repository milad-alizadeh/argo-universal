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
  // Reports a scroller's top, measured from the page's.
  claim: (scroller: string, top: number) => void;
  // The scroller has gone, or can't be measured, so it can't lead the page.
  release: (scroller: string) => void;
}

// Tells the page whether a scroller at its top takes the header back.
export type OnHeaderClaim = (claimed: boolean) => void;

export const SheetHeaderClaimContext = createContext<SheetHeaderClaim | null>(
  null,
);

/*
 * The page's claims: it takes the header back while any of its scrollers starts at its top. A page the kit insets
 * starts its content `leadingGap` below its edge, so a scroller there still leads it.
 */
export function headerClaims(
  onClaimed: OnHeaderClaim,
  leadingGap = 0,
): SheetHeaderClaim {
  const atTop = new Set<string>();
  let page: SheetPageView | null = null;

  return {
    page: () => page,
    attach: (view): void => {
      page = view;
    },
    claim: (scroller, top): void => {
      if (top <= leadingGap + 1) atTop.add(scroller);
      else atTop.delete(scroller);

      onClaimed(atTop.size > 0);
    },
    release: (scroller): void => {
      atTop.delete(scroller);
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
    () => (sheet ? (): void => sheet.release(scroller) : undefined),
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
    (_left: number, top: number) => sheet.claim(scroller, top),
    () => sheet.release(scroller),
  );
}
