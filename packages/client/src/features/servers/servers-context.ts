import { createContext, useContext } from 'react';
import type { KnownServer } from '#features/connection';
import type { AppServer } from './app-server';
import { showsServer } from './servers-store';

export interface AppServers {
  servers: readonly AppServer[];
  lookingAt: string;
  /*
   * `open` runs once the Server's screens are mounted, at once when the App already looks at it: a navigation to a
   * page on that Server goes there, since the screens a switch replaces would drop it. It keeps the page, as `keepPage`.
   */
  look: (
    id: string,
    options?: { keepPage?: boolean; open?: () => void },
  ) => void;
  add: (server: KnownServer) => void;
  remove: (id: string, onSameServer?: () => void) => void;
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
