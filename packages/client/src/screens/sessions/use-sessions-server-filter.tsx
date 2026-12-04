import { type ReactElement, useContext, useMemo, useState } from 'react';
import { useConnectionState } from '#features/connection';
import {
  type ServerStates,
  ServersContext,
  serverStateOf,
  useAppServerStates,
} from '#features/servers';
import { SessionsServerTabs } from '#features/sessions';
import { useServerScope } from '#lib/product/server-scope';

function useTabConnectionStates(serverId: string): ServerStates {
  const states = useAppServerStates();
  const current = serverStateOf(useConnectionState());

  return useMemo(
    () => new Map(states).set(serverId, current),
    [states, serverId, current],
  );
}

interface SessionsServerFilter {
  selected: string | null;
  header: ReactElement;
}

export function useSessionsServerFilter(): SessionsServerFilter {
  const scope = useServerScope();
  const catalog = useContext(ServersContext)?.servers;
  const states = useTabConnectionStates(scope.id);
  const [selected, select] = useState<string | null>(null);

  const servers = useMemo(
    () => (catalog ?? [scope]).filter((server) => !server.serverDevice),
    [catalog, scope],
  );

  if (selected !== null && !servers.some(({ id }) => id === selected)) {
    select(null);
  }

  const header = useMemo(
    () => (
      <SessionsServerTabs
        {...{ servers, states, selected }}
        onSelect={select}
      />
    ),
    [servers, states, selected],
  );

  return { selected, header };
}
