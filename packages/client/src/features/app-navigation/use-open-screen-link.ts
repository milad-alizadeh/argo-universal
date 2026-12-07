import type { AppleHandoffUserInfo } from '@repo/contracts';
import type { ScreenDestination } from '@repo/contracts/navigation';
import { productName } from '@repo/contracts/product-identity';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useTRPC } from '#features/connection';
import {
  type OtherServerLinks,
  useLookAtForNavigation,
  useOtherServersByLinkId,
} from '#features/servers';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import {
  appleHandoffOutcome,
  ReceivedAppleHandoffPlace,
} from './apple-handoff-place';
import {
  destinationOutcome,
  type OpenLinkOutcome,
  openLinkOutcome,
  type ServerFacts,
} from './open-link-outcome';

type Navigate = ReturnType<typeof useNavigate>;

type Queries = {
  serverHandle: string;
  client: ReturnType<typeof useQueryClient>;
  trpc: ReturnType<typeof useTRPC>;
  learnOtherServers: OtherServerLinks['learn'];
};

type Moves = {
  navigate: Navigate;
  lookAt: ReturnType<typeof useLookAtForNavigation>;
};

const notOpened = `${productName} could not open that link.`;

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

// A Server that cannot be read leaves the App where it is.
async function resolved(
  outcome: Promise<OpenLinkOutcome>,
): Promise<OpenLinkOutcome> {
  try {
    return await outcome;
  } catch {
    return { status: 'loading' };
  }
}

function present(outcome: OpenLinkOutcome, { navigate, lookAt }: Moves): void {
  if (outcome.status === 'open') return navigate(outcome.href);

  // A link for another Server the App holds opens through the `/open` route once the App looks at that Server.
  if (outcome.status === 'look') {
    const { href } = outcome;

    return lookAt(outcome.serverId, () => navigate(href));
  }

  showToast({
    tone: 'danger',
    title: 'Link not opened',
    message: outcome.status === 'refused' ? outcome.message : notOpened,
  });
}

// Resolves what the system handed over against the Server looked at and the others held, then shows the outcome.
function useOpenHandedOver<Handed>(
  outcomeOf: (handed: Handed, queries: Queries) => Promise<OpenLinkOutcome>,
): (handed: Handed) => Promise<void> {
  const client = useQueryClient();
  const serverHandle = useServerScope().id;
  const trpc = useTRPC();
  const navigate = useStableNavigate();
  const lookAt = useLookAtForNavigation();
  const learnOtherServers = useOtherServersByLinkId().learn;

  return useCallback(
    async (handed) => {
      const queries = { client, trpc, learnOtherServers, serverHandle };

      present(await resolved(outcomeOf(handed, queries)), { navigate, lookAt });
    },
    [
      outcomeOf,
      client,
      trpc,
      learnOtherServers,
      navigate,
      lookAt,
      serverHandle,
    ],
  );
}

/*
 * Opens a Screen link in the running App through the one resolver the `/open` route uses, with the Server's id and
 * Projects read first. A link for another Server the App holds moves the App there; a refusal is a toast and
 * navigates nowhere.
 */
export const useOpenScreenLink = (): ((link: string) => Promise<void>) =>
  useOpenHandedOver(linkOutcome);

const placeOutcome = async (
  userInfo: AppleHandoffUserInfo,
  queries: Queries,
): Promise<OpenLinkOutcome> =>
  appleHandoffOutcome(
    ReceivedAppleHandoffPlace.safeParse(userInfo).data,
    await serverFacts(queries),
  );

// Opens a place continued by Apple Handoff, from the user info its activity carried; refused the same way as a link.
export const useOpenAppleHandoffPlace = (): ((
  userInfo: AppleHandoffUserInfo,
) => Promise<void>) => useOpenHandedOver(placeOutcome);

// An app.open request is already a typed destination from this scope's Server.
export function useOpenServerDestination(
  navigate: Navigate,
): (destination: ScreenDestination) => Promise<void> {
  const client = useQueryClient();
  const trpc = useTRPC();
  const { id: serverHandle } = useServerScope();
  const lookAt = useLookAtForNavigation();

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
      lookAt(serverHandle);
    }

    present(outcome, { navigate, lookAt });
  };
}
