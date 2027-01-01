import type { WellKnownMcpServerRow } from '@repo/contracts/operations';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import type { McpServerListItem, McpServersLoad } from './mcp-server-list-view';

// How often a page asks again while a browser sign-in is waiting, which may end on another Device.
const waitingPollMs = 2000;

interface WellKnownMcpServers {
  data: WellKnownMcpServerRow[] | undefined;
  error: unknown;
}

export function useWellKnownMcpServers(): WellKnownMcpServers {
  return useQuery({
    ...useTRPC().mcp.listWellKnown.queryOptions(),
    refetchInterval: ({ state }) =>
      state.data?.some(({ connecting }) => connecting) === true &&
      waitingPollMs,
  });
}

export function useMcpServersLoad(): McpServersLoad {
  const { data, error } = useWellKnownMcpServers();

  if (data) return { status: 'loaded', servers: data.map(toListItem) };

  return error ? { status: 'error' } : { status: 'loading' };
}

const toListItem = (row: WellKnownMcpServerRow): McpServerListItem => ({
  id: row.id,
  name: row.name,
  state: stateOf(row),
});

function stateOf({ connecting, signIn }: WellKnownMcpServerRow): string {
  if (connecting) return 'Connecting…';

  if (!signIn?.connected) return 'Not connected';

  return signIn.accountName ?? 'Connected';
}
