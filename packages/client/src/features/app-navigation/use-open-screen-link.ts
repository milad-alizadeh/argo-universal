import type { AppleHandoffUserInfo } from '@repo/contracts';
import type { ScreenDestination } from '@repo/contracts/navigation';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTRPC } from '#features/connection';
import {
  type OtherServerLinks,
  useLookAtForNavigation,
  useOtherServersByLinkId,
  useReadServerId,
} from '#features/servers';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import {
  destinationOutcome,
  type OpenLinkOutcome,
  openLinkOutcome,
  type ServerFacts,
} from './open-link-outcome';
import {
  type Moves,
  openContinuedPlace,
  present,
  resolved,
} from './open-outcome';

type Navigate = ReturnType<typeof useNavigate>;

type Queries = {
  serverHandle: string;
  client: ReturnType<typeof useQueryClient>;
  trpc: ReturnType<typeof useTRPC>;
  learnOtherServers: OtherServerLinks['learn'];
  readServerId: ReturnType<typeof useReadServerId>;
};

// A function that stays the same while it always calls the latest `navigate`.
function useStableNavigate(): Navigate {
  const navigate = useNavigate();
  const latest = useRef(navigate);

  useEffect(() => {
    latest.current = navigate;
  }, [navigate]);

  return useCallback<Navigate>((href) => latest.current(href), []);
}

async function serverFacts({
  client,
  trpc,
  learnOtherServers,
  serverHandle,
}: Queries): Promise<ServerFacts> {
  const [server, otherServers] = await Promise.all([
    client.fetchQuery(trpc.navigation.server.queryOptions()),
    learnOtherServers(),
  ]);

  return { serverId: server.serverId, serverHandle, otherServers };
}

// A place arrives as the App returns, so it asks for the Server's id only if none is kept.
async function placeFacts({
  readServerId,
  learnOtherServers,
  serverHandle,
}: Queries): Promise<ServerFacts> {
  const [server, otherServers] = await Promise.all([
    readServerId(serverHandle),
    learnOtherServers(),
  ]);

  return { serverId: server.serverId, serverHandle, otherServers };
}

async function linkOutcome(
  link: string,
  queries: Queries,
): Promise<OpenLinkOutcome> {
  const { client, trpc } = queries;

  const [facts, projects] = await Promise.all([
    serverFacts(queries),
    client.fetchQuery(trpc.project.list.queryOptions()),
  ]);

  return openLinkOutcome({ ...facts, link, stray: false, projects });
}

export const showRefusal: Moves['refuse'] = (message) =>
  showToast({ tone: 'danger', title: 'Link not opened', message });

function useMoves(navigate: Navigate): Moves {
  const lookAt = useLookAtForNavigation();

  return useMemo(
    () => ({
      navigate: (href) => navigate(href),
      lookAt,
      refuse: showRefusal,
    }),
    [navigate, lookAt],
  );
}

// Opens what the system handed over, read against the Server looked at and the others held.
function useOpenHandedOver<Handed>(
  openHanded: (handed: Handed, queries: Queries, moves: Moves) => Promise<void>,
): (handed: Handed) => Promise<void> {
  const client = useQueryClient();
  const serverHandle = useServerScope().id;
  const trpc = useTRPC();
  const moves = useMoves(useStableNavigate());
  const learnOtherServers = useOtherServersByLinkId().learn;
  const readServerId = useReadServerId();

  return useCallback(
    (handed) =>
      openHanded(
        handed,
        { client, trpc, learnOtherServers, readServerId, serverHandle },
        moves,
      ),
    [
      openHanded,
      client,
      trpc,
      learnOtherServers,
      readServerId,
      moves,
      serverHandle,
    ],
  );
}

const openLink = async (
  link: string,
  queries: Queries,
  moves: Moves,
): Promise<void> => present(await resolved(linkOutcome(link, queries)), moves);

/*
 * Opens a Screen link in the running App through the one resolver the `/open` route uses, with the Server's id and
 * Projects read first. A link for another Server the App holds moves the App there; a refusal is a toast and
 * navigates nowhere.
 */
export const useOpenScreenLink = (): ((link: string) => Promise<void>) =>
  useOpenHandedOver(openLink);

const openPlace = (
  userInfo: AppleHandoffUserInfo,
  queries: Queries,
  moves: Moves,
): Promise<void> =>
  openContinuedPlace(userInfo, () => placeFacts(queries), moves);

export const useOpenAppleHandoffPlace = (): ((
  userInfo: AppleHandoffUserInfo,
) => Promise<void>) => useOpenHandedOver(openPlace);

// An app.open request is already a typed destination from this scope's Server.
export function useOpenServerDestination(
  navigate: Navigate,
): (destination: ScreenDestination) => Promise<void> {
  const client = useQueryClient();
  const trpc = useTRPC();
  const { id: serverHandle } = useServerScope();
  const moves = useMoves(navigate);

  return async (destination) => {
    const projects =
      destination.screen === 'project'
        ? await client
            .fetchQuery(
              trpc.project.list.queryOptions(undefined, {
                networkMode: 'always',
              }),
            )
            .catch(() => null)
        : null;

    const outcome = destinationOutcome(destination, {
      projects: projects ?? undefined,
      serverHandle,
    });

    if (outcome.status === 'open' && destination.screen !== 'session') {
      moves.lookAt(serverHandle);
    }

    present(outcome, moves);
  };
}
