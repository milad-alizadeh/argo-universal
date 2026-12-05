import { useQueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { useContext } from 'react';
import { ConnectionContext, TRPCProvider } from '#features/connection';
import { FullToolOutputProvider } from '#features/feed';
import {
  ServerConnectionsContext,
  type ServerScopeProps,
  useAppServers,
} from '#features/servers';
import { ServerScopeProvider } from '#lib/product/server-scope';
import { ServerUrls } from './server-urls';

export function ServerScope({
  serverId,
  children,
}: ServerScopeProps): React.JSX.Element | null {
  const queryClient = useQueryClient();
  const { servers } = useAppServers();
  const connection = useContext(ServerConnectionsContext).get(serverId);
  const server = servers.find(({ id }) => id === serverId);

  if (!server || !connection) return null;

  return (
    <TRPCProvider
      trpcClient={connection.client}
      queryClient={queryClient}
      keyPrefix={serverId}
    >
      <ServerScopeProvider server={server}>
        <ConnectionContext.Provider value={connection.connection}>
          <ServerUrls server={server} read={connection.fetch}>
            <FullToolOutputProvider>{children}</FullToolOutputProvider>
          </ServerUrls>
        </ConnectionContext.Provider>
      </ServerScopeProvider>
    </TRPCProvider>
  );
}
