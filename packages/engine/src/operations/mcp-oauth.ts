import { wellKnownMcpServers } from '@repo/contracts/operations';
import { connectMcpServer, findMcpServer } from '../mcp';
import { serverDeviceOnly } from '../plugins';
import type { RpcIdentity } from '../rpc';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpOAuthImplementations = Pick<
  OperationImplementations,
  'mcp.listWellKnown' | 'mcp.connect' | 'mcp.cancelConnect'
>;

/*
 * Connecting a managed MCP server in the browser, which Argo runs itself: the curated list Settings offers, and the
 * authorization whose loopback callback finishes on the Server Device (ADR-0065).
 */
export function createMcpOAuthOperations(
  deps: OperationsDeps,
): McpOAuthImplementations {
  return {
    'mcp.listWellKnown': () => deps.mcpServers.listWellKnown(),
    /*
     * The browser and its loopback callback run where the Server runs, so a paired Device is refused with the reason
     * rather than shown a browser whose callback could never reach this computer (ADR-0065). It answers once the
     * person has finished in the browser, with the sign-in it signed in as.
     */
    'mcp.connect': async ({ serverId }, connectionSignal, identity) => {
      finishesOnTheServerDevice(deps, serverId, identity);

      await connectMcpServer(
        {
          database: () => deps.database,
          databaseWriter: deps.databaseWriter,
          mcpServers: deps.mcpServers,
        },
        serverId,
        connectionSignal,
      );

      return { serverId, signIn: await deps.mcpServers.signIn(serverId) };
    },
    'mcp.cancelConnect': ({ serverId }) => {
      deps.mcpServers.cancelSignIn(serverId);

      return Promise.resolve({});
    },
  };
}

const finishesOnTheServerDevice = (
  deps: OperationsDeps,
  serverId: string,
  identity: RpcIdentity | undefined,
): void =>
  /*
   * The gate is read first, and the reason only when it refuses, so a paired Device is told where to sign in whatever
   * server it named: an id this Server does not have is still refused as a paired Device, not as a missing server.
   */
  serverDeviceOnly(identity?.serverDevice === true, () =>
    signInOnTheServerDevice(
      wellKnownMcpServers.find(({ id }) => id === serverId)?.name ??
        findMcpServer(deps.database, serverId)?.name,
    ),
  );

// The server is named when this Server has it; a paired Device that named one it does not is refused the same way.
const signInOnTheServerDevice = (name: string | undefined): string =>
  `Sign in${named(name)} on the Server Device: the browser and its callback run on the computer this Server runs on.`;

const named = (name: string | undefined): string =>
  name === undefined ? '' : ` to ${name}`;
