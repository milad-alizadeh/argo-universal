import type { AgentServer } from '@repo/contracts';
import type {
  McpRevocation,
  WellKnownMcpServerRow,
} from '@repo/contracts/operations';
import { errorToast } from '@repo/kit/error-toast';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { loadedAgents, useInstalledAgents } from '#features/agents';
import { useTRPC } from '#features/connection';
import { useWellKnownMcpServers } from '../use-mcp-servers';
import type {
  McpServerState,
  McpServerDetailLoad,
} from './mcp-server-detail-view';

export interface McpServerDetail {
  server: McpServerDetailLoad;
  revocation?: McpRevocation;
  connect: () => void;
  cancel: () => void;
  disconnect: () => void;
}

// One MCP server as the Server has it, and what the person can do to it. Each failure shows one toast.
export function useMcpServerDetail(serverId: string): McpServerDetail {
  const { data, error } = useWellKnownMcpServers();
  const row = data?.find(({ id }) => id === serverId);
  const signIn = useSignIn(serverId);
  const disconnect = useDisconnect();
  const agents = loadedAgents(useInstalledAgents());

  return {
    server: data
      ? toServerLoad(row, signIn.waiting, agents)
      : { status: error ? 'error' : 'loading' },
    revocation: disconnect.revocation,
    connect: () => {
      disconnect.forget();
      signIn.connect();
    },
    cancel: signIn.cancel,
    disconnect: () => {
      if (row?.signIn) disconnect.run(serverId, row.signIn.id);
    },
  };
}

function toServerLoad(
  row: WellKnownMcpServerRow | undefined,
  waiting: boolean,
  agents: AgentServer[],
): McpServerDetailLoad {
  if (!row) return { status: 'missing' };

  return {
    status: 'loaded',
    name: row.name,
    url: row.url,
    state: stateOf(row, waiting),
    accountName: row.signIn?.accountName ?? null,
    failure: row.failure,
    // The Server knows an Agent by its id; one removed since has no other name to show.
    unsupportedAgents: row.unsupportedAgents.map(
      (id) => agents.find((agent) => agent.id === id)?.name ?? id,
    ),
  };
}

function stateOf(
  { connecting, signIn }: WellKnownMcpServerRow,
  waiting: boolean,
): McpServerState {
  if (waiting || connecting) return 'connecting';

  return signIn?.connected ? 'connected' : 'disconnected';
}

const useRefreshServers = (): (() => Promise<void>) => {
  const trpc = useTRPC();
  const cache = useQueryClient();

  return () => cache.invalidateQueries(trpc.mcp.listWellKnown.queryFilter());
};

interface SignIn {
  waiting: boolean;
  connect: () => void;
  cancel: () => void;
}

/*
 * Connect answers once the person has finished in the browser. Cancelling forgets it first, so the refusal the Server
 * then answers it with is not shown as a failure of something the person asked to stop.
 */
function useSignIn(serverId: string): SignIn {
  const trpc = useTRPC();
  const onSettled = useRefreshServers();

  const connect = useMutation(trpc.mcp.connect.mutationOptions({ onSettled }));

  const cancel = useMutation(
    trpc.mcp.cancelConnect.mutationOptions({ onSettled }),
  );

  useErrorToast(errorToast('Could not connect', connect.error));
  useErrorToast(errorToast('Could not cancel', cancel.error));

  return {
    waiting: connect.isPending,
    connect: () => connect.mutate({ serverId }),
    cancel: () => {
      connect.reset();
      cancel.mutate({ serverId });
    },
  };
}

interface Disconnect {
  revocation?: McpRevocation;
  run: (serverId: string, signInId: string) => void;
  // A new Connect makes what was said of the last account's tokens old news.
  forget: () => void;
}

function useDisconnect(): Disconnect {
  const onSettled = useRefreshServers();

  const disconnect = useMutation(
    useTRPC().mcp.disconnectSignIn.mutationOptions({ onSettled }),
  );

  useErrorToast(errorToast('Could not disconnect', disconnect.error));

  return {
    revocation: disconnect.data?.revocation,
    run: (serverId, signInId) => disconnect.mutate({ serverId, signInId }),
    forget: disconnect.reset,
  };
}
