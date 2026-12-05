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
  destinationOutcome,
  type OpenLinkOutcome,
  openLinkOutcome,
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

async function settled(
  link: string,
  { client, trpc, learnOtherServers, serverHandle }: Queries,
): Promise<OpenLinkOutcome> {
  const [server, projects, others] = await Promise.all([
    client.fetchQuery(trpc.navigation.server.queryOptions()),
    client.fetchQuery(trpc.project.list.queryOptions()),
    learnOtherServers(),
  ]);

  return openLinkOutcome({
    link,
    stray: false,
    serverId: server.serverId,
    serverHandle,
    projects,
    otherServers: others,
  });
}

async function resolved(
  link: string,
  queries: Queries,
): Promise<OpenLinkOutcome> {
  try {
    return await settled(link, queries);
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

/*
 * Opens a Screen link in the running App through the one resolver the `/open` route uses, with the Server's id and
 * Projects read first. A link for another Server the App holds moves the App there; a refusal is a toast and
 * navigates nowhere.
 */
export function useOpenScreenLink(): (link: string) => Promise<void> {
  const client = useQueryClient();
  const serverHandle = useServerScope().id;
  const trpc = useTRPC();
  const navigate = useStableNavigate();
  const lookAt = useLookAtForNavigation();
  const learnOtherServers = useOtherServersByLinkId().learn;

  return useCallback(
    async (link) =>
      present(
        await resolved(link, { client, trpc, learnOtherServers, serverHandle }),
        {
          navigate,
          lookAt,
        },
      ),
    [client, trpc, learnOtherServers, navigate, lookAt, serverHandle],
  );
}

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
