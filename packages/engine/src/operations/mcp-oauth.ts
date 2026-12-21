import { wellKnownMcpServers } from '@repo/contracts/operations';
import { connectMcpServer, requireMcpServer } from '../mcp';
import { serverDeviceOnly } from '../plugins';
import type { RpcIdentity } from '../rpc';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpOAuthImplementations = Pick<
  OperationImplementations,
  'mcp.listWellKnown' | 'mcp.connect'
>;

/*
 * Connecting a managed MCP server in the browser, which Argo runs itself: the curated list Settings offers, and the
 * authorization whose loopback callback finishes on the Server Device (ADR-0065).
 */
export function createMcpOAuthOperations(
  deps: OperationsDeps,
): McpOAuthImplementations {
  return {
    'mcp.listWellKnown': () => Promise.resolve([...wellKnownMcpServers]),
    /*
     * The browser and its loopback callback run where the Server runs, so a paired Device is refused with the reason
     * rather than shown a browser whose callback could never reach this computer (ADR-0065). It answers once the
     * person has finished in the browser, with the sign-in it signed in as.
     */
    'mcp.connect': async (request, _signal, identity) => {
      finishesOnTheServerDevice(deps, request.serverId, identity);

      const signInId = await connectMcpServer(
        {
          database: () => deps.database,
          databaseWriter: deps.databaseWriter,
          mcpServers: deps.mcpServers,
        },
        request,
      );

      return { ...(await deps.mcpServers.signIns(request.serverId)), signInId };
    },
  };
}

const finishesOnTheServerDevice = (
  deps: OperationsDeps,
  serverId: string,
  identity: RpcIdentity | undefined,
): void =>
  serverDeviceOnly(
    identity?.serverDevice === true,
    `Sign in to ${requireMcpServer(deps.database, serverId).name} on the Server Device: the browser and its callback run on the computer this Server runs on.`,
  );
