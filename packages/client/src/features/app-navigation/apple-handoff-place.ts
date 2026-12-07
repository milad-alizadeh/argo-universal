import { sessionRoute } from '@repo/contracts/session-route';
import type { Href } from 'expo-router';
import { z } from 'zod';
import { newSessionId } from '../../lib/product/navigation/new-session';
import { isAppPath } from '../../lib/product/navigation/return-to';
import { sessionHref } from '../../lib/product/navigation/session-href';
import { appleHandoffRoutes } from './apple-handoff-routes';
import {
  malformed,
  onHeldServer,
  type OpenLinkOutcome,
  type ServerFacts,
} from './open-link-outcome';

// The place an Apple Handoff activity carries in its user info (ADR-0076).
export interface AppleHandoffPlace {
  version: 1;
  // The id the Server gives its Screen links, never the App's own handle for it.
  serverId: string;
  // The route path with its search params.
  path: string;
}

const pushedRoute = '/screen/[id]';

const serverRoute = '/settings/servers/[id]';

/*
 * Stays behind: the sender's Server handle, unsent text, the way back, and a Row detail held only in memory. A
 * section's list built under a page carries that page's `id` too, which can be a Server handle.
 */
const leftBehind = ['server', 'draft', 'returnTo', 'row', 'id'];

type Pattern =
  (typeof appleHandoffRoutes)[keyof typeof appleHandoffRoutes][number];

const patterns: readonly Pattern[] = [
  ...appleHandoffRoutes.offered,
  ...appleHandoffRoutes.excluded,
];

const offered: ReadonlySet<Pattern> = new Set(appleHandoffRoutes.offered);

const segmentsOf = (path: string): string[] => path.split('/').filter(Boolean);

function fits(pattern: Pattern, segments: readonly string[]): boolean {
  const parts = segmentsOf(pattern);
  const rest = parts.at(-1)?.startsWith('[...') ?? false;

  const long = rest
    ? segments.length >= parts.length
    : segments.length === parts.length;

  return (
    long &&
    parts.every((part, at) => part.startsWith('[') || part === segments[at])
  );
}

// A route's own name wins over a param that would also take it, as `/settings/projects/new` does over `[name]`.
function patternOf(pathname: string): Pattern | undefined {
  const segments = segmentsOf(pathname);
  // Without a trailing or doubled slash, which names the same route.
  const name = `/${segments.join('/')}`;

  return (
    patterns.find((pattern) => pattern === name) ??
    patterns.find((pattern) => fits(pattern, segments))
  );
}

/*
 * The router parses an href as a URL, which turns `\` into `/`, drops tabs and newlines and trims the ends before it
 * resolves `..`. A path it would rewrite like that could reach another route than the one it reads as here.
 */
const rewritten = (pathname: string): boolean =>
  /[\\\p{Cc}]/u.test(pathname) || pathname !== pathname.trim();

// A segment as the route reads it; none for one the router could resolve to another route, such as `..`.
function decoded(segment: string): string | undefined {
  try {
    const read = decodeURIComponent(segment);

    return read === '.' || read === '..' ? undefined : read;
  } catch {
    return undefined;
  }
}

interface AppRoute {
  pattern: Pattern;
  pathname: string;
  // The last segment, which a `[id]` route reads as its id.
  id: string;
  params: URLSearchParams;
}

// The route an App path names, or none for a path no route of this App answers.
function routeOf(href: string): AppRoute | undefined {
  const [pathname = '', query = ''] = (href.split('#')[0] ?? '').split('?');
  const segments = segmentsOf(pathname).map(decoded);
  const pattern = patternOf(pathname);

  if (!pattern || rewritten(pathname) || segments.includes(undefined))
    return undefined;

  return {
    pattern,
    pathname,
    id: segments.at(-1) ?? '',
    params: new URLSearchParams(query),
  };
}

// New Session shares the Session's route but is no Session, so it names no Server.
const isSession = ({ pattern, id }: AppRoute): boolean =>
  pattern === sessionRoute && id !== newSessionId;

