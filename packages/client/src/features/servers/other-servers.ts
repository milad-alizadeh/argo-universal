import { useQueries } from '@tanstack/react-query';
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
  useMemo,
} from 'react';
import type { OpenConnection } from '#features/connection';
import type { AppServer } from './app-server';
import { ServerConnectionsContext } from './server-connections';
import { ServersContext } from './servers-context';

export interface AnotherServerProps {
  serverId: string;
  children: ReactNode;
}

/*
 * Reads one more Server the App holds, beside the one it is looking at: its children query that Server through its own
 * Connection and a query client of its own (ADR-0022). AppProviders gives it, since only it builds a Server's client.
 */
export const AnotherServerContext =
  createContext<ComponentType<AnotherServerProps> | null>(null);

// How another Server is read, or none where nothing holds Servers, such as a story drawing one screen.
export const useAnotherServer = (): ComponentType<AnotherServerProps> | null =>
  useContext(AnotherServerContext);

const noServers: readonly AppServer[] = [];

const lookNowhere = (): void => {};

// Moves the App to another Server it holds, so the screens read that Server; nothing where no Servers are held.
export const useLookAt = (): ((serverId: string) => void) =>
  useContext(ServersContext)?.look ?? lookNowhere;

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

type LinkIdResult = { data?: { serverId: string } };

// The other Servers by the id each gives its Screen links, naming each by the App's own id for it.
const byLinkId =
  (others: readonly AppServer[]) =>
  (results: readonly LinkIdResult[]): ReadonlyMap<string, string> =>
    new Map(
      results.flatMap(({ data }, index): [string, string][] => {
        const server = others[index];

        return data && server ? [[data.serverId, server.id]] : [];
      }),
    );

/*
 * Asks each other Server the App holds for the id it gives its Screen links, which is not the key the App holds it
 * by, so a link for that Server opens it instead of being refused. Each is read over its own Connection and kept,
 * since a Server's id never changes.
 */
export function useOtherServersByLinkId(): ReadonlyMap<string, string> {
  const others = useOtherServers();
  const connections = useContext(ServerConnectionsContext);

  return useQueries({
    queries: others.map((server) => ({
      queryKey: ['otherServerLinkId', server.id],
      queryFn: () => linkIdOf(connections, server.id),
      staleTime: Number.POSITIVE_INFINITY,
    })),
    combine: useMemo(() => byLinkId(others), [others]),
  });
}

async function linkIdOf(
  connections: ReadonlyMap<string, OpenConnection>,
  serverId: string,
): Promise<{ serverId: string }> {
  const connection = connections.get(serverId);

  if (!connection) throw new Error('The App no longer holds this Server');

  return connection.client.navigation.server.query();
}
