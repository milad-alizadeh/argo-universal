import { newSessionId } from '../../lib/product/navigation/new-session';

/*
 * Every route Apple Handoff offers, as the App addresses it: a route group such as `(frame)` is no part of an
 * address, and a dynamic segment keeps its file's name. A route this App does not know opens the Server's Sessions.
 */
export const appleHandoffRoutes: readonly string[] = [
  '/',
  '/plugins/[...path]',
  '/scheduled',
  '/scheduled/[id]',
  '/sessions',
  '/sessions/[id]',
  '/settings',
  '/settings/accounts',
  '/settings/accounts/[id]',
  '/settings/agent-access',
  '/settings/agents',
  '/settings/agents/[id]',
  '/settings/composer',
  '/settings/connection',
  '/settings/conversation',
  '/settings/devices',
  '/settings/notifications',
  '/settings/plugins',
  '/settings/plugins/[id]',
  '/settings/plugins/sign-in/[id]',
  '/settings/plugins/slots/[id]',
  '/settings/projects',
  '/settings/projects/[name]',
  '/settings/projects/new',
  '/settings/servers',
  '/settings/servers/[id]',
  '/settings/servers/add',
];

/*
 * The routes Apple Handoff never offers (ADR-0076): Pairing, which can carry a Pairing Ticket, the Screen link
 * route, a pushed in-memory Screen, the dev Screens, and the page no route answers.
 */
export const appleHandoffExcludedRoutes: readonly string[] = [
  '/+not-found',
  '/open/[...link]',
  '/pair',
  '/screen/[id]',
  '/story-stack/[story]',
  '/story-stack/[story]/[screen]',
  '/storybook',
];

/*
 * New Session is the one Session route Apple Handoff never offers: the Session exists only in the App that opened
 * it, and the draft in its address is text the person has not sent.
 */
const newSessionPath = `/sessions/${newSessionId}`;

// A pushed in-memory Screen: the Screen under it is offered in its place.
const pushedScreenRoute = '/screen/[id]';

export type AppleHandoffRoute =
  | { kind: 'offered'; route: string }
  | { kind: 'excluded'; route: string }
  | { kind: 'unknown' };

// A path's segments, with the empty one a leading or trailing slash leaves dropped.
export const segmentsOf = (path: string): string[] =>
  path.split('/').filter((segment) => segment !== '');

const matchesSegment = (pattern: string, segment: string): boolean =>
  pattern.startsWith('[') || pattern === segment;

const everySegment = (
  patterns: readonly string[],
  segments: readonly string[],
): boolean =>
  patterns.every((pattern, index) =>
    matchesSegment(pattern, segments[index] ?? ''),
  );

// A trailing `[...rest]` stands for one segment or more, so `/plugins` alone is no address of the Plugin route.
function matches(route: string, segments: readonly string[]): boolean {
  const patterns = segmentsOf(route);
  const rest = patterns.at(-1)?.startsWith('[...') === true;

  if (rest)
    return (
      segments.length >= patterns.length &&
      everySegment(patterns.slice(0, -1), segments)
    );

  return (
    patterns.length === segments.length && everySegment(patterns, segments)
  );
}

const fixed = (route: string): boolean => !route.includes('[');

// A route whose segments are all fixed answers its address before any route with a dynamic segment does.
const routeFor = (segments: readonly string[]): string | undefined => {
  const candidates = [...appleHandoffRoutes, ...appleHandoffExcludedRoutes];
  const fits = (route: string): boolean => matches(route, segments);

  return (
    candidates.find((route) => fixed(route) && fits(route)) ??
    candidates.find(fits)
  );
};

const kindOf = (route: string): AppleHandoffRoute =>
  appleHandoffRoutes.includes(route)
    ? { kind: 'offered', route }
    : { kind: 'excluded', route };

// Which route of the App a path is an address of, and whether Apple Handoff offers it.
export function appleHandoffRouteOf(path: string): AppleHandoffRoute {
  if (path === newSessionPath)
    return { kind: 'excluded', route: newSessionPath };
  const route = routeFor(segmentsOf(path));

  return route === undefined ? { kind: 'unknown' } : kindOf(route);
}

// True for the address of a Screen a component pushed on the stack, which exists only in the App showing it.
export const isPushedScreen = (path: string): boolean =>
  matches(pushedScreenRoute, segmentsOf(path));