function carriedPath({ pattern, pathname, params }: AppRoute): string {
  const carried = new URLSearchParams(params);

  for (const name of leftBehind) carried.delete(name);

  const query = carried.toString();
  // A Server's page names it by handle, which the receiver puts back.
  const path = pattern === serverRoute ? serverRoute : pathname;

  return query ? `${path}?${query}` : path;
}

// The handle of the Server a route belongs to: the one it names, else the Looked-at Server.
function handleOf(route: AppRoute, lookedAt: string): string {
  if (route.pattern === serverRoute) return route.id;

  return (isSession(route) && route.params.get('server')) || lookedAt;
}

export interface ShownPlace {
  // The shown route with its search params, as `useUnstableGlobalHref` gives it.
  href: string;
  // The Looked-at Server's handle, or none when the App holds no Server.
  serverHandle: string | undefined;
  // The id a Server gives its Screen links, once it has answered.
  serverIdOf: (serverHandle: string) => string | undefined;
  // What was offered before, which a pushed Screen keeps offering.
  previous?: AppleHandoffPlace;
}

function placeOf(
  route: AppRoute,
  lookedAt: string,
  serverIdOf: ShownPlace['serverIdOf'],
): AppleHandoffPlace | undefined {
  const serverId = serverIdOf(handleOf(route, lookedAt));

  if (serverId === undefined) return undefined;

  return { version: 1, serverId, path: carriedPath(route) };
}

// What the App offers to the person's other Apple Devices while it shows this route, if anything.
export function appleHandoffPlace({
  href,
  serverHandle,
  serverIdOf,
  previous,
}: ShownPlace): AppleHandoffPlace | undefined {
  const route = routeOf(href);

  if (!route || serverHandle === undefined) return undefined;

  if (route.pattern === pushedRoute) return previous;

  return offered.has(route.pattern)
    ? placeOf(route, serverHandle, serverIdOf)
    : undefined;
}

// Reads an activity's user info. All a place of any format version has to say is which Server it is on.
export const ReceivedAppleHandoffPlace = z.object({
  serverId: z.string().min(1),
  version: z.unknown(),
  path: z.unknown(),
});

export type ReceivedAppleHandoffPlace = z.infer<
  typeof ReceivedAppleHandoffPlace
>;

const Known = z.object({ version: z.literal(1), path: z.string() });

// The route a received place names, when this App knows it and Apple Handoff may carry it.
function receivedRoute(place: ReceivedAppleHandoffPlace): AppRoute | undefined {
  const path = Known.safeParse(place).data?.path;

  if (!isAppPath(path)) return undefined;

  const route = routeOf(path);

  return route && offered.has(route.pattern) ? route : undefined;
}

// A route with this App's own handle for the Server wherever the route names one.
function hrefOn(route: AppRoute | undefined, serverHandle: string): Href {
  if (!route) return '/sessions';

  if (isSession(route))
    return sessionHref(
      route.id,
      serverHandle,
      route.params.get('request') ?? undefined,
    );

  const carried = carriedPath(route);

  const path =
    route.pattern === serverRoute
      ? carried.replace('[id]', encodeURIComponent(serverHandle))
      : carried;

  return isAppPath(path) ? path : '/sessions';
}

/*
 * What a place received by Apple Handoff does in this App. It only navigates: a route this App does not know, or one
 * that is never handed off, opens that Server's Sessions, and a Server the App does not hold is refused. User info
 * that does not read as a place is `undefined` here, and refused.
 */
export function appleHandoffOutcome(
  place: ReceivedAppleHandoffPlace | undefined,
  facts: ServerFacts,
): OpenLinkOutcome {
  if (!place) return malformed;

  const route = receivedRoute(place);

  return onHeldServer(place.serverId, facts, (serverHandle, lookedAt) => {
    const href = hrefOn(route, serverHandle);

    // A Session's page looks at the Server its route names itself.
    return lookedAt || (route && isSession(route))
      ? { status: 'open', href }
      : { status: 'look', serverId: serverHandle, href };
  });
}
