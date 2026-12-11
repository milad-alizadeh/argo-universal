import { useContext, useMemo } from 'react';
import {
  ServerConnectionsContext,
  startServerOptions,
  useAppServers,
} from '#features/servers';
import type { NewSessionWiring } from './new-session-wiring';

export function useStartServers(): NewSessionWiring['servers'] {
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
      onServerChange: look,
    }),
    [servers, lookingAt, connections, look],
  );
}
