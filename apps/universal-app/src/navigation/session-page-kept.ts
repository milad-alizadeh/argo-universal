// Sessions pages a wide window keeps drawn: the shown one, and the one Back returns to.
const keptPages = 2;

interface StackRoute {
  key: string;
  name: string;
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
