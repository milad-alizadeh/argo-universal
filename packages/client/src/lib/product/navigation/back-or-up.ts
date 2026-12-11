// What Back needs of the router: whether a page is below the shown one, and the step back to it.
export interface PageHistory {
  canGoBack: () => boolean;
  back: () => void;
}

/*
 * Back to the page below the shown one. A page a link opened, or one a reload left alone, has nothing below it and no
 * navigator answers its Back, so it goes up to its section's list instead; a list, which has no way up, stays.
 */
export function backOrUp(history: PageHistory, up: (() => void) | null): void {
  if (history.canGoBack()) history.back();
  else up?.();
}
