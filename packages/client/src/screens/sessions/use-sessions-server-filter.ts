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
  const [selected, select] = useState<string | null>(null);

  const servers = useMemo(
    () =>
      (catalog ?? [scope]).map(({ id, name, serverDevice }) => ({
        id,
        name: serverDevice ? ownServerName : name,
      })),
    [catalog, scope],
  );

  if (
    selected !== null &&
    (servers.length < 2 || !servers.some(({ id }) => id === selected))
  ) {
    select(null);
  }

  return useMemo(
    () => ({ servers, states, selected, select }),
    [servers, states, selected],
  );
}
