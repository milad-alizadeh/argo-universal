import {
  parseScreenLink,
  type ScreenDestination,
  screenLinkPath,
  type ScreenLinkParse,
} from '@repo/contracts/navigation';
import { productName } from '@repo/contracts/product-identity';
import type { Href } from 'expo-router';
import { sessionHref } from '../../lib/product/navigation/session-href';

export type OpenLinkOutcome =
  | { status: 'loading' }
  | { status: 'open'; href: Href }
  // The link is for another Server the App holds: looking at it lets that Server's screens open the link at `href`.
  | { status: 'look'; serverId: string; href: Href }
  | { status: 'refused'; message: string };

/*
 * The Servers the App holds, as every place for one Server is judged against: the one it is looking at, and the
 * others by the id each gives its links.
 */
export type HeldServers = Pick<
  OpenLinkFacts,
  'otherServers' | 'serverHandle' | 'serverId'
>;

export interface OpenLinkFacts {
  // The Screen link as the system hands it over (`argo://open/...`) or as the App's `/open` path.
  link: string;
  // The link carried a query the route has no use for.
  stray: boolean;
  // The connected Server's handle in this App.
  serverHandle: string;
  // The connected Server's id, once it has answered.
  serverId: string | undefined;
  // The connected Server's Projects, once they have arrived.
  projects: readonly { id: string; name: string }[] | undefined;
  /*
   * The other Servers the App holds, by the id each gives its links, naming each by the App's own id for it; undefined
   * until each has answered or failed to.
   */
  otherServers: ReadonlyMap<string, string> | undefined;
}

const refused = (message: string): OpenLinkOutcome => ({
  status: 'refused',
  message,
});

const loading: OpenLinkOutcome = { status: 'loading' };

const malformed = refused(`That link is not one ${productName} can open.`);

const open = (href: Href): OpenLinkOutcome => ({ status: 'open', href });

type Destination<Screen extends ScreenDestination['screen']> = Extract<
  ScreenDestination,
  { screen: Screen }
>;

const listHrefs = {
  sessions: '/sessions',
  agents: '/settings/agents',
  settings: '/settings',
} satisfies Record<string, Href>;

const pluginHref = ({ pluginId, navId, page }: Destination<'plugin'>): Href =>
  `/plugins/${[pluginId, navId, ...page].map(encodeURIComponent).join('/')}`;

type Projects = NonNullable<OpenLinkFacts['projects']>;

function foundProject(projectId: string, projects: Projects): OpenLinkOutcome {
  const project = projects.find(({ id }) => id === projectId);

  return project
    ? open({
        pathname: '/settings/projects/[name]',
        params: { name: project.name, projectId },
      })
    : refused('That Project is not on this Server.');
}

const projectOutcome = (
  projectId: string,
  projects: Projects | undefined,
): OpenLinkOutcome => (projects ? foundProject(projectId, projects) : loading);

export function destinationOutcome(
  destination: ScreenDestination,
  { projects, serverHandle }: Pick<OpenLinkFacts, 'projects' | 'serverHandle'>,
): OpenLinkOutcome {
  if (destination.screen === 'project')
    return projectOutcome(destination.projectId, projects);

  if (destination.screen === 'plugin') return open(pluginHref(destination));

  if (destination.screen === 'session')
    return open(sessionHref(destination.sessionId, serverHandle));

  return open(listHrefs[destination.screen]);
}

// What a place for a Server the App does not hold is refused with, wherever the place came from.
export const notThisServerMessage = 'That link is for another Server.';

/*
 * The handle the App holds one Server by, handed to `found` with whether it is the Server the App is looking at:
 * the one shared answer for a place that names a Server by its id, be it a Screen link or an Apple Handoff place.
 */
export function onHeldServer(
  serverId: string,
  servers: HeldServers,
  found: (handle: string, lookedAt: boolean) => OpenLinkOutcome,
): OpenLinkOutcome {
  if (servers.serverId === undefined) return loading;

  if (serverId === servers.serverId) return found(servers.serverHandle, true);

  if (servers.otherServers === undefined) return loading;

  const other = servers.otherServers.get(serverId);

  return other === undefined
    ? refused(notThisServerMessage)
    : found(other, false);
}

type ReadLink = Extract<ScreenLinkParse, { ok: true }>;

function onOtherServer(link: ReadLink, handle: string): OpenLinkOutcome {
  if (link.destination.screen === 'session')
    return open(sessionHref(link.destination.sessionId, handle));

  return {
    status: 'look',
    serverId: handle,
    href: screenLinkPath(link.serverId, link.destination),
  };
}

const forThisServer = (link: ReadLink, facts: OpenLinkFacts): OpenLinkOutcome =>
  onHeldServer(link.serverId, facts, (handle, lookedAt) =>
    lookedAt
      ? destinationOutcome(link.destination, facts)
      : onOtherServer(link, handle),
  );

// The `/open` route's catch-all segments as the path they name.
export const openRoutePath = (segments: readonly string[]): string =>
  `/open/${segments.map(encodeURIComponent).join('/')}`;

const linkOf = ({ link, stray }: OpenLinkFacts): ScreenLinkParse =>
  stray
    ? { ok: false, reason: 'A query is no part of a Screen link' }
    : parseScreenLink(link);

/*
 * What a Screen link does in this App: the Expo route it opens, or why it is refused. The one resolver every
 * platform's `argo://` link and the web `/open` entry go through. A link only navigates. A link for another Server
 * the App holds moves the App to that Server (ADR-0022); one for a Server it does not hold is refused. Neither is
 * ever resolved against this one.
 */
export function openLinkOutcome(facts: OpenLinkFacts): OpenLinkOutcome {
  const link = linkOf(facts);

  return link.ok ? forThisServer(link, facts) : malformed;
}
