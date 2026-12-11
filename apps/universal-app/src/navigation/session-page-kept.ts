// The Sessions pages a wide window keeps drawn: the shown one, and the one Back returns to.
const keptPages = 2;

interface StackRoute {
  key: string;
}

/*
 * A Session on another Server is pushed over the shown page so Back can return to it, and a pushed page stays in
 * the stack. Its Feeds stay mounted with it, so a long run of switches would keep every Feed live. Pages below the
 * ones Back reaches next are let go, and draw again when Back reaches them. The list at the stack's root stays.
 */
export function keepsSessionPage(
  routes: readonly StackRoute[],
  routeKey: string,
): boolean {
  const position = routes.findIndex((route) => route.key === routeKey);

  // The root is the list, and a page the stack does not list is not one to let go.
  if (position <= 0) return true;

  return routes.length - 1 - position < keptPages;
}

export interface SessionPagePolicy {
  // Pages below the ones Back reaches next are let go (`keepsSessionPage`).
  bounded: boolean;
  // Older pages stay laid out but unseen, as a wide web window shows one page over another.
  hideOlderPages: boolean;
  // A Session page covered by another in its stack closes its live Feed and other subscriptions until it is shown again.
  liveOnlyOnTop: boolean;
}

interface PagePlace {
  web: boolean;
  wide: boolean;
  routeName: string;
}

/*
 * How the Sessions stack holds its pages. A phone or an iPad pushes a page for each Session opened from another, so
 * deep pages are let go and covered ones go quiet, where each would otherwise keep its whole Feed live. The list
 * at the root is left as it is.
 */
export function sessionPagePolicy({
  web,
  wide,
  routeName,
}: PagePlace): SessionPagePolicy {
  const page = routeName === '[id]';

  return {
    bounded: page && (wide || !web),
    hideOlderPages: web,
    liveOnlyOnTop: page && !web,
  };
}
