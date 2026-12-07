import { productName } from '@repo/contracts/product-identity';
import { z } from 'zod';
import {
  sessionHref,
  sessionRoute,
} from '../../lib/product/navigation/session-href';
import {
  type AppleHandoffRoute,
  appleHandoffRouteOf,
  isPushedScreen,
  segmentsOf,
} from './apple-handoff-routes';
import {
  type HeldServers,
  onHeldServer,
  type OpenLinkOutcome,
} from './open-link-outcome';

// The shape of an Apple Handoff place, so a receiver can refuse one a later build wrote differently.
export const appleHandoffPlaceVersion = 1;

/*
 * The place an App is showing on one Server, as it travels to the person's other Apple Devices (ADR-0076). The
 * Server travels as the id its Screen links use, never as this App's handle for it.
 */
export const AppleHandoffPlace = z.strictObject({
  version: z.literal(appleHandoffPlaceVersion),
  serverId: z.string().min(1),
  path: z.string().startsWith('/'),
});

export type AppleHandoffPlace = z.infer<typeof AppleHandoffPlace>;

/*
 * Reads what a continued activity carried, where the system hands it over. A place a newer or older App wrote to
 * another format is no place this build knows, and the receiver refuses it rather than guessing.
 */
export const isAppleHandoffPlace = (
  carried: unknown,
): carried is AppleHandoffPlace => AppleHandoffPlace.safeParse(carried).success;

// A place written to a format this build does not know, which only a newer or older App sends.
const unreadable: OpenLinkOutcome = {
  status: 'refused',
  message: `That place is not one ${productName} can open.`,
};

// Nothing in a place is an address, so any base reads one as a path and its query.
const placeBase = 'app://place';

interface ShownRoute {
  // The path with its search params, the Server's handle taken out.
  path: string;
  pathname: string;
  // The handle a route carries for the Server it belongs to (ADR-0073), which names another Server on another Device.
  handle: string | undefined;
}

function readPath(path: string): ShownRoute {
  const url = new URL(path, placeBase);
  const handle = url.searchParams.get('server') ?? undefined;

  url.searchParams.delete('server');

  return {
    path: `${url.pathname}${url.search}`,
    pathname: url.pathname,
    handle,
  };
}

// A pushed Screen is drawn from memory, so the Screen under it is the place the App offers.
const shownRoute = (paths: readonly string[]): ShownRoute | undefined =>
  paths.map(readPath).findLast(({ pathname }) => !isPushedScreen(pathname));

const idForHandle = (
  handle: string,
  servers: HeldServers,
): string | undefined =>
  handle === servers.serverHandle
    ? servers.serverId
    : [...(servers.otherServers ?? [])].find(
        ([, held]) => held === handle,
      )?.[0];

// The Server the shown route belongs to: the one a route names by its handle, or the Looked-at Server.
const serverIdOf = (
  { handle }: ShownRoute,
  servers: HeldServers,
): string | undefined =>
  handle === undefined ? servers.serverId : idForHandle(handle, servers);

export interface AppleHandoffOffer {
  // The paths the App has on its stack, the shown one last.
  paths: readonly string[];
  servers: HeldServers;
}

// The place the App offers for what it is showing, or nothing when the shown route never travels.
export function appleHandoffPlaceOffered({
  paths,
  servers,
}: AppleHandoffOffer): AppleHandoffPlace | undefined {
  const shown = shownRoute(paths);

  if (shown === undefined) return undefined;

  if (appleHandoffRouteOf(shown.pathname).kind !== 'offered') return undefined;
  const serverId = serverIdOf(shown, servers);

  if (serverId === undefined) return undefined;

  return { version: appleHandoffPlaceVersion, serverId, path: shown.path };
}

// A route this build does not offer, unknown or one that never travels, lands on that Server's Sessions instead.
const sessionsPath = '/sessions';

const sessionIdOf = (
  route: AppleHandoffRoute,
  pathname: string,
): string | undefined =>
  route.kind === 'offered' && route.route === sessionRoute
    ? segmentsOf(pathname).at(-1)
    : undefined;

/*
 * Where a place opens in this App, on the Server whose handle here is `handle`. A Session route carries that handle
 * itself, so it opens without the App looking at the Server first, as a Screen link for a Session does.
 */
function opened(
  shown: ShownRoute,
  handle: string,
  lookedAt: boolean,
): OpenLinkOutcome {
  const route = appleHandoffRouteOf(shown.pathname);
  const sessionId = sessionIdOf(route, shown.pathname);

  if (sessionId !== undefined)
    return { status: 'open', href: sessionHref(sessionId, handle) };
  const href = route.kind === 'offered' ? shown.path : sessionsPath;

  return lookedAt
    ? { status: 'open', href }
    : { status: 'look', serverId: handle, href };
}

/*
 * Where a received Apple Handoff place takes this App: the route it names on the Server it belongs to, that Server
 * looked at first when the App holds it as another Server, or a refusal (ADR-0076).
 */
export function appleHandoffPlaceOutcome(
  place: AppleHandoffPlace | undefined,
  servers: HeldServers,
): OpenLinkOutcome {
  if (place === undefined) return unreadable;
  const shown = readPath(place.path);

  return onHeldServer(place.serverId, servers, (handle, lookedAt) =>
    opened(shown, handle, lookedAt),
  );
}
