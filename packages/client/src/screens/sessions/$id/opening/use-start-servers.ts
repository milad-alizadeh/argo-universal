import { useContext, useMemo } from 'react';
import {
  chooseStartServer,
  ServerConnectionsContext,
  startServerOptions,
  useAppServers,
} from '#features/servers';
import { newSessionHref } from '#lib/product/navigation/navigation';
import type { NewSessionWiring } from './new-session-wiring';

// The Servers New Session can start on, and the choice of another: the App looks at it and New Session opens there.
export function useStartServers(
  navigate: NewSessionWiring['navigate'],
): NewSessionWiring['servers'] {
  const { servers, lookingAt, look } = useAppServers();
  const held = useContext(ServerConnectionsContext);

  return useMemo(
    () => ({
      servers: startServerOptions({
        servers,
        lookingAt,
        held: new Set(held.keys()),
      }),
      serverId: lookingAt,
      onServerChange: (chosen: string): void => {
        const choice = chooseStartServer(chosen, lookingAt);

        if (!choice) return;
        look(choice.look);
        navigate(newSessionHref());
      },
    }),
    [servers, lookingAt, held, look, navigate],
  );
}
