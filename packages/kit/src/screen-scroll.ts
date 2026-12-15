import { createContext, use, useLayoutEffect } from 'react';

// Only a scroller that fills the page can take over the Screen's safe edges.
export type ClaimScroll = () => () => void;

export const ScreenScrollContext = createContext<ClaimScroll | null>(null);

export function useScreenScroll(automatic: boolean): void {
  const claim = use(ScreenScrollContext);
  useLayoutEffect(
    () => (automatic ? claim?.() : undefined),
    [automatic, claim],
  );
}
