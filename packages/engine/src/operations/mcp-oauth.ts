import { connectMcpServer } from '../mcp';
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
     * The browser and its loopback callback run where the Server runs, whichever Device asked (ADR-0065). It answers
     * once the person has finished in that browser, with the sign-in it signed in as. The person who asked from a
     * paired Device then walks to that computer, and a phone they lock on the way drops its Connection, so only the
     * Server Device's own Connection gives the sign-in up; a paired one cancels it or lets it run out.
     */
    'mcp.connect': async ({ serverId }, connectionSignal, identity) => {
      await connectMcpServer(
        {
          database: () => deps.database,
          databaseWriter: deps.databaseWriter,
          mcpServers: deps.mcpServers,
        },
        serverId,
        identity?.serverDevice === true ? connectionSignal : undefined,
      );

      return { serverId, signIn: await deps.mcpServers.signIn(serverId) };
    },
    'mcp.cancelConnect': ({ serverId }) => {
      deps.mcpServers.cancelSignIn(serverId);

      return Promise.resolve({});
    },
  };
}
