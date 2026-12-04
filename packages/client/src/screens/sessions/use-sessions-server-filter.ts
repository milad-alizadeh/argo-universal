import { useContext, useMemo, useState } from 'react';
import { useConnectionState } from '#features/connection';
import {
  type ServerStates,
  ServersContext,
  serverStateOf,
  useAppServerStates,
} from '#features/servers';
import type { SessionsServerFilter } from '#features/sessions';
import { ownServerName, useServerScope } from '#lib/product/server-scope';

function useTabConnectionStates(serverId: string): ServerStates {
  const states = useAppServerStates();
  const current = serverStateOf(useConnectionState());

  return useMemo(
    () => new Map(states).set(serverId, current),
    [states, serverId, current],
  );
}

export function useSessionsServerFilter(): SessionsServerFilter {
  const scope = useServerScope();
  const catalog = useContext(ServersContext)?.servers;
  const states = useTabConnectionStates(scope.id);
  const [picked, select] = useState<string>();

  const servers = useMemo(
    () =>
      (catalog ?? [scope]).map(({ id, name, serverDevice }) => ({
        id,
        name: serverDevice ? ownServerName : name,
      })),
    [catalog, scope],
  );

  /*
   * The tab picked, else the Server the App looks at: This computer's unless a Session on another Server moved it,
   * which remounts the list, so the list stays on the Server whose Session is open. A Server that goes away is not kept.
   */
  const selected =
    servers.find(({ id }) => id === picked)?.id ??
    servers.find(({ id }) => id === scope.id)?.id ??
    catalog?.find(({ serverDevice }) => serverDevice)?.id ??
    servers[0]?.id ??
    scope.id;

  return useMemo(
    () => ({ servers, states, selected, select }),
    [servers, states, selected],
  );
}
