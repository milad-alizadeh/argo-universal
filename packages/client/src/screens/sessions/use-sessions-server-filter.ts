import { useContext, useMemo, useState } from 'react';
import { useConnectionState } from '#features/connection';
import {
  type SessionAttention,
  useServerAttention,
} from '#features/notifications';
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

// A tab marks its Server while that Server counts any Session for this list: every one for Sessions, task Sessions for Scheduled.
export function useSessionsServerFilter(
  count: keyof SessionAttention = 'attention',
): SessionsServerFilter {
  const scope = useServerScope();
  const catalog = useContext(ServersContext)?.servers;
  const states = useTabConnectionStates(scope.id);
  const attention = useServerAttention();
  const [tab, setTab] = useState({ scope: scope.id, picked: scope.id });

  // A local tab choice lasts until navigation changes the Frame's Server.
  if (tab.scope !== scope.id) setTab({ scope: scope.id, picked: scope.id });

  const servers = useMemo(
    () =>
      (catalog ?? [scope]).map(({ id, name, serverDevice }) => ({
        id,
        name: serverDevice ? ownServerName : name,
        needsAttention: (attention.get(id)?.[count] ?? 0) > 0,
      })),
    [attention, catalog, scope, count],
  );

  const picked = tab.scope === scope.id ? tab.picked : scope.id;

  const selected =
    servers.find(({ id }) => id === picked)?.id ??
    servers.find(({ id }) => id === scope.id)?.id ??
    catalog?.find(({ serverDevice }) => serverDevice)?.id ??
    servers[0]?.id ??
    scope.id;

  return useMemo(
    () => ({
      servers,
      states,
      selected,
      select: (picked: string) => setTab({ scope: scope.id, picked }),
    }),
    [servers, states, selected, scope.id],
  );
}
