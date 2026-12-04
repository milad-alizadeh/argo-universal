import { useContext, useMemo } from 'react';
import {
  ServerConnectionsContext,
  startServerOptions,
  useAppServers,
} from '#features/servers';
import { newSessionHref } from '#lib/product/navigation/navigation';
import type { NewSessionWiring } from './new-session-wiring';

export function useStartServers(
  navigate: NewSessionWiring['navigate'],
): NewSessionWiring['servers'] {
  const { servers, lookingAt, look } = useAppServers();
  const connections = useContext(ServerConnectionsContext);

  return useMemo(
    () => ({
      servers: startServerOptions({
        servers,
        lookingAt,
        connectedIds: new Set(connections.keys()),
      }),
      serverId: lookingAt,
      // The App remounts on the chosen Server, so its own Projects and Agents load and the Session starts there.
      onServerChange: (chosen: string): void => {
        look(chosen, {
          keepPage: true,
          open: () => navigate(newSessionHref()),
        });
      },
    }),
    [servers, lookingAt, connections, look, navigate],
  );
}
