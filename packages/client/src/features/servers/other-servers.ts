import {
  queryOptions,
  type UseQueryOptions,
  useQueries,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
} from 'react';
import type { OpenConnection } from '#features/connection';
import { serverKey } from '../../lib/product/server-key';
import type { AppServer } from './app-server';
import { ServerConnectionsContext } from './server-connections';
import { ServersContext } from './servers-context';

export interface ServerScopeProps {
  serverId: string;
  children?: ReactNode;
}

// AppProviders supplies the scope for connected screens that read several Servers.
export const ServerScopeContext =
  createContext<ComponentType<ServerScopeProps> | null>(null);

// How another Server is read, or none where nothing holds Servers, such as a story drawing one screen.
export const useServerScopeComponent =
  (): ComponentType<ServerScopeProps> | null => useContext(ServerScopeContext);

const noServers: readonly AppServer[] = [];

// Changes Server and navigates in the same action.
export function useLookAtForNavigation(): (
  serverId: string,
  go?: () => void,
) => void {
  const look = useContext(ServersContext)?.look;

  return useCallback(
    (id, go) => {
      look?.(id);
      go?.();
    },
    [look],
  );
}

// The Servers the App holds a Connection to besides the one it is looking at, in the App's own order.
export function useOtherServers(): readonly AppServer[] {
  const held = useContext(ServersContext);
  const connections = useContext(ServerConnectionsContext);

  return useMemo(
    () =>
      held?.servers.filter(
        ({ id }) => id !== held.lookingAt && connections.has(id),
      ) ?? noServers,
    [held, connections],
  );
}

type LinkId = { serverId: string };

type LinkIdResult = { data?: LinkId };

// The other Servers by the id each gives its Screen links, naming each by the App's own id for it.
const byLinkId = (
  others: readonly AppServer[],
  results: readonly LinkIdResult[],
): ReadonlyMap<string, string> =>
  new Map(
    results.flatMap(({ data }, index): [string, string][] => {
      const server = others[index];

      return data && server ? [[data.serverId, server.id]] : [];
    }),
  );

async function linkIdOf(
  connections: ReadonlyMap<string, OpenConnection>,
  serverId: string,
): Promise<{ serverId: string }> {
  const connection = connections.get(serverId);

  if (!connection) throw new Error('The App no longer holds this Server');

  return connection.client.navigation.server.query();
}

// A Server's id never changes, so each is asked once and kept.
const linkIdQuery = (
  server: AppServer,
  connections: ReadonlyMap<string, OpenConnection>,
): UseQueryOptions<LinkId> =>
  queryOptions({
    queryKey: serverKey(server.id, 'otherServerLinkId'),
    queryFn: () => linkIdOf(connections, server.id),
    staleTime: Number.POSITIVE_INFINITY,
  });

// The id a Server the App holds gives its Screen links, by the App's own id for it, once it has answered.
export function useServerIdOf(): (serverHandle: string) => string | undefined {
  const servers = useContext(ServersContext)?.servers ?? noServers;
  const connections = useContext(ServerConnectionsContext);

  const held = servers.filter(({ id }) => connections.has(id));

  const results = useQueries({
    queries: held.map((server) => linkIdQuery(server, connections)),
  });

  return (serverHandle) =>
    results[held.findIndex(({ id }) => id === serverHandle)]?.data?.serverId;
}

export interface OtherServerLinks {
  // By the id each other Server gives its Screen links; undefined until each has answered or failed to.
  known: ReadonlyMap<string, string> | undefined;
  resolved: ReadonlyMap<string, string>;
  // Asks every other Server that has not answered yet, for a link that has to be judged now.
  learn: () => Promise<ReadonlyMap<string, string>>;
}

/*
 * Asks each other Server the App holds for the id it gives its Screen links, which is not the key the App holds it
 * by, so a link for that Server opens it instead of being refused. Each is read over its own Connection.
 */
export function useOtherServersByLinkId(): OtherServerLinks {
  const others = useOtherServers();
  const connections = useContext(ServerConnectionsContext);
  const queryClient = useQueryClient();

  const queries = useMemo(
    () => others.map((server) => linkIdQuery(server, connections)),
    [others, connections],
  );

  const { known, resolved } = useQueries({
    queries,
    combine: useCallback(
      (results: readonly (LinkIdResult & { isPending: boolean })[]) => {
        const resolved = byLinkId(others, results);

        return {
          resolved,
          known: results.some(({ isPending }) => isPending)
            ? undefined
            : resolved,
        };
      },
      [others],
    ),
  });

  const learn = useCallback(async () => {
    const settled = await Promise.allSettled(
      queries.map((query) => queryClient.fetchQuery(query)),
    );

    return byLinkId(
      others,
      settled.map((result) => ({
        data: result.status === 'fulfilled' ? result.value : undefined,
      })),
    );
  }, [queries, queryClient, others]);

  return useMemo(() => ({ known, resolved, learn }), [known, resolved, learn]);
}
