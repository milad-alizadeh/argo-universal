import { createContext, useContext } from 'react';
import type { KnownServer } from '#features/connection';
import type { AppServer } from './app-server';
import { showsServer } from './servers-store';

export interface AppServers {
  servers: readonly AppServer[];
  lookingAt: string;
  look: (id: string) => void;
  add: (server: KnownServer) => void;
  remove: (id: string) => void;
}

export const ServersContext = createContext<AppServers | null>(null);

// The App's list of Servers and the one it is showing, from AppProviders.
export function useAppServers(): AppServers {
  const servers = useContext(ServersContext);

  if (!servers) throw new Error('useAppServers needs AppProviders');

  return servers;
}

export const useShowsServer = (): boolean => {
  const { servers, lookingAt } = useAppServers();

  return showsServer(servers, lookingAt);
};

// The Server on this Device, where it runs one: the desktop and web Apps do, a phone does not. None outside AppProviders, as in a story.
export const useOwnServerId = (): string | undefined =>
  useContext(ServersContext)?.servers.find(({ serverDevice }) => serverDevice)
    ?.id;
