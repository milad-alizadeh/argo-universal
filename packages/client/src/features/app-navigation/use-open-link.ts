import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTRPC } from '#features/connection';
import {
  useLookAtForNavigation,
  useOtherServersByLinkId,
} from '#features/servers';
import { useProjects } from '#features/settings';
import { useServerScope } from '#lib/product/server-scope';
import {
  type OpenLinkOutcome,
  openLinkOutcome,
  openRoutePath,
} from './open-link-outcome';

type LandingOutcome = Exclude<OpenLinkOutcome, { status: 'look' }>;

const waiting: LandingOutcome = { status: 'loading' };

/*
 * What the `/open` route does with its link, once the Server has said which one it is and listed its Projects. A
 * link for another Server the App holds moves the App to that Server, and the route, still showing, opens it there.
 */
export function useOpenLink(
  segments: readonly string[],
  stray: boolean,
): LandingOutcome {
  const server = useQuery(useTRPC().navigation.server.queryOptions());
  const lookAt = useLookAtForNavigation();

  const outcome = openLinkOutcome({
    link: openRoutePath(segments),
    stray,
    serverId: server.data?.serverId,
    serverHandle: useServerScope().id,
    projects: useProjects().data,
    otherServers: useOtherServersByLinkId().known,
  });

  const lookingFor = outcome.status === 'look' ? outcome.serverId : undefined;

  useEffect(() => {
    // The route stays shown across the switch and opens the link on the Server's own screens.
    if (lookingFor !== undefined) lookAt(lookingFor);
  }, [lookingFor, lookAt]);

  return outcome.status === 'look' ? waiting : outcome;
}
