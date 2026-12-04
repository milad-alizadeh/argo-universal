import { useNavigation } from 'expo-router';
import { useContext, useMemo } from 'react';
import {
  ServerConnectionsContext,
  startServerOptions,
  useAppServers,
  useLookAtForNavigation,
} from '#features/servers';
import type { NewSessionWiring } from './new-session-wiring';

export function useStartServers(
  projectId: string | undefined,
  draft: string | undefined,
): NewSessionWiring['servers'] {
  const { servers, lookingAt } = useAppServers();
  const look = useLookAtForNavigation();
  const navigation = useNavigation();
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
      onServerChange: (id) => {
        if (projectId !== undefined || draft !== undefined)
          navigation.setParams({ projectId: undefined, draft: undefined });

        look(id);
      },
    }),
    [servers, lookingAt, connections, look, navigation, projectId, draft],
  );
}
