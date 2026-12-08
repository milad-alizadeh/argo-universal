import {
  type QueryClient,
  queryOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { serverKey } from '../../lib/product/server-key';

export type LinkId = { serverId: string };

// What reading the id needs of a Server's Connection.
export type LinkIdConnections = ReadonlyMap<
  string,
  { client: { navigation: { server: { query: () => Promise<LinkId> } } } }
>;

async function linkIdOf(
  connections: LinkIdConnections,
  serverId: string,
): Promise<LinkId> {
  const connection = connections.get(serverId);

  if (!connection) throw new Error('The App no longer holds this Server');

  return connection.client.navigation.server.query();
}

// A Server's id never changes, so each is asked once and kept.
export const linkIdQuery = (
  serverId: string,
  connections: LinkIdConnections,
): UseQueryOptions<LinkId> =>
  queryOptions({
    queryKey: serverKey(serverId, 'otherServerLinkId'),
    queryFn: () => linkIdOf(connections, serverId),
    staleTime: Number.POSITIVE_INFINITY,
  });

// The kept id asks nothing of a Connection, which a return to the App can find dead.
export const readKeptServerId = (
  queryClient: QueryClient,
  serverId: string,
  connections: LinkIdConnections,
): Promise<LinkId> =>
  queryClient.fetchQuery(linkIdQuery(serverId, connections));
