// A page's own navigation, which acts on that page wherever focus has gone: the router's `setParams` changes whichever page is in focus.
export interface InPlacePage {
  key: string;
  navigation: {
    getState: () => { routes: readonly { key: string }[] } | undefined;
    setParams: (params: Record<string, string | undefined>) => void;
  };
}

/*
 * Turns the page into another by its params alone, as New Session becomes the Session it opened. False when the page has left its stack, so
 * nothing took the params.
 */
export function handOffInPlace(
  page: InPlacePage,
  params: Record<string, string | undefined>,
): boolean {
  const routes = page.navigation.getState()?.routes ?? [];

  if (!routes.some((route) => route.key === page.key)) return false;
  page.navigation.setParams(params);

  return true;
}
